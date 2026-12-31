// Preview-only server-side inbox. No data from the private analysis track, publishing, or settlement writes.
import {createHash} from 'node:crypto';
import inbox from './analyst-daily-inbox.json' with {type:'json'};
import {validateDaily,prepareDaily,dailyPerformance,taipeiToday} from '../public/nba-public-daily-core.mjs';
import {directionText,projectCenter} from '../public/analyst-center-core.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
import {loadCenterData,readPreparationFeed} from '../public/analyst-center-data.mjs';
import {publicationAuthor,normalizeOwnRequest,reject,inspectLive} from './analyst-member-core.mjs';
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const ownArticle=(row,actor)=>row.owner_id===actor&&row.request?.operation==='article'&&row.request?.payload?.sport==='NBA';
const dayAfter=day=>new Date(Date.parse(day+'T00:00:00.000Z')+86400000).toISOString().slice(0,10);
const dayBefore=day=>new Date(Date.parse(day+'T00:00:00.000Z')-86400000).toISOString().slice(0,10);
export async function dailyInbox({member,store,now,data=loadCenterData(),raw=inbox,feedReader=readPreparationFeed,check=inspectLive,importToken=null}){
 // Dedicated inbox belongs to the editorial desk, never to another analyst or ordinary reviewer.
 if(member.role!=='admin'||await publicationAuthor(member,store)!=='editorial-desk')reject('DAILY_MANAGER_ONLY',403);
 const projection=projectCenter(data,now);
 const today=taipeiToday(now);
 const resultFor=date=>projection.errors.includes('NBA')?null:dailyPerformance(projection.rows,date);
 if(raw===null)return {status:'empty',batch:null,rows:[],canImport:false,performance:resultFor(today),omitted:[]};
 let payload;
 try{payload=validateDaily(raw,now);}catch{reject('DAILY_INBOX_INVALID',409);}
 const scoreDate=dayBefore(payload.date);
 const base={status:'checked',batch:{date:payload.date,lockedAt:payload.lockedAt,entries:payload.entries.length},performance:resultFor(scoreDate),performanceDate:scoreDate};
 // Prevent silently replacing or materializing stale/far-future batches.
 if(payload.date<today||payload.date>dayAfter(today)||!data.nba||projection.errors.includes('NBA')){
  if(importToken!==null)reject('DAILY_INBOX_BLOCKED',409);
  return {...base,status:'blocked',rows:[],omitted:[],canImport:false,reason:'賽事日期已過或審核資料不可用'};
 }
 let feed=null,feedState='checked';
 try{feed=await feedReader();}catch{feedState='unavailable';}
 let prepared;
 try{prepared=prepareDaily(payload,{events:data.nba.events,articles:data.nba.articles,feed,now});}
 catch{feedState='unavailable';prepared=prepareDaily(payload,{events:data.nba.events,articles:data.nba.articles,now});}
 const listed=await store.ownRows();
 const allMatched=prepared.rows.every(r=>r.draft!==null&&r.match!==null)&&prepared.omitted.length===0&&(prepared.canStage||prepared.preparationOnly);
 // If any match remains preparation-only, none of this batch is promoted by this operation.
 const preparationOnly=!prepared.canStage;
 const drafts=[],rows=[];
 for(const r of prepared.rows){
  const prior=r.match&&listed.find(x=>ownArticle(x,member.user_id)&&(x.request.payload.draft.id===r.draft?.id||x.request.payload.draft.matchId===r.match.id));
  const item={time:r.entry.time,away:r.entry.away,home:r.entry.home,title:r.entry.title,summary:r.entry.summary,body:r.entry.body,matchId:r.match?.id??null,startAt:r.match?.startAt??null,state:r.state,saved:prior?{id:prior.id,state:prior.state,version:prior.version}:null,directions:[r.entry.primary,r.entry.secondary].map(rule=>rule&&r.match?directionText(rule,r.match):null)};
  // Don't expose another account's records or overwrite any own existing article (including edited/returned).
  if(allMatched&&!prior){
   try{
    const request=makeRequest('article',{sport:'NBA',analystId:'editorial-desk',matchStartAt:r.match.startAt,preparationOnly,draft:r.draft},now);
    const {req,verdict}=normalizeOwnRequest(member,request,now,check,true);
    if(!preparationOnly&&verdict.state!=='ready')throw Error('not ready');
    drafts.push({owner_id:member.user_id,request:req,state:'draft',version:1,planned_publish_at:null});
   }catch{item.state='blocked';}
  }
  rows.push(item);
 }
 const allValid=allMatched&&!rows.some(r=>r.state==='blocked');
 const canImport=allValid&&drafts.length>0&&listed.length+drafts.length<=100;
 const token=hash({payload,rows:rows.map(({matchId,startAt,state,saved})=>({matchId,startAt,state,saved})),omitted:prepared.omitted.map(m=>m.id),preparationOnly});
 const response={...base,feedState,rows,omitted:prepared.omitted.map(m=>({id:m.id,time:m.time,away:m.away,home:m.home})),canImport,preparationOnly,token,newCount:canImport?drafts.length:0,savedCount:rows.filter(r=>r.saved).length};
 if(importToken===null)return response;
 if(typeof importToken!=='string'||!/^[0-9a-f]{64}$/.test(importToken)||importToken!==token)reject('DAILY_INBOX_CHANGED',409);
 if(!canImport)reject('DAILY_INBOX_BLOCKED',409);
 // One PostgreSQL statement (all-or-nothing). Existing RLS/guard, DB unique article index,
 // and audit trigger remain authoritative; a concurrent duplicate aborts the entire insert.
 const inserted=await store.insertMany(drafts);
 if(!Array.isArray(inserted)||inserted.length!==drafts.length||inserted.some(r=>r.owner_id!==member.user_id||r.state!=='draft'||r.version!==1))reject('DAILY_INBOX_UNCONFIRMED',502);
 return {created:inserted.length,preparationOnly};
}
export function dailyImportToken(body){
 if(!exact(body,['token'])||typeof body.token!=='string'||!/^[0-9a-f]{64}$/.test(body.token))reject('INVALID_ACTION');
 return body.token;
}
