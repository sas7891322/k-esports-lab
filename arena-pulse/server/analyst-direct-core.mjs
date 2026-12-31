// Direct publication: actual DB-backed public article, never a Git proof or retroactive prediction.
import {assertMember,assertVersion,publicationAuthor,reject,uuid} from './analyst-member-core.mjs';
import {validateRequest} from '../public/analyst-management-core.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {projectCenter,directionText} from '../public/analyst-center-core.mjs';
import {projectDirectory} from '../public/analyst-directory-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
import {directEligibility} from './analyst-direct-eligibility.mjs';
import {directSettlement} from '../public/analyst-direct-settlement.mjs';
export {directEligibility};
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const iso=t=>{const d=new Date(t);return (typeof t==='string'||t instanceof Date)&&Number.isFinite(d.getTime())?d.toISOString():null;};
const digest=t=>typeof t==='string'&&/^[a-f0-9]{64}$/.test(t);
function receipt(raw){if(!raw||!uuid(raw.id)||!uuid(raw.request_id)||!Number.isSafeInteger(raw.request_version)||raw.request_version<1||!iso(raw.published_at))reject('DIRECT_UNCONFIRMED',502);return {id:raw.id,requestId:raw.request_id,version:raw.request_version,publishedAt:iso(raw.published_at)};}
export async function directPublish({member,store,gateway,body,now,data,registry}){
 assertMember(member);if(!gateway)reject('DIRECT_UNAVAILABLE',503);
 if(!exact(body,['id','version'])||!uuid(body.id)||!Number.isSafeInteger(body.version)||body.version<1)reject('INVALID_ACTION');
 const author=await publicationAuthor(member,store);if(!author)reject('DIRECT_FORBIDDEN',403);
 const row=await store.one(body.id);if(!row||row.owner_id!==member.user_id)reject('DIRECT_FORBIDDEN',403);assertVersion(row,body.version);
 if(row.request?.operation!=='article'||row.request.payload?.analystId!==author)reject('DIRECT_FORBIDDEN',403);
 // Safe idempotent response to a retry, including after kickoff. A withdrawn article stays withdrawn.
 const existing=(await gateway.status(member.user_id)).find(x=>x.request_id===row.id&&x.request_version===row.version);
 if(existing)return {publication:receipt(existing),hidden:!!existing.hidden_at,published:true};
 if(!['draft','submitted','accepted'].includes(row.state))reject('DIRECT_NOT_READY',409);
 const checked=directEligibility(row.request,now,data,registry);if(!checked)reject('DIRECT_NOT_READY',409);
 const items=await gateway.publish(member.user_id,row.id,row.version,checked.request,checked.match),r=items.length===1?receipt(items[0]):null;
 if(!r||r.requestId!==row.id||r.version!==row.version||r.publishedAt>=checked.match.startAt)reject('DIRECT_UNCONFIRMED',502);
 return {publication:r,published:true,hidden:false};
}
export async function directStatus({member,store,gateway}){
 if(!gateway)return {available:false,manager:false,publications:[]};
 assertMember(member);
 try{
  const rows=await gateway.status(member.user_id),manager=member.role==='admin'&&await store.accountCapability();
  if(!Array.isArray(rows))reject('DIRECT_UNCONFIRMED',502);
  return {available:true,manager,limited:rows.length>200,publications:rows.slice(0,200).map(x=>{
   const r=receipt(x);if(typeof x.title!=='string'||typeof x.analyst_id!=='string'||!['NBA','football'].includes(x.sport))reject('DIRECT_UNCONFIRMED',502);
   return {...r,analystId:x.analyst_id,sport:x.sport,title:x.title,hiddenAt:iso(x.hidden_at)};
  })};
 }catch(e){if(e.message==='DIRECT_UNAVAILABLE'||e.message==='DIRECT_UNCONFIRMED')return {available:false,manager:false,publications:[]};throw e;}
}
export async function directHide({member,store,gateway,body}){
 assertMember(member);if(!gateway)reject('DIRECT_UNAVAILABLE',503);
 if(member.role!=='admin'||!await store.accountCapability())reject('DIRECT_FORBIDDEN',403);
 if(!exact(body,['id','reason'])||!uuid(body.id)||typeof body.reason!=='string'||!body.reason.trim()||body.reason.trim().length>300)reject('INVALID_ACTION');
 const rows=await gateway.hide(member.user_id,body.id,body.reason.trim());
 if(rows.length!==1||rows[0].id!==body.id||!iso(rows[0].hidden_at))reject('DIRECT_UNCONFIRMED',502);
 return {id:body.id,hiddenAt:iso(rows[0].hidden_at)};
}
export async function directFeed({gateway,now,data=loadCenterData(),registry=analystDirectory,settlementData=data}){
 if(!gateway)return {available:false,rows:[]};
 const raw=await gateway.feed(),projection=projectCenter(data,now),model=projectDirectory(registry,projection,now),rows=[],seen=new Set();
 if(!model.valid||!Array.isArray(raw))reject('DIRECT_UNAVAILABLE',503);
 for(const x of raw.slice(0,200)){
  try{
   const m=x.match_snapshot,t=iso(x.published_at);
   if(!uuid(x.id)||!digest(x.request_sha)||!t||t>now||!exact(m,['id','league','home','away','date','startAt','status'])||!Object.values(m).every(v=>typeof v==='string')||m.status!=='scheduled'||!iso(m.startAt)||t>=m.startAt||!/^\d{4}-\d{2}-\d{2}$/.test(m.date))throw Error('bad');
   const p=validateRequest({schemaVersion:1,kind:'arena-pulse-analyst-management-request',operation:'article',payload:{sport:x.sport,analystId:x.analyst_id,matchStartAt:m.startAt,preparationOnly:false,draft:x.draft}},now).payload,d=p.draft;
   if(m.id!==d.matchId||!model.people.some(a=>a.id===p.analystId&&a.sports.includes(p.sport)))throw Error('bad');
   const key=p.sport+':'+d.id,authorMatch=p.analystId+'|'+p.sport+'|'+m.id;
   if(seen.has(key)||seen.has(authorMatch)||model.rows.some(r=>r.key===key||r.analystId===p.analystId&&r.sport===p.sport&&r.match.id===m.id))throw Error('bad');
   seen.add(key);seen.add(authorMatch);
   // Direct rows have actual DB publication timestamps. Existing Git settlement evidence is never fabricated.
   const rules=p.sport==='NBA'?d.directions:[{market:'football',direction:d.direction}];
   const result=directSettlement({sport:p.sport,author:p.analystId,draft:d,snapshot:m,publishedAt:t,now,group:p.sport==='NBA'?settlementData.nba:settlementData.football,verified:!projection.errors.includes(p.sport)});
   rows.push({key,id:d.id,sport:p.sport,analystId:p.analystId,title:d.title,summary:d.summary,body:d.body,category:d.category??'general',match:{...m,status:result.settlement.state==='settled'?'final':m.status},approvedAt:t,publishedAt:t,visible:true,proof:'neon:'+x.id,reviewDigest:x.request_sha,publicationKind:'direct',directions:rules.map((rule,i)=>({market:rule.market,label:directionText(rule,m),state:result.states?.[i]??result.settlement.state,candidate:null})),finalScore:result.finalScore,settlement:result.settlement,performanceExcluded:result.performanceExcluded});
  }catch{reject('DIRECT_UNCONFIRMED',502);}
 }
 return {available:true,limited:raw.length>200,rows};
}

