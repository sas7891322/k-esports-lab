// Beta 21: replayable local demo revisions; no network, authentication, or public write.
import {parseBaseballCandidate,reviewBaseballCandidates,baseballCandidateJSON,exportBaseballReview,convertMlbFixture,demoMlbFixture,demoBaseballImport} from './baseball-import-core.mjs';
export const BASEBALL_HISTORY_KEY='arena-pulse-baseball-demo-history-v1',MAX_BASEBALL_HISTORY_BYTES=2*1024*1024,MAX_BASEBALL_REVISIONS=30;
const KIND='arena-pulse-baseball-demo-history';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const fail=c=>{throw Error(c)};
const size=s=>new TextEncoder().encode(s).length;
const parse=(s,limit=MAX_BASEBALL_HISTORY_BYTES)=>{if(typeof s!=='string'||size(s)>limit)fail('HISTORY_SIZE');try{return JSON.parse(s)}catch{fail('INVALID_JSON')}};
const raw=e=>JSON.parse(baseballCandidateJSON(e)).events;
function rows(a,allowEmpty=true){
 if(!Array.isArray(a))fail('INVALID_ROWS');
 // Do not strip unknown fields before validating an untrusted backup.
 const p=parseBaseballCandidate(JSON.stringify({kind:'arena-pulse-baseball-candidate',version:1,source:'demo',demo:true,events:a}),{allowEmpty});
 if(p.duplicates)fail('DUPLICATE_HISTORY_ROW');
 return raw(p.events);
}
function merged(before,candidate){
 const r=reviewBaseballCandidates(baseballCandidateJSON(before),baseballCandidateJSON(candidate));
 if(r.warnings.length)fail('AMBIGUOUS_MAKEUP');
 return {after:raw(r.merged),summary:r.summary};
}
export function readBaseballPending(text){
 const p=parse(text,1024*1024);
 if(!exact(p,['kind','version','source','demo','publication','summary','baseline','candidate','merged'])||p.kind!=='arena-pulse-baseball-pending-review'||p.version!==1||p.source!=='demo'||p.demo!==true||p.publication!=='not-approved-not-published')fail('PENDING_ONLY');
 const baseline=rows(p.baseline),candidate=rows(p.candidate,false),after=rows(p.merged),computed=merged(baseline,candidate),s=computed.summary;
 if(!eq(after,computed.after))fail('MERGED_MISMATCH');
 if(!exact(p.summary,Object.keys(s))||Object.keys(s).some(k=>k!=='duplicates'&&p.summary[k]!==s[k])||!Number.isSafeInteger(p.summary.duplicates)||p.summary.duplicates<0||p.summary.duplicates>200-baseline.length-candidate.length)fail('SUMMARY_MISMATCH');
 return {baseline,candidate,merged:after};
}
export const emptyBaseballHistory=()=>({kind:KIND,version:1,source:'demo',demo:true,revisions:[]});
function validMeta(meta){
 if(!meta||typeof meta.reviewer!=='string'||!/^[A-Za-z0-9_-]{1,24}$/.test(meta.reviewer)||typeof meta.reason!=='string'||meta.reason.trim()!==meta.reason||meta.reason.length<4||meta.reason.length>160||/[\u0000-\u001f\u007f]/.test(meta.reason))fail('REVIEW_METADATA');
 const at=meta.at;
 if(typeof at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(at)||!Number.isFinite(Date.parse(at))||new Date(at).toISOString()!==at)fail('INVALID_REVIEW_TIME');
}
export function diffBaseballSnapshots(before,after){
 const a=new Map(before.map(e=>[e.externalId,e])),b=new Map(after.map(e=>[e.externalId,e]));
 return [...new Set([...a.keys(),...b.keys()])].sort().flatMap(id=>{
  const previous=a.get(id)??null,next=b.get(id)??null;
  return eq(previous,next)?[]:[{type:!previous?'new':!next?'removed':'updated',externalId:id,previous,next}];
 });
}
function correction(current,candidate){
 const c=rows(candidate,false);if(c.length!==1)fail('ONE_CORRECTION_ONLY');
 const e=c[0],old=current.find(x=>x.externalId===e.externalId);
 if(!old||old.status!=='final'||e.status!=='final')fail('FINAL_ONLY');
 if(Object.keys(old).some(k=>!['updatedAt','homeScore','awayScore','innings'].includes(k)&&!eq(old[k],e[k])))fail('CORRECTION_IDENTITY');
 if(e.updatedAt<=old.updatedAt)fail('STALE_REVISION');
 // Only run values may be corrected; the number of innings and played-half mask is immutable.
 if(e.innings.length!==old.innings.length||e.innings.some((i,n)=>i.inning!==old.innings[n].inning||(i.homeRuns===null)!==(old.innings[n].homeRuns===null)))fail('CORRECTION_INNING_STRUCTURE');
 if(e.homeScore===old.homeScore&&e.awayScore===old.awayScore&&eq(e.innings,old.innings))fail('NO_CHANGE');
 return rows(current.map(x=>x.externalId===e.externalId?e:x));
}
export function replayBaseballHistory(h){
 if(!exact(h,['kind','version','source','demo','revisions'])||h.kind!==KIND||h.version!==1||h.source!=='demo'||h.demo!==true||!Array.isArray(h.revisions)||h.revisions.length>MAX_BASEBALL_REVISIONS)fail('INVALID_HISTORY');
 const snapshots=[[]],details=[];
 for(let i=0;i<h.revisions.length;i++){
  const r=h.revisions[i],before=snapshots[i];
  if(!exact(r,['version','parent','type','reviewer','reason','at','candidate','target'])||r.version!==i+1||r.parent!==i)fail('BROKEN_CHAIN');
  validMeta(r);if(i&&r.at<h.revisions[i-1].at)fail('REVIEW_TIME_REGRESSION');
  let after;
  if(r.type==='apply'&&r.target===null){after=merged(before,rows(r.candidate,false)).after}
  else if(r.type==='correct'&&r.target===null)after=correction(before,r.candidate);
  else if(r.type==='rollback'&&Array.isArray(r.candidate)&&!r.candidate.length&&Number.isInteger(r.target)&&r.target>=0&&r.target<i)after=snapshots[r.target];
  else fail('INVALID_ACTION');
  const changes=diffBaseballSnapshots(before,after);if(!changes.length)fail('NO_CHANGE');
  snapshots.push(after);details.push({record:r,changes,count:after.length});
 }
 return {snapshots,details,current:snapshots.at(-1)};
}
export function serializeBaseballHistory(h){replayBaseballHistory(h);const s=JSON.stringify(h);if(size(s)>MAX_BASEBALL_HISTORY_BYTES)fail('HISTORY_SIZE');return s}
export function parseBaseballHistory(text){const h=parse(text);replayBaseballHistory(h);return h}
function append(h,type,candidate,target,meta,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 validMeta(meta);const n=h.revisions.length;if(n>=MAX_BASEBALL_REVISIONS)fail('HISTORY_LIMIT');
 const next={...h,revisions:[...h.revisions,{version:n+1,parent:n,type,reviewer:meta.reviewer,reason:meta.reason,at:meta.at,candidate,target}]};
 serializeBaseballHistory(next);return next;
}
function preview(before,after,candidate){const changes=diffBaseballSnapshots(before,after);if(!changes.length)fail('NO_CHANGE');return {before,after,changes,candidate}}
export function previewBaseballPending(h,text){
 const r=readBaseballPending(text),v=replayBaseballHistory(h);
 // Even V0 must match the explicitly empty baseline. No silent adoption of an unreviewed baseline.
 if(!eq(v.current,r.baseline))fail('BASELINE_MISMATCH');
 return preview(v.current,r.merged,r.candidate);
}
export function approveBaseballPending(h,text,meta,confirmed){const p=previewBaseballPending(h,text);return append(h,'apply',p.candidate,null,meta,confirmed)}
export function previewBaseballCorrection(h,text){
 const v=replayBaseballHistory(h),p=parseBaseballCandidate(text);
 if(p.duplicates)fail('DUPLICATE_HISTORY_ROW');const c=raw(p.events);
 return preview(v.current,correction(v.current,c),c);
}
export function approveBaseballCorrection(h,text,meta,confirmed){const p=previewBaseballCorrection(h,text);return append(h,'correct',p.candidate,null,meta,confirmed)}
export function previewBaseballRollback(h,target){
 const v=replayBaseballHistory(h),n=h.revisions.length;
 if(!Number.isInteger(target)||target<0||target>=n)fail('INVALID_TARGET');
 return preview(v.current,v.snapshots[target],[]);
}
export function approveBaseballRollback(h,target,meta,confirmed){previewBaseballRollback(h,target);return append(h,'rollback',[],target,meta,confirmed)}
export function previewBaseballRestore(existing,text){
 const next=parseBaseballHistory(text),before=replayBaseballHistory(existing).current,v=replayBaseballHistory(next),after=v.current;
 if(existing.revisions.length>next.revisions.length||!eq(existing.revisions,next.revisions.slice(0,existing.revisions.length)))fail('BACKUP_DIVERGENCE');
 if(existing.revisions.length===next.revisions.length)fail('NO_CHANGE');
 return {before,after,changes:diffBaseballSnapshots(before,after),next,added:v.details.slice(existing.revisions.length)};
}
export function restoreBaseballHistory(existing,text,confirmed){if(confirmed!==true)fail('REVIEW_REQUIRED');return previewBaseballRestore(existing,text).next}
export function loadBaseballBaseline(storage){const s=storage.getItem(BASEBALL_HISTORY_KEY);return baseballCandidateJSON(replayBaseballHistory(s===null?emptyBaseballHistory():parseBaseballHistory(s)).current)}
export function demoBaseballPending(h){
 const current=replayBaseballHistory(h).current;
 if(!current.length){
  const mlb=JSON.parse(convertMlbFixture(demoMlbFixture())).events,cpbl=JSON.parse(demoBaseballImport().candidate).events;
  return exportBaseballReview(baseballCandidateJSON([]),baseballCandidateJSON([...mlb,...cpbl]),true);
 }
 const e=current.find(x=>x.status==='scheduled');if(!e)fail('NO_SCHEDULED_SAMPLE');
 const next={...e,startAt:new Date(Date.parse(e.startAt)+3600000).toISOString(),updatedAt:new Date(Date.parse(e.updatedAt)+3600000).toISOString()};
 return exportBaseballReview(baseballCandidateJSON(current),baseballCandidateJSON([next]),true);
}
export function demoBaseballCorrection(h){
 const e=replayBaseballHistory(h).current.find(x=>x.status==='final');if(!e)fail('FINAL_ONLY');
 const innings=e.innings.map((i,n)=>n===0?{...i,homeRuns:i.homeRuns+1}:i);
 return baseballCandidateJSON([{...e,homeScore:e.homeScore+1,innings,updatedAt:new Date(Date.parse(e.updatedAt)+3600000).toISOString()}]);
}
