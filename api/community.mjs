import {resolveCommunityMember,loginStaff,clearStaffSession,publicMember,tokenFrom,finalizeStaff} from '../arena-pulse/server/community-unified-auth.mjs';
import {getEcpayConfig} from './_lib/ecpay.js';
import {productionBillingEnabled} from '../arena-pulse/server/community-billing-core.mjs';
import {productionBillingRequest} from '../arena-pulse/server/community-billing-http.mjs';
import {neon} from '@neondatabase/serverless';
import {fetchFeed} from '../arena-pulse/public/nba-feed-core.mjs';
import {collectRooms,realRoomChat} from '../arena-pulse/server/community-real-rooms.mjs';
import {legacyPublicRooms,attachNbaScores} from '../arena-pulse/server/community-legacy-bridge.mjs';
import {productionCommunityConfig,communityCookieName,previewConfig,validUser,validPassword,hashPassword,checkPassword,digest,newToken,validToken,canChat,entitlement,card,addMonths,PLANS,NOTICE,validPriceInput} from '../arena-pulse/server/community-core.mjs';
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...extra}});
const roomId=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,120}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function handler(req){
 const url=new URL(req.url),prod=process.env.VERCEL_ENV==='production',db=prod?productionCommunityConfig(process.env):previewConfig(process.env),a=url.searchParams.get('action');
 const cookieName=communityCookieName(prod),cookie=(token='',age=0)=>cookieName+'='+token+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+age;
 const testGrants=!prod&&process.env.AP_COMMUNITY_TEST_GRANTS==='true';
 if(process.env.VERCEL_ENV==='production'&&['billing-callback','billing-claim','billing-history','billing-checkout','billing-prices','billing-set-price','billing-content','billing-catalog','billing-set-article-price','billing-article-checkout','billing-refresh-order'].includes(a))return productionBillingRequest(req);
 const host=process.env.VERCEL_URL,branch='k-esports-lab-git-arena-pulse-community-development-zk98.vercel.app';
 if(!prod&&(process.env.VERCEL_ENV!=='preview'||process.env.VERCEL_GIT_COMMIT_REF!=='arena-pulse-community-development'||process.env.VERCEL_GIT_REPO_OWNER!=='sas7891322'||process.env.VERCEL_GIT_REPO_SLUG!=='k-esports-lab'))return json({error:'NOT_FOUND'},404);
 if(prod?url.origin!=='https://k-esports-lab.vercel.app':![host,branch].includes(url.hostname))return json({error:'ORIGIN_DENIED'},403);
 if(a==='status'&&req.method==='GET'){
  if(!db)return json({enabled:false,preview:!prod,payments:false,testGrants:false});
  try{const q=neon(db,{fetchOptions:{signal:AbortSignal.timeout(8000)}});const row=prod?(await q`SELECT EXISTS(SELECT 1 FROM ap_community.production_marker WHERE id=1) AND NOT EXISTS(SELECT 1 FROM ap_community.rooms WHERE preview_fixture) AS ready`)[0]:(await q`SELECT current_user AS role, EXISTS(SELECT 1 FROM ap_community.rooms WHERE preview_fixture) AS ready`)[0];if(!row?.ready||(!prod&&row.role!=='ap_community_preview'))throw Error();return json({enabled:true,preview:!prod,payments:prod&&productionBillingEnabled(process.env,getEcpayConfig()),testGrants});}
  catch{return json({enabled:false,preview:!prod,payments:false,configured:true,error:'SERVICE_UNAVAILABLE'},503);}
 }
 if(!db)return json({error:'ISOLATED_DB_NOT_CONFIGURED'},503);
 if(a==='legacy-public-rooms'&&req.method==='GET'){
  if(req.headers.get('sec-fetch-site')&&!['same-origin','none'].includes(req.headers.get('sec-fetch-site')))return json({error:'ORIGIN_DENIED'},403);
  try{const [rooms,score]=await Promise.allSettled([legacyPublicRooms(),fetchFeed()]);if(rooms.status!=='fulfilled')throw Error();return json({rooms:score.status==='fulfilled'?attachNbaScores(rooms.value,score.value):rooms.value,readOnly:true,scoresAvailable:score.status==='fulfilled'});}catch{return json({error:'FEED_UNAVAILABLE'},503);}
 }
 const post=req.method==='POST';
 if(!post&&req.method!=='GET')return json({error:'METHOD_NOT_ALLOWED'},405);
 if(post&&(req.headers.get('origin')!==url.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')))return json({error:'ORIGIN_DENIED'},403);
 const site=req.headers.get('sec-fetch-site');if(site&&site!=='same-origin'&&site!=='none')return json({error:'ORIGIN_DENIED'},403);
 let b={};if(post){try{const reader=req.body?.getReader();if(!reader)throw Error();let total=0,pieces=[];while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>4096){await reader.cancel();return json({error:'TOO_LARGE'},413)}pieces.push(value)}b=JSON.parse(Buffer.concat(pieces,total).toString('utf8'));if(!b||typeof b!=='object'||Array.isArray(b))throw Error()}catch{return json({error:'INVALID_INPUT'},400)}}
 try{
  const q=neon(db,{fetchOptions:{signal:AbortSignal.timeout(8000)}});
  const sync=async()=>{try{const lease=prod?await q`SELECT ap_community.production_sync_lease() AS allowed`:await q`SELECT ap_community.preview_sync_lease() AS allowed`;if(lease[0]?.allowed){const batch=await collectRooms({readScores:fetchFeed});if(prod)await q`SELECT ap_community.production_import_rooms(${JSON.stringify(batch.rooms)}::jsonb,${batch.ledgerAvailable})`;else await q`SELECT ap_community.preview_import_rooms(${JSON.stringify(batch.rooms)}::jsonb,${batch.ledgerAvailable})`;}}catch{/* Existing rooms remain usable; no fabricated result or silent final. */}};
  if(!post&&['rooms','room'].includes(a))await sync();
  const token=tokenFrom(req,cookieName);
  const m=post&&['login','register','logout'].includes(a)?null:await resolveCommunityMember(req,q);
  const limit=async(key,max,seconds)=>{const rows=await q`INSERT INTO ap_community.rate_limits AS rl(key,window_start,attempts) VALUES(${digest(key)},now(),1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN rl.window_start<now()-${seconds}*interval '1 second' THEN 1 ELSE rl.attempts+1 END,window_start=CASE WHEN rl.window_start<now()-${seconds}*interval '1 second' THEN now() ELSE rl.window_start END RETURNING attempts`;return Number(rows[0]?.attempts)<=max;};
  const ip=(req.headers.get('x-vercel-forwarded-for')||'unknown').split(',')[0].trim().slice(0,64);
  const grants=async()=>!m?[]:prod?await q`SELECT 'subscription' AS kind,NULL AS article_id,paid_at AS starts_at,expires_at,revoked_at FROM ap_billing.subscription_orders WHERE member_id=${m.id} AND state='paid' AND revoked_at IS NULL AND expires_at>now() UNION ALL SELECT 'article',article_id,paid_at,'9999-12-31T00:00:00Z'::timestamptz,revoked_at FROM ap_billing.article_orders WHERE member_id=${m.id} AND state='paid' AND revoked_at IS NULL`:await q`SELECT kind,article_id,starts_at,expires_at,revoked_at FROM ap_community.grants WHERE member_id=${m.id} AND revoked_at IS NULL AND expires_at>now()`;
  if(prod&&['prices','bound-purchases','bind-purchase-fixture','set-price','publish-catalog','publish','test-grant'].includes(a))return json({error:'NOT_FOUND'},404);
  if(!post&&a==='prices'){
   const plans=await q`SELECT months,amount_twd,revision FROM ap_community.subscription_prices ORDER BY months`;
   const manager=m&&(await q`SELECT ap_community.preview_price_manager(${digest(token)}) AS allowed`)[0]?.allowed===true;
   return json({plans,canManage:!!manager,payments:false});
  }
  if(!post&&a==='session'){
   const warnings=m?await q`SELECT reason,created_at FROM ap_community.moderation_log WHERE target_id=${m.id} AND action='warn' ORDER BY created_at DESC LIMIT 5`:[];
   return json({member:publicMember(m),grants:await grants(),warnings});
  }
  if(post&&['register','login'].includes(a)){
   if(prod&&a==='login'&&typeof b.username==='string'&&b.username.includes('@')){
    if(b.username.length>254||typeof b.password!=='string'||!b.password||b.password.length>256||!await limit('auth-ip:'+ip,12,900))return json({error:'INVALID_CREDENTIALS'},400);
    let result;try{result=await loginStaff(req,b.username.trim(),b.password,q);}catch(e){return json({error:e.status===429?'TRY_LATER':e.status===401||e.status===403?'INVALID_CREDENTIALS':'SERVICE_UNAVAILABLE'},e.status===429?429:e.status===401||e.status===403?401:503);}
    if(!result)return json({error:'INVALID_CREDENTIALS'},401);if(validToken(token))await q`DELETE FROM ap_community.sessions WHERE token_hash=${digest(token)}`;
    const response=json({member:publicMember(result.member)});response.headers.append('Set-Cookie',result.cookie);response.headers.append('Set-Cookie',cookie());return response;
   }
   if(!validUser(b.username)||!validPassword(b.password))return json({error:'INVALID_CREDENTIALS'},400);
   const username=b.username.toLowerCase();
   if(!await limit('auth-ip:'+ip,12,900)||!await limit('auth-user:'+username,6,900))return json({error:'TRY_LATER'},429);
   let member;
   if(a==='register'){const hash=hashPassword(b.password);member=(await q`INSERT INTO ap_community.members(username,password_hash) VALUES(${username},${hash}) ON CONFLICT(username) DO NOTHING RETURNING id,username,suspended`)[0];if(!member)return json({error:'ACCOUNT_UNAVAILABLE'},409);}
   else{member=(await q`SELECT id,username,password_hash,suspended FROM ap_community.members WHERE username=${username}`)[0];if(!member||member.suspended||!checkPassword(b.password,member.password_hash))return json({error:'INVALID_CREDENTIALS'},401);}
   if(validToken(token))await q`DELETE FROM ap_community.sessions WHERE token_hash=${digest(token)}`;
   const t=newToken();await q`INSERT INTO ap_community.sessions(token_hash,member_id,expires_at) VALUES(${digest(t)},${member.id},now()+interval '12 hours')`;
   const response=json({member:{username:member.username}},200,{'Set-Cookie':cookie(t,43200)});
   if(prod)response.headers.append('Set-Cookie',await clearStaffSession(req));return response;
  }
  if(post&&a==='logout'){if(validToken(token))await q`DELETE FROM ap_community.sessions WHERE token_hash=${digest(token)}`;const response=json({ok:true},200,{'Set-Cookie':cookie()});if(prod){try{response.headers.append('Set-Cookie',await clearStaffSession(req))}catch{response.headers.append('Set-Cookie','__Host-ap-members=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0');}}return response;}
  if(prod&&post&&a==='link-member'){
   if(!m?.staffSubject||m.linked||!validUser(b.username)||!validPassword(b.password))return json({error:'LINK_DENIED'},403);
   if(!await limit('staff-link:'+m.id,5,900)||!await limit('auth-ip:'+ip,12,900))return json({error:'TRY_LATER'},429);
   const target=(await q`SELECT id,password_hash,suspended FROM ap_community.members WHERE username=${b.username.toLowerCase()}`)[0];
   if(!target||target.suspended||!checkPassword(b.password,target.password_hash))return json({error:'INVALID_CREDENTIALS'},401);
   const result=(await q`SELECT ap_community.staff_link(${m.staffSubject},${target.id}::uuid) AS ok`)[0];return result?.ok?json({ok:true}):json({error:'LINK_DENIED'},409);
  }
  if(!post&&a==='rooms'){const rows=await q`WITH grouped AS (SELECT r.id,r.sport,r.home,r.away,r.starts_at,r.finished_at,r.source_kind,r.settlement_state,r.score_snapshot,count(a.id)::int AS articles,CASE WHEN r.settlement_state='verified' THEN 'settled' WHEN r.settlement_state='hold' OR r.finished_at IS NOT NULL OR r.score_snapshot->>'status'='final' THEN 'pending' WHEN r.starts_at>now() OR r.score_snapshot->>'status'='live' THEN 'active' ELSE 'pending' END AS bucket FROM ap_community.rooms r JOIN ap_community.articles a ON a.room_id=r.id WHERE r.preview_fixture=${!prod} AND a.preview_fixture=${!prod} GROUP BY r.id),ranked AS (SELECT grouped.*,row_number() OVER(PARTITION BY bucket ORDER BY CASE WHEN bucket='active' THEN starts_at END ASC,starts_at DESC,id) AS position FROM grouped) SELECT id,sport,home,away,starts_at,finished_at,source_kind,settlement_state,score_snapshot,articles FROM ranked WHERE position<=50 ORDER BY starts_at DESC`;return json({rooms:rows,sync:(await q`SELECT last_success,ledger_available FROM ap_community.sync_state WHERE id=1`)[0]});}
  if(!post&&a==='messages'){
   const id=url.searchParams.get('id');if(!roomId(id))return json({error:'INVALID_ROOM'},400);
   const room=(await q`SELECT id,finished_at,starts_at,source_kind,settlement_state FROM ap_community.rooms WHERE id=${id} AND preview_fixture=${!prod}`)[0];if(!room)return json({error:'NOT_FOUND'},404);
   const messages=await q`SELECT x.id::text AS id,x.body,x.created_at,m.username FROM (SELECT * FROM ap_community.messages WHERE room_id=${id} AND hidden_at IS NULL ORDER BY id DESC LIMIT 60) x JOIN ap_community.members m ON m.id=x.member_id ORDER BY x.id`;
   return json({messages,canChat:canChat(room,m)&&realRoomChat(room)});
  }
  if(!post&&a==='room'){
   const id=url.searchParams.get('id');if(!roomId(id))return json({error:'INVALID_ROOM'},400);
   const room=(await q`SELECT * FROM ap_community.rooms WHERE id=${id} AND preview_fixture=${!prod}`)[0];if(!room)return json({error:'NOT_FOUND'},404);
   const as=prod?await q`SELECT a.id,a.author,a.title,a.access,a.published_at,p.owner_subject,p.settlement FROM ap_community.articles a LEFT JOIN ap_community.paid_articles p ON p.article_id=a.id WHERE a.room_id=${id} AND a.preview_fixture=false ORDER BY a.published_at,a.id LIMIT 50`:await q`SELECT id,author,title,access,published_at FROM ap_community.articles WHERE room_id=${id} AND preview_fixture=${!prod} ORDER BY published_at,id LIMIT 50`;
   const msgs=await q`SELECT x.id::text AS id,x.body,x.created_at,m.username FROM (SELECT * FROM ap_community.messages WHERE room_id=${id} AND hidden_at IS NULL ORDER BY id DESC LIMIT 60) x JOIN ap_community.members m ON m.id=x.member_id ORDER BY x.id`;
   const gs=await grants();const bound=!prod&&m&&id==='demo-nba'?(await q`SELECT * FROM ap_community.preview_bound_purchases(${digest(token)})`).length>0:false;return json({room,articles:as.map(x=>({...card(x),unlocked:entitlement(m,x,gs)||(!!m?.staffSubject&&x.owner_subject===m.staffSubject)||(bound&&x.author==='測試分析師 A'&&x.title==='測試賽前分析')})),messages:msgs,canChat:canChat(room,m)&&realRoomChat(room),notice:NOTICE});
  }
  if(!post&&a==='article'){
   const id=url.searchParams.get('id');if(!uuid(id))return json({error:'INVALID_ARTICLE'},400);
   const article=prod?(await q`SELECT a.id,a.room_id,a.author,a.title,a.access,a.published_at,p.owner_subject,p.settlement FROM ap_community.articles a LEFT JOIN ap_community.paid_articles p ON p.article_id=a.id WHERE a.id=${id} AND a.preview_fixture=false`)[0]:(await q`SELECT id,room_id,author,title,access,published_at FROM ap_community.articles WHERE id=${id} AND preview_fixture=${!prod}`)[0];if(!article)return json({error:'NOT_FOUND'},404);
   const bound=!prod&&m&&article.room_id==='demo-nba'&&article.author==='測試分析師 A'&&article.title==='測試賽前分析'&&(await q`SELECT * FROM ap_community.preview_bound_purchases(${digest(token)})`).length>0;
   if(!bound&&!(m?.staffSubject&&article.owner_subject===m.staffSubject)&&!entitlement(m,article,await grants()))return json({error:'LOCKED'},403);
   const row=(await q`SELECT body FROM ap_community.articles WHERE id=${id} AND preview_fixture=${!prod}`)[0];return json({...card(article),body:row.body,...(article.settlement?{settlement:{states:article.settlement.states,finalScore:article.settlement.finalScore}}:{})});
  }
  if(!m)return json({error:'SIGN_IN_REQUIRED'},401);
  if(prod&&post&&['report','moderate','message'].includes(a)&&!await finalizeStaff(q,m))return json({error:'LINK_CHANGED'},409);
  if(!post&&a==='bound-purchases'){return json({purchases:await q`SELECT * FROM ap_community.preview_bound_purchases(${digest(token)})`,testOnly:true});}
  if(post&&a==='bind-purchase-fixture'){
   if(process.env.AP_COMMUNITY_TEST_GRANTS!=='true'||!await limit('legacy-bind:'+m.id,8,3600))return json({error:'FORBIDDEN'},403);
   if(Object.keys(b).sort().join(',')!=='matchId,order,token'||!['PREVIEW-PAID-001','PREVIEW-PENDING-001'].includes(b.order)||b.matchId!=='demo-nba'||typeof b.token!=='string'||b.token.length>80)return json({error:'BIND_DENIED'},403);
   const row=(await q`SELECT ap_community.preview_bind_purchase(${digest(token)},${b.order},${b.matchId},${digest(b.token)}) AS ok`)[0];
   return row?.ok?json({ok:true,testOnly:true}):json({error:'BIND_DENIED'},403);
  }
  if(post&&a==='set-price'){
   if(!validPriceInput(b))return json({error:'INVALID_INPUT'},400);
   if(!(await q`SELECT ap_community.preview_price_manager(${digest(token)}) AS allowed`)[0]?.allowed)return json({error:'FORBIDDEN'},403);
   if(!await limit('pricing:'+m.id,20,3600))return json({error:'TRY_LATER'},429);
   const result=(await q`SELECT ap_community.preview_price_set(${digest(token)},${b.months}::int,${b.amount}::int,${b.revision}::int) AS ok`)[0];
   return result?.ok?json({ok:true,payments:false}):json({error:'PRICE_CONFLICT'},409);
  }
  if(!post&&a==='publish-catalog'){
   if(m.role!=='analyst')return json({error:'FORBIDDEN'},403);
   return json({matches:await q`SELECT id,sport,home,away,starts_at FROM ap_community.match_catalog WHERE id LIKE 'demo-%' AND starts_at>now() AND finished_at IS NULL ORDER BY starts_at LIMIT 20`});
  }
  if(post&&a==='publish'){
   if(m.role!=='analyst')return json({error:'FORBIDDEN'},403);
   if(!roomId(b.id)||typeof b.title!=='string'||b.title.trim().length<1||b.title.trim().length>80||typeof b.body!=='string'||b.body.trim().length<1||b.body.trim().length>2000||!['public','locked'].includes(b.access))return json({error:'INVALID_INPUT'},400);
   if(!await limit('publish:'+m.id,8,3600))return json({error:'TRY_LATER'},429);
   const rows=await q`SELECT * FROM ap_community.preview_publish(${digest(token)},${b.id},${b.title.trim()},${b.body.trim()},${b.access})`;
   return rows.length===1?json({ok:true,room:rows[0].room_id,article:rows[0].article_id}):json({error:'NOT_PUBLISHABLE'},409);
  }
  if(post&&a==='report'){
   if(typeof b.messageId!=='string'||!/^\d{1,18}$/.test(b.messageId)||typeof b.reason!=='string'||b.reason.trim().length<1||b.reason.trim().length>200)return json({error:'INVALID_INPUT'},400);
   if(!await limit('report:'+m.id,10,3600))return json({error:'TRY_LATER'},429);
   const rows=await q`INSERT INTO ap_community.reports(message_id,reporter_id,reason) SELECT id,${m.id},${b.reason.trim()} FROM ap_community.messages WHERE id=${b.messageId}::bigint AND hidden_at IS NULL AND member_id<>${m.id} ON CONFLICT(message_id,reporter_id) DO NOTHING RETURNING id`;
   return rows.length?json({ok:true}):json({error:'REPORT_UNAVAILABLE'},409);
  }
  if(!post&&a==='reports'){
   if(m.role!=='moderator')return json({error:'FORBIDDEN'},403);
   return json({reports:await q`SELECT r.id,r.message_id::text AS message_id,r.reason,r.created_at,x.body,x.room_id,m.username FROM ap_community.reports r JOIN ap_community.messages x ON x.id=r.message_id JOIN ap_community.members m ON m.id=x.member_id WHERE r.resolved_at IS NULL ORDER BY r.created_at LIMIT 50`});
  }
  if(post&&a==='moderate'){
   if(m.role!=='moderator')return json({error:'FORBIDDEN'},403);
   if(typeof b.messageId!=='string'||!/^\d{1,18}$/.test(b.messageId)||!['warn','hide','mute','suspend'].includes(b.operation)||typeof b.reason!=='string'||b.reason.trim().length<1||b.reason.trim().length>200)return json({error:'INVALID_INPUT'},400);
   if(!await limit('moderate:'+m.id,30,3600))return json({error:'TRY_LATER'},429);
   const rows=prod&&m.staffSubject?await q`SELECT ap_community.staff_moderate(${m.staffSubject},${b.messageId}::bigint,${b.operation},${b.reason.trim()}) AS ok`:prod?await q`SELECT ap_community.production_moderate(${digest(token)},${b.messageId}::bigint,${b.operation},${b.reason.trim()}) AS ok`:await q`SELECT ap_community.preview_moderate(${digest(token)},${b.messageId}::bigint,${b.operation},${b.reason.trim()}) AS ok`;
   return rows[0]?.ok?json({ok:true}):json({error:'FORBIDDEN'},403);
  }
  if(post&&a==='message'){
   if(!roomId(b.id)||typeof b.body!=='string'||b.body.trim().length<1||b.body.trim().length>400||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(b.body))return json({error:'INVALID_MESSAGE'},400);
   if(!await limit('chat:'+m.id,8,60))return json({error:'TRY_LATER'},429);
   const rows=await q`INSERT INTO ap_community.messages(room_id,member_id,body) SELECT r.id,m.id,${b.body.trim()} FROM ap_community.rooms r CROSS JOIN ap_community.members m WHERE r.id=${b.id} AND r.preview_fixture=${!prod} AND m.id=${m.id} AND NOT m.suspended AND (m.muted_until IS NULL OR m.muted_until<=now()) AND (r.finished_at IS NULL OR r.finished_at+interval '24 hours'>now()) AND (r.source_kind='fixture' OR r.settlement_state='verified' OR (r.settlement_state='unverified' AND r.starts_at+interval '24 hours'>now())) RETURNING id`;
   return rows.length?json({ok:true}):json({error:'READ_ONLY_OR_MUTED'},403);
  }
  if(post&&a==='test-grant'){
   if(process.env.AP_COMMUNITY_TEST_GRANTS!=='true')return json({error:'DISABLED'},403);
   if(!await limit('test-grant:'+m.id,8,3600))return json({error:'TRY_LATER'},429);
   const now=new Date().toISOString();
   if(b.kind==='subscription'&&PLANS.includes(b.months)){await q`INSERT INTO ap_community.grants(member_id,kind,starts_at,expires_at,source) VALUES(${m.id},'subscription',${now},${addMonths(now,b.months)},'preview_fixture')`;return json({ok:true,testOnly:true});}
   if(b.kind==='article'&&uuid(b.id)){const rows=await q`INSERT INTO ap_community.grants(member_id,kind,article_id,starts_at,expires_at,source) SELECT ${m.id},'article',id,now(),now()+interval '1 day','preview_fixture' FROM ap_community.articles WHERE id=${b.id} AND preview_fixture AND access='locked' AND room_id LIKE 'demo-%' RETURNING id`;return rows.length?json({ok:true,testOnly:true}):json({error:'NOT_FOUND'},404);}
   return json({error:'INVALID_GRANT'},400);
  }
  return json({error:'NOT_FOUND'},404);
 }catch{return json({error:'SERVICE_UNAVAILABLE'},503);}
}
export const GET=handler,POST=handler;
