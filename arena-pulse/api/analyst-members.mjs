import {config,adapter,decodeSession,sessionCookie,COOKIE,recoveryAddress} from '../server/analyst-neon-adapter.mjs';
import {MemberError,reject,mutate,publicationAuthor} from '../server/analyst-member-core.mjs';
import {publicationCatalog} from '../server/analyst-publication-core.mjs';
import {dailyInbox,dailyImportToken} from '../server/analyst-daily-inbox-core.mjs';
import {editorialQueue,editorialHandoff} from '../server/analyst-editorial-core.mjs';
import {releaseAction,releaseIndex} from '../server/analyst-release-core.mjs';
import {directGateway} from '../server/analyst-direct-gateway.mjs';
import {directEligibility,directPublish,directStatus,directHide} from '../server/analyst-direct-core.mjs';
import {directHistoryPage,directRecentFeed,directSettlementSync,directAutoSettlementSync,readHistoryCursor} from '../server/analyst-direct-history.mjs';
import {nicknameAction,publicNicknames} from '../server/analyst-nickname-core.mjs';
import {accountAction} from '../server/analyst-account-core.mjs';
import {operationsReadiness} from '../server/analyst-operations-core.mjs';
import {authorizedSettlementMachine} from '../server/analyst-auto-auth.mjs';
import {publishPaid,settlePaidArticles,readPaidPerformance} from '../server/community-paid-publication.mjs';
import {publicationSchedule} from '../server/analyst-publication-schedule.mjs';
import {inspectLive} from '../server/analyst-member-core.mjs';
import {automaticSource} from '../server/analyst-auto-source.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
const actions=new Set(['status','login','logout','session','list','publication-catalog','publication-feed','daily-inbox','daily-save-batch','editorial-queue','editorial-handoff','release-preview','release-confirm','direct-publish','paid-publish','direct-hide','direct-public-feed','direct-history','direct-settlement-sync','direct-auto-settlement','save','submit','review','account-status','account-list','account-history','operations-readiness','account-open','account-change','password-code','password-setup','nickname-read','nickname-save']);
const limit=80000;
const json=(status,data,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
async function bodyOf(req){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??''))reject('JSON_REQUIRED',415);
 if(Number(req.headers.get('content-length'))>limit)reject('TOO_LARGE',413);
 if(!req.body)reject('INVALID_JSON');
 const reader=req.body.getReader(),chunks=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();reject('TOO_LARGE',413);}chunks.push(value);}
 let body;try{body=JSON.parse(Buffer.concat(chunks,size).toString('utf8'));}catch{reject('INVALID_JSON');}
 if(!body||typeof body!=='object'||Array.isArray(body))reject('INVALID_JSON');
 return body;
}
export function handlerWith({env=process.env,fetcher=fetch,clock=()=>new Date().toISOString(),check,openDirect=directGateway,autoSource=automaticSource,centerData=loadCenterData,directoryRegistry=analystDirectory,scheduleSource=publicationSchedule}={}){
 // Server-only dependency injection for deterministic offline workflow tests.
 const domain=()=>({data:centerData(),registry:directoryRegistry});
 const authorDomain=async now=>{const inputs=domain();return {...inputs,data:await scheduleSource({data:inputs.data,now,fetcher})};};
 return async function handler(req){
  const url=new URL(req.url),action=url.searchParams.get('action'),enabled=config(env);
  if(url.searchParams.getAll('action').length!==1||!actions.has(action))return json(404,{error:'NOT_FOUND'});
  // A protected, immutable production deployment URL may verify public read-only
  // history before the primary domain is promoted. Never allow member login or
  // writes here; the existing formal origin remains mandatory for those actions.
  const stagedPublicRead=!!enabled&&env.VERCEL_ENV==='production'&&typeof env.VERCEL_URL==='string'&&/^[a-z0-9-]+\.vercel\.app$/.test(env.VERCEL_URL)&&url.origin==='https://'+env.VERCEL_URL&&req.method==='GET'&&['direct-public-feed','direct-history'].includes(action);
  if(req.method==='GET'&&action==='status')return json(200,{enabled:!!enabled&&url.origin===enabled.origin,...(enabled?.recoveryEmail&&url.origin===enabled.origin?{recovery:true}:{})});
  if(action==='direct-auto-settlement'){
   if(!authorizedSettlementMachine(req,env,enabled?.origin)||[...url.searchParams.keys()].some(k=>!['action','_vercel_share'].includes(k))||url.searchParams.getAll('_vercel_share').length>1)return json(403,{error:'FORBIDDEN'});
   try{
    const body=await bodyOf(req),now=clock(),gateway=await openDirect(env);
    if(!gateway?.recordAutoSettlements)reject('DIRECT_HISTORY_SCHEMA_PENDING',503);
    const inputs=domain(),source=await autoSource({now,fetcher,env,data:inputs.data});
    const result=await directAutoSettlementSync({gateway,body,now,...inputs,settlementData:source.data});
    let paid;try{paid=await settlePaidArticles({env,now,data:source.data});}catch{paid={available:false};}
    return json(200,{...result,source:source.source,confirmed:source.confirmed,sourceHeld:source.held,checks:source.checks,paid});
   }catch(e){return json(e instanceof MemberError?e.status:500,{error:e instanceof MemberError?e.message:'SERVICE_UNAVAILABLE'});}
  }
  if(!enabled)return json(503,{error:'NOT_CONFIGURED'});
  const isRead=['session','list','publication-catalog','publication-feed','daily-inbox','editorial-queue','direct-public-feed','direct-history','account-status','account-list','account-history','operations-readiness','nickname-read'].includes(action);
  if(req.method!==(isRead?'GET':'POST'))return json(405,{error:'METHOD_NOT_ALLOWED'});
  // Same-origin POST + strict JSON, no CORS; allow address-bar navigation only for the deliberately public feed.
  const site=req.headers.get('sec-fetch-site');
  const publicNavigation=['direct-public-feed','direct-history'].includes(action)&&req.method==='GET'&&site==='none';
  if((url.origin!==enabled.origin&&!stagedPublicRead)||(!isRead&&req.headers.get('origin')!==enabled.origin)||(site&&site!=='same-origin'&&!publicNavigation))return json(403,{error:'ORIGIN_DENIED'});
  try{
   if(action==='direct-public-feed'){
    // Preview hosting may use its own same-origin access cookie. The public feed never parses or uses an analyst session.
    const gateway=await openDirect(env);
    if(!gateway)return json(200,{available:false,rows:[],reason:'DIRECT_CONFIGURATION_PENDING'});
    return json(200,await directRecentFeed({gateway,now:clock(),...domain()}));
   }
   if(action==='direct-history'){const gateway=await openDirect(env),cursor=readHistoryCursor(url.searchParams),now=clock(),result=await directHistoryPage({gateway,cursor,now,...domain()});const nicknames=await publicNicknames(gateway),paidPerformanceRows=cursor?[]:await readPaidPerformance({env,now:result.asOf});return json(200,{...result,paidPerformanceRows,...(nicknames===null?{}:{nicknames})});}
   const api=adapter(enabled,fetcher),cookie=decodeSession(req.headers.get('cookie')??'');
   if(action==='password-code'||action==='password-setup'){
    if(!enabled.recoveryEmail)reject('NOT_CONFIGURED',503);
    const b=await bodyOf(req),email=recoveryAddress(b.email),keys=Object.keys(b).sort().join(',');
    if(!email||action==='password-code'&&keys!=='email'||action==='password-setup'&&(keys!=='email,otp,password'||typeof b.otp!=='string'||!/^\d{6,8}$/.test(b.otp)||typeof b.password!=='string'||b.password.length<12||b.password.length>128))reject('INVALID_RECOVERY_INPUT',400);
    if(action==='password-code'){await api.requestPasswordCode(email);return json(200,{ok:true});}
    await api.resetPassword(email,b.otp,b.password);
    return json(200,{ok:true},{'Set-Cookie':sessionCookie()});
   }
   if(action==='login'){
    const b=await bodyOf(req);if(Object.keys(b).sort().join(',')!=='email,password'||typeof b.email!=='string'||b.email.length>254||!b.email.includes('@')||typeof b.password!=='string'||b.password.length<1||b.password.length>256)reject('SIGN_IN_FAILED',401);
    const encoded=await api.signIn(b.email.trim(),b.password);
    const {member}=await api.authenticate(decodeSession(COOKIE+'='+encoded));
    return json(200,{role:member.role,analystId:member.analyst_id},{'Set-Cookie':sessionCookie(encoded)});
   }
   if(action==='logout'){
    await bodyOf(req);try{await api.signOut(cookie);}catch{return json(502,{error:'SIGN_OUT_FAILED'},{'Set-Cookie':sessionCookie()});}
    return json(200,{ok:true},{'Set-Cookie':sessionCookie()});
   }
   const {member,store}=await api.authenticate(cookie);
   if(action==='nickname-read'||action==='nickname-save')return json(200,await nicknameAction({action,member,store,gateway:await openDirect(env),body:action==='nickname-save'?await bodyOf(req):undefined}));
   if(action==='session')return json(200,{role:member.role,analystId:member.analyst_id});
   if(action==='list')return json(200,{rows:(await store.list()).map(row=>({...row,owned:row.owner_id===member.user_id}))});
   if(action==='publication-catalog'||action==='publication-feed'){
    const now=clock();let directRows=[],directPerformanceRows=[],paidPerformanceRows=[],directComplete=false,nicknames=null,historyState='unavailable';
    try{const gateway=await openDirect(env);const result=await directHistoryPage({gateway,now,...domain()});nicknames=await publicNicknames(gateway);directRows=result.rows;directPerformanceRows=result.performanceRows;paidPerformanceRows=await readPaidPerformance({env,now:result.asOf});directComplete=result.available&&!result.next;historyState=directComplete?'complete':result.available?'partial':'unavailable';}catch{/* Keep authoring available; no incomplete official totals. */}
    const catalog=await publicationCatalog({member,store,now,directRows,directPerformanceRows,paidPerformanceRows,directComplete,...await authorDomain(now)});
    return json(200,{...catalog,historyState,authorName:nicknames?.find(n=>n.analystId===catalog.authorId)?.nickname??catalog.authorName});
   }
   if(action==='daily-inbox'||action==='daily-save-batch')return json(200,await dailyInbox({member,store,now:clock(),...(action==='daily-save-batch'?{importToken:dailyImportToken(await bodyOf(req))}:{}),...(check?{check}:{})}));
   if(action==='editorial-queue'){
    const now=clock(),inputs=await authorDomain(now),queue=await editorialQueue({member,store,now}),releases=await releaseIndex(member,store),direct=await directStatus({member,store,gateway:await openDirect(env)});
    const author=direct.available?await publicationAuthor(member,store):null;
    for(const row of queue.rows){const p=direct.publications.find(x=>x.requestId===row.id);if(p){row.editorial={...row.editorial,stage:p.hiddenAt?'withdrawn':'direct-published',canSubmit:false,canAccept:false,canReturn:false,canHandoff:false,directPublication:p};}
    else if(row.request?.operation==='article')row.editorial.canDirectPublish=!!author&&row.owned&&['draft','submitted','accepted'].includes(row.state)&&row.request.payload.analystId===author&&!!directEligibility(row.request,now,inputs.data,inputs.registry);}
    return json(200,{...queue,releases,direct});
   }
   if(action==='direct-settlement-sync')return json(200,await directSettlementSync({member,store,gateway:await openDirect(env),body:await bodyOf(req),now:clock(),...domain()}));
   if(action==='paid-publish'){const now=clock();return json(200,await publishPaid({member,store,body:await bodyOf(req),now,env,...await authorDomain(now)}));}
   if(action==='direct-publish'){const now=clock();return json(200,await directPublish({member,store,gateway:await openDirect(env),body:await bodyOf(req),now,...await authorDomain(now)}));}
   if(action==='direct-hide')return json(200,await directHide({member,store,gateway:await openDirect(env),body:await bodyOf(req)}));
   if(action==='release-preview'||action==='release-confirm')return json(200,await releaseAction({action,member,store,body:await bodyOf(req),now:clock()}));
   if(action==='editorial-handoff')return json(200,await editorialHandoff({member,store,body:await bodyOf(req),now:clock()}));
   if(action==='operations-readiness'){if([...url.searchParams.keys()].some(k=>k!=='action'))reject('INVALID_ACCOUNT_INPUT');return json(200,await operationsReadiness({member,store,openGateway:()=>openDirect(env),now:clock(),...domain()}));}
   if(action.startsWith('account-'))return json(200,await accountAction({action,member,store,body:isRead?undefined:await bodyOf(req)}));
   const body=await bodyOf(req);
   const now=clock(),inputs=check?null:await authorDomain(now);
   const row=await mutate({action,body,member,store,now,check:check??((request,time)=>inspectLive(request,time,inputs.data,inputs.registry))});
   return json(200,{row});
  }catch(e){const clear=e.status===401||e.status===403&&e.message==='NOT_AUTHORIZED';
   return json(e instanceof MemberError?e.status:500,{error:e instanceof MemberError?e.message:'SERVICE_UNAVAILABLE'},clear?{'Set-Cookie':sessionCookie()}:{});
  }
 };
}
export const GET=handlerWith();
export const POST=GET;




