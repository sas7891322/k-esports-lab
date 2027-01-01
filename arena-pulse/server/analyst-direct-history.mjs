// Long-term archive page, durable ledger validation, and manager-triggered reconciliation.
// Public reads never write. No credentials / source provider / schedule changes.
import {directFeed} from './analyst-direct-core.mjs';
import {assertMember,reject,uuid} from './analyst-member-core.mjs';
import {validDirectSettlementRow,qaAuthor} from '../public/analyst-direct-settlement.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
const pageSize=100;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const precise=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(x)&&Number.isFinite(Date.parse(x));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const compare=(n)=>n>0?'hit':n<0?'miss':'push';
const sameMatch=(a,b)=>{try{return eq(JSON.parse(a).slice(0,4),JSON.parse(b).slice(0,4));}catch{return false;}};
const longResult=(r,states,score,settlement)=>({...r,match:{...r.match,status:settlement.state==='settled'?'final':'scheduled'},directions:r.directions.map((d,i)=>({...d,state:states?.[i]??settlement.state,candidate:null})),finalScore:score,settlement});
const hold=(r,reason)=>longResult(r,null,null,{mode:'reviewed-results-v1',state:'review',reason,source:null,revision:null,observedAt:null});
export function outcomesFor(sport,draft,score){
 const [h,a]=score;
 if(sport==='football')return [draft.direction===(h===a?'draw':h>a?'home':'away')?'hit':'miss'];
 return draft.directions.map(rule=>{
  const s=rule.side==='home'?h:a,o=rule.side==='home'?a:h;
  switch(rule.market){case'winner':return s>o?'hit':'miss';case'spread':return compare((s-o)*2+rule.line*2);case'total':return compare((h+a-rule.line)*(rule.direction==='over'?2:-2));case'team_total':return compare((s-rule.line)*(rule.direction==='over'?2:-2));case'margin':return s-o>=rule.min&&s-o<=rule.max?'hit':'miss';default:throw Error('invalid market');}
 });
}
export function validateHistoryCursor(cursor,now){
 if(!iso(now))reject('DIRECT_HISTORY_CURSOR',400);
 if(cursor==null)return {asOf:now,beforeAt:null,beforeId:null};
 if(!exact(cursor,['asOf','beforeAt','beforeId'])||!iso(cursor.asOf)||cursor.asOf>now||!precise(cursor.beforeAt)||Date.parse(cursor.beforeAt)>Date.parse(cursor.asOf)||!uuid(cursor.beforeId))reject('DIRECT_HISTORY_CURSOR',400);
 return cursor;
}
export function readHistoryCursor(params){
 const names=['asOf','beforeAt','beforeId'];
 if([...params.keys()].some(k=>k!=='action'&&!names.includes(k))||names.some(k=>params.getAll(k).length>1))reject('DIRECT_HISTORY_CURSOR',400);
 const present=names.filter(k=>params.has(k));
 if(!present.length)return null;
 if(present.length!==3)reject('DIRECT_HISTORY_CURSOR',400);
 return Object.fromEntries(names.map(k=>[k,params.get(k)]));
}
function validateLedger(row,raw,now){
 const l=raw.ledger;
 if(l==null)return null;
 if(row.performanceExcluded||!exact(l,['sequence','requestSha','source','revision','observedAt','finalScore','outcomes','recordedAt'])||!Number.isSafeInteger(l.sequence)||l.sequence<1||l.sequence>10000||l.requestSha!==row.reviewDigest||!iso(l.recordedAt)||l.recordedAt<=row.match.startAt||l.recordedAt>now||!Array.isArray(l.finalScore)||l.finalScore.length!==2||!Array.isArray(l.outcomes)||l.outcomes.length!==row.directions.length)reject('DIRECT_HISTORY_INVALID',502);
 const result=longResult(row,l.outcomes,l.finalScore,{mode:'reviewed-results-v1',state:'settled',reason:null,source:l.source,revision:l.revision,observedAt:l.observedAt});
 if(!validDirectSettlementRow(result,now)||!eq(outcomesFor(row.sport,raw.draft,l.finalScore),l.outcomes)||row.sport==='NBA'&&l.observedAt>l.recordedAt||row.sport==='football'&&(l.source==='football-verified-feed'?Date.parse(l.observedAt):Date.parse(l.observedAt+'T00:00:00+08:00'))>Date.parse(l.recordedAt))reject('DIRECT_HISTORY_INVALID',502);
 return {...result,ledgerSequence:l.sequence,recordedAt:l.recordedAt};
}
// A newly verified result is not official long-term evidence until recorded.
// Existing durable results survive archive retention, but explicit contradictory
// evidence holds them pending an audited correction.
export function reconcileHistoryRow(row,raw,now,archiveEvent){
 const old=validateLedger(row,raw,now),s=row.settlement;
 if(row.performanceExcluded)return {row:{...row,ledgerSequence:0,recordedAt:null},candidate:null};
 if(s.state!=='settled'){
  if(old&&(['MATCH_MISSING','SOURCE_UNAVAILABLE'].includes(s.reason)||s.reason==='NOT_FINAL'&&row.sport==='NBA'&&iso(archiveEvent?.updatedAt)&&archiveEvent.updatedAt<old.settlement.observedAt||s.reason==='NOT_FINAL'&&row.sport==='football'&&old.settlement.source==='football-verified-feed'&&typeof archiveEvent?.observedDate==='string'&&archiveEvent.observedDate<=old.settlement.observedAt.slice(0,10)&&archiveEvent.kickoffChecked===true))return {row:old,candidate:null};
  return {row:{...(old?hold(row,'ARCHIVE_CONFLICT'):row),ledgerSequence:old?.ledgerSequence??0,recordedAt:old?.recordedAt??null},candidate:null};
 }
 if(old){
  if(!sameMatch(old.settlement.revision,s.revision))return {row:{...hold(row,'MATCH_IDENTITY_CHANGED'),ledgerSequence:old.ledgerSequence,recordedAt:old.recordedAt},candidate:null};
  if(eq(old.finalScore,row.finalScore)&&eq(old.directions.map(d=>d.state),row.directions.map(d=>d.state)))return {row:old,candidate:null};
  if(old.settlement.source!==s.source)return {row:{...hold(row,'RESULT_SOURCE_CONFLICT'),ledgerSequence:old.ledgerSequence,recordedAt:old.recordedAt},candidate:null};
  if(s.observedAt<old.settlement.observedAt&&(row.sport==='NBA'||s.source==='football-verified-feed'))return {row:old,candidate:null};
  if(s.observedAt<=old.settlement.observedAt)return {row:{...hold(row,'CORRECTION_STALE'),ledgerSequence:old.ledgerSequence,recordedAt:old.recordedAt},candidate:null};
 }
 const candidate={publicationId:raw.id,requestSha:row.reviewDigest,expectedSequence:old?.ledgerSequence??0,source:s.source,revision:s.revision,observedAt:s.observedAt,finalScore:row.finalScore,outcomes:row.directions.map(d=>d.state)};
 return {row:{...hold(row,old?'CORRECTION_AWAITING_LEDGER':'AWAITING_LEDGER'),ledgerSequence:old?.ledgerSequence??0,recordedAt:old?.recordedAt??null},candidate};
}
function validPageOrder(rows,cursor){
 let previous=cursor.beforeAt?{cursor_at:cursor.beforeAt,id:cursor.beforeId}:null;
 const seen=new Set();
 for(const r of rows){
  if(!uuid(r.id)||!precise(r.cursor_at)||Date.parse(r.cursor_at)!==new Date(r.published_at).getTime()||Date.parse(r.cursor_at)>Date.parse(cursor.asOf)||typeof r.hidden!=='boolean'||seen.has(r.id)||previous&&(r.cursor_at>previous.cursor_at||r.cursor_at===previous.cursor_at&&r.id>=previous.id))reject('DIRECT_HISTORY_INVALID',502);
  seen.add(r.id);previous=r;
 }
}
function compact(row,hidden){
 // Deliberately omit title, body, summary, direction labels and moderation reason.
 return {key:row.key,id:row.id,sport:row.sport,analystId:row.analystId,match:{id:row.match.id,date:row.match.date,startAt:row.match.startAt,status:row.match.status},publishedAt:row.publishedAt,approvedAt:row.approvedAt,visible:true,proof:row.proof,publicationKind:'direct',performanceExcluded:row.performanceExcluded,finalScore:row.finalScore,settlement:row.settlement,ledgerSequence:row.ledgerSequence,recordedAt:row.recordedAt,hidden,historyOnly:true,directions:row.directions.map(x=>({market:x.market,state:x.state,candidate:null,label:'方向'}))};
}
async function readPage({gateway,cursor,now,data=loadCenterData(),registry=analystDirectory,settlementData=data}){
 const key=validateHistoryCursor(cursor,now);
 if(!gateway?.history)reject('DIRECT_HISTORY_SCHEMA_PENDING',503);
 const raw=await gateway.history(key.asOf,key.beforeAt,key.beforeId);
 if(!Array.isArray(raw)||raw.length>pageSize+1)reject('DIRECT_HISTORY_INVALID',502);
 validPageOrder(raw,key);
 const entries=raw.slice(0,pageSize),projected=(await directFeed({gateway:{feed:async()=>entries},now,data,registry,settlementData})).rows;
 const result=projected.map((row,i)=>{
  const original=entries[i];if(row.proof!=='neon:'+original.id)reject('DIRECT_HISTORY_INVALID',502);
  return {...reconcileHistoryRow(row,original,now,(row.sport==='NBA'?settlementData.nba:settlementData.football)?.events?.find(e=>e.id===row.match.id)),hidden:original.hidden};
 });
 const last=entries.at(-1);
 const next=raw.length>pageSize?{asOf:key.asOf,beforeAt:last.cursor_at,beforeId:last.id}:null;
 return {result,next,asOf:key.asOf};
}
// Legacy feed is a browsing fallback only. Without the durable ledger, no
// computed score or direction can be presented as a recorded result.
export async function directRecentFeed(args){
 const result=await directFeed(args);
 return {...result,rows:result.rows.map(row=>row.settlement.state==='settled'?hold(row,'AWAITING_LEDGER'):row)};
}
export async function directHistoryPage(args){
 const {result,next,asOf}=await readPage(args);
 return {available:true,asOf,next,rows:result.filter(x=>!x.hidden).map(x=>x.row),performanceRows:result.map(x=>compact(x.row,x.hidden)),awaiting:result.filter(x=>x.candidate).length};
}
export async function directSettlementSync({member,store,gateway,body,now,data,registry}){
 assertMember(member);if(member.role!=='admin'||!await store.accountCapability())reject('DIRECT_FORBIDDEN',403);
 if(!exact(body,['cursor']))reject('DIRECT_HISTORY_CURSOR',400);
 if(!gateway?.recordSettlements)reject('DIRECT_HISTORY_SCHEMA_PENDING',503);
 return reconcilePage({gateway,cursor:body.cursor,now,data,registry,record:entries=>gateway.recordSettlements(member.user_id,entries)});
}
// Machine access is authenticated separately in the API. It cannot select scores, authors or directions.
export async function directAutoSettlementSync({gateway,body,now,data,registry,settlementData}){
 if(!exact(body,['cursor']))reject('DIRECT_HISTORY_CURSOR',400);
 if(!gateway?.recordAutoSettlements)reject('DIRECT_HISTORY_SCHEMA_PENDING',503);
 return reconcilePage({gateway,cursor:body.cursor,now,data,registry,settlementData,record:entries=>gateway.recordAutoSettlements(entries)});
}
async function reconcilePage({gateway,cursor,now,data,registry,settlementData,record}){
 const {result,next}=await readPage({gateway,cursor,now,data,registry,settlementData});
 const entries=result.flatMap(x=>x.candidate?[x.candidate]:[]);let written=0;
 if(entries.length){
  const receipts=await record(entries);
  if(!Array.isArray(receipts)||receipts.length!==entries.length||new Set(receipts.map(r=>r.publication_id)).size!==entries.length)reject('DIRECT_HISTORY_INVALID',502);
  for(const item of entries){
   const r=receipts.find(r=>r.publication_id===item.publicationId);
   if(!r||typeof r.recorded!=='boolean'||!Number.isInteger(r.sequence)||r.sequence<1||r.recorded&&r.sequence!==item.expectedSequence+1||!r.recorded&&r.sequence<Math.max(1,item.expectedSequence))reject('DIRECT_HISTORY_INVALID',502);
   if(r.recorded)written++;
  }
 }
 return {scanned:result.length,written,unchanged:entries.length-written,held:result.filter(x=>!x.candidate&&x.row.settlement.state==='review').length,next};
}

