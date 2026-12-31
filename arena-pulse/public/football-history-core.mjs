// Beta 25: replayable local demo revisions; no network, authentication, or public write.
import {parseFootballCandidate,reviewFootballCandidates,footballCandidateJSON,exportFootballReview,demoFootballImport} from './football-import-core.mjs';
export const FOOTBALL_HISTORY_KEY='arena-pulse-football-demo-history-v1',MAX_FOOTBALL_HISTORY_BYTES=2*1024*1024,MAX_FOOTBALL_REVISIONS=30;
const KIND='arena-pulse-football-demo-history';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const fail=c=>{throw Error(c)};
const size=s=>new TextEncoder().encode(s).length;
const parse=(s,limit=MAX_FOOTBALL_HISTORY_BYTES)=>{if(typeof s!=='string'||size(s)>limit)fail('HISTORY_SIZE');try{return JSON.parse(s)}catch{fail('INVALID_JSON')}};
const raw=e=>JSON.parse(footballCandidateJSON(e)).events;
function rows(a,allowEmpty=true){
 if(!Array.isArray(a))fail('INVALID_ROWS');
 // Do not strip unknown fields before validating an untrusted backup.
 const p=parseFootballCandidate(JSON.stringify({kind:'arena-pulse-football-candidate',version:1,source:'demo',demo:true,events:a}),{allowEmpty});
 if(p.duplicates)fail('DUPLICATE_HISTORY_ROW');
 return raw(p.events);
}
function merged(before,candidate){
 const r=reviewFootballCandidates(footballCandidateJSON(before),footballCandidateJSON(candidate));
 return {after:raw(r.merged),summary:r.summary};
}
export function readFootballPending(text){
 const p=parse(text,1024*1024);
 if(!exact(p,['kind','version','source','demo','publication','summary','baseline','candidate','merged'])||p.kind!=='arena-pulse-football-pending-review'||p.version!==1||p.source!=='demo'||p.demo!==true||p.publication!=='not-approved-not-published')fail('PENDING_ONLY');
 const baseline=rows(p.baseline),candidate=rows(p.candidate,false),after=rows(p.merged),computed=merged(baseline,candidate),s=computed.summary;
 if(!eq(after,computed.after))fail('MERGED_MISMATCH');
 if(!exact(p.summary,Object.keys(s))||Object.keys(s).some(k=>k!=='duplicates'&&p.summary[k]!==s[k])||!Number.isSafeInteger(p.summary.duplicates)||p.summary.duplicates<0||p.summary.duplicates>200-baseline.length-candidate.length)fail('SUMMARY_MISMATCH');
 return {baseline,candidate,merged:after};
}
export const emptyFootballHistory=()=>({kind:KIND,version:1,source:'demo',demo:true,revisions:[]});
export function validateFootballReviewMeta(meta){
 if(!meta||typeof meta.reviewer!=='string'||!/^[A-Za-z0-9_-]{1,24}$/.test(meta.reviewer)||typeof meta.reason!=='string'||meta.reason.trim()!==meta.reason||meta.reason.length<4||meta.reason.length>160||/[\u0000-\u001f\u007f]/.test(meta.reason))fail('REVIEW_METADATA');
 const at=meta.at;
 if(typeof at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(at)||!Number.isFinite(Date.parse(at))||new Date(at).toISOString()!==at)fail('INVALID_REVIEW_TIME');
}
export function diffFootballSnapshots(before,after){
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
 if(Object.keys(old).some(k=>!['updatedAt','homeScore','awayScore','halfTime'].includes(k)&&!eq(old[k],e[k])))fail('CORRECTION_IDENTITY');
 if(e.updatedAt<=old.updatedAt)fail('STALE_REVISION');
 // Correct goals in a known score breakdown, not whether half-time evidence exists.
 if((old.halfTime===null)!==(e.halfTime===null))fail('CORRECTION_HALF_TIME_STRUCTURE');
 if(e.homeScore===old.homeScore&&e.awayScore===old.awayScore&&eq(e.halfTime,old.halfTime))fail('NO_CHANGE');
 return rows(current.map(x=>x.externalId===e.externalId?e:x));
}
export function replayFootballHistory(h){
 if(!exact(h,['kind','version','source','demo','revisions'])||h.kind!==KIND||h.version!==1||h.source!=='demo'||h.demo!==true||!Array.isArray(h.revisions)||h.revisions.length>MAX_FOOTBALL_REVISIONS)fail('INVALID_HISTORY');
 const snapshots=[[]],details=[];
 for(let i=0;i<h.revisions.length;i++){
  const r=h.revisions[i],before=snapshots[i];
  if(!exact(r,['version','parent','type','reviewer','reason','at','candidate','target'])||r.version!==i+1||r.parent!==i)fail('BROKEN_CHAIN');
  validateFootballReviewMeta(r);if(i&&r.at<h.revisions[i-1].at)fail('REVIEW_TIME_REGRESSION');
  let after;
  if(r.type==='apply'&&r.target===null){after=merged(before,rows(r.candidate,false)).after}
  else if(r.type==='correct'&&r.target===null)after=correction(before,r.candidate);
  else if(r.type==='rollback'&&Array.isArray(r.candidate)&&!r.candidate.length&&Number.isInteger(r.target)&&r.target>=0&&r.target<i)after=snapshots[r.target];
  else fail('INVALID_ACTION');
  const changes=diffFootballSnapshots(before,after);if(!changes.length)fail('NO_CHANGE');
  snapshots.push(after);details.push({record:r,changes,count:after.length});
 }
 return {snapshots,details,current:snapshots.at(-1)};
}
export function serializeFootballHistory(h){replayFootballHistory(h);const s=JSON.stringify(h);if(size(s)>MAX_FOOTBALL_HISTORY_BYTES)fail('HISTORY_SIZE');return s}
export function parseFootballHistory(text){const h=parse(text);replayFootballHistory(h);return h}
function append(h,type,candidate,target,meta,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 validateFootballReviewMeta(meta);const n=h.revisions.length;if(n>=MAX_FOOTBALL_REVISIONS)fail('HISTORY_LIMIT');
 const next={...h,revisions:[...h.revisions,{version:n+1,parent:n,type,reviewer:meta.reviewer,reason:meta.reason,at:meta.at,candidate,target}]};
 serializeFootballHistory(next);return next;
}
function preview(before,after,candidate){const changes=diffFootballSnapshots(before,after);if(!changes.length)fail('NO_CHANGE');return {before,after,changes,candidate}}
export function previewFootballPending(h,text){
 const r=readFootballPending(text),v=replayFootballHistory(h);
 // Even V0 must match the explicitly empty baseline. No silent adoption of an unreviewed baseline.
 if(!eq(v.current,r.baseline))fail('BASELINE_MISMATCH');
 return preview(v.current,r.merged,r.candidate);
}
export function approveFootballPending(h,text,meta,confirmed){const p=previewFootballPending(h,text);return append(h,'apply',p.candidate,null,meta,confirmed)}
export function previewFootballCorrection(h,text){
 const v=replayFootballHistory(h),p=parseFootballCandidate(text);
 if(p.duplicates)fail('DUPLICATE_HISTORY_ROW');const c=raw(p.events);
 return preview(v.current,correction(v.current,c),c);
}
export function approveFootballCorrection(h,text,meta,confirmed){const p=previewFootballCorrection(h,text);return append(h,'correct',p.candidate,null,meta,confirmed)}
export function previewFootballRollback(h,target){
 const v=replayFootballHistory(h),n=h.revisions.length;
 if(!Number.isInteger(target)||target<0||target>=n)fail('INVALID_TARGET');
 return preview(v.current,v.snapshots[target],[]);
}
export function approveFootballRollback(h,target,meta,confirmed){previewFootballRollback(h,target);return append(h,'rollback',[],target,meta,confirmed)}
export function previewFootballRestore(existing,text){
 const next=parseFootballHistory(text),before=replayFootballHistory(existing).current,v=replayFootballHistory(next),after=v.current;
 if(existing.revisions.length>next.revisions.length||!eq(existing.revisions,next.revisions.slice(0,existing.revisions.length)))fail('BACKUP_DIVERGENCE');
 if(existing.revisions.length===next.revisions.length)fail('NO_CHANGE');
 return {before,after,changes:diffFootballSnapshots(before,after),next,added:v.details.slice(existing.revisions.length)};
}
export function restoreFootballHistory(existing,text,confirmed){if(confirmed!==true)fail('REVIEW_REQUIRED');return previewFootballRestore(existing,text).next}
export function loadFootballBaseline(storage){const s=storage.getItem(FOOTBALL_HISTORY_KEY);return footballCandidateJSON(replayFootballHistory(s===null?emptyFootballHistory():parseFootballHistory(s)).current)}
export function demoFootballPending(h){
 const current=replayFootballHistory(h).current;
 if(!current.length){
  const sample=demoFootballImport(),all=reviewFootballCandidates(sample.baseline,sample.candidate).merged;
  return exportFootballReview(footballCandidateJSON([]),footballCandidateJSON(all),true);
 }
 const e=current.find(x=>x.status==='scheduled');if(!e)fail('NO_SCHEDULED_SAMPLE');
 const next={...e,startAt:new Date(Date.parse(e.startAt)+3600000).toISOString(),updatedAt:new Date(Date.parse(e.updatedAt)+3600000).toISOString()};
 return exportFootballReview(footballCandidateJSON(current),footballCandidateJSON([next]),true);
}
export function demoFootballCorrection(h){
 const e=replayFootballHistory(h).current.find(x=>x.status==='final');if(!e)fail('FINAL_ONLY');
 return footballCandidateJSON([{...e,homeScore:e.homeScore+1,updatedAt:new Date(Date.parse(e.updatedAt)+3600000).toISOString()}]);
}
