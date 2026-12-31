// Beta 17: deterministic, replayable local DEMO ledger. Not an authenticated audit log.
import {parseLolCandidate,reviewLolCandidates,candidateJSON,exportLolReview,demoLolImport} from './lol-import-core.mjs';
export const HISTORY_KEY='arena-pulse-lol-demo-history-v1',MAX_HISTORY_BYTES=2*1024*1024,MAX_REVISIONS=30;
const KIND='arena-pulse-lol-demo-history';
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const fail=c=>{throw Error(c)};
const size=s=>new TextEncoder().encode(s).length;
const parse=(s,limit=MAX_HISTORY_BYTES)=>{if(typeof s!=='string'||size(s)>limit)fail('HISTORY_SIZE');try{return JSON.parse(s)}catch{fail('INVALID_JSON')}};
const raw=e=>JSON.parse(candidateJSON(e)).events;
const rows=(a,allowEmpty=true)=>{if(!Array.isArray(a))fail('INVALID_ROWS');const data=JSON.stringify({kind:'arena-pulse-lol-candidate',version:1,source:'demo',demo:true,events:a});const p=parseLolCandidate(data,{allowEmpty});if(p.duplicates)fail('DUPLICATE_HISTORY_ROW');return raw(p.events)};
export function readPending(text){
 const p=parse(text,1024*1024);
 if(!exact(p,['kind','version','source','demo','publication','summary','baseline','candidate','merged'])||p.kind!=='arena-pulse-lol-pending-review'||p.version!==1||p.source!=='demo'||p.demo!==true||p.publication!=='not-approved-not-published')fail('PENDING_ONLY');
 const baseline=rows(p.baseline),candidate=rows(p.candidate,false),merged=rows(p.merged);
 const computed=reviewLolCandidates(candidateJSON(baseline),candidateJSON(candidate));
 if(!eq(raw(computed.merged),merged))fail('MERGED_MISMATCH');
 const s=computed.summary;
 if(!exact(p.summary,Object.keys(s))||Object.keys(s).some(k=>k!=='duplicates'&&p.summary[k]!==s[k])||!Number.isInteger(p.summary.duplicates)||p.summary.duplicates<0||p.summary.duplicates>200-baseline.length-candidate.length)fail('SUMMARY_MISMATCH');
 // Beta16 exported deduplicated rows; only revalidated counts are authoritative here.
 return {baseline,candidate,merged,summary:{new:s.new,updated:s.updated,unchanged:s.unchanged,preserved:s.preserved,total:s.total}};
}
export const emptyHistory=()=>({kind:KIND,version:1,source:'demo',demo:true,initial:[],revisions:[]});
const validMeta=(reviewer,reason,at)=>{
 if(typeof reviewer!=='string'||!/^[A-Za-z0-9_-]{1,24}$/.test(reviewer)||typeof reason!=='string'||reason.trim()!==reason||reason.length<4||reason.length>160||/[\u0000-\u001f\u007f]/.test(reason))fail('REVIEW_METADATA');
 if(typeof at!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(at)||!Number.isFinite(Date.parse(at))||new Date(at).toISOString()!==at)fail('INVALID_REVIEW_TIME');
};
export function diffSnapshots(before,after){
 const a=new Map(before.map(e=>[e.externalId,e])),b=new Map(after.map(e=>[e.externalId,e])),out=[];
 for(const id of [...new Set([...a.keys(),...b.keys()])].sort()){
  const previous=a.get(id)??null,next=b.get(id)??null;
  if(!eq(previous,next))out.push({type:!previous?'new':!next?'removed':'updated',previous,next,externalId:id});
 }
 return out;
}
function applyCorrection(current,candidate){
 const fixed=rows(candidate,false);
 if(fixed.length!==1)fail('ONE_CORRECTION_ONLY');
 const e=fixed[0],old=current.find(x=>x.externalId===e.externalId);
 if(!old||old.status!=='final'||e.status!=='final')fail('FINAL_ONLY');
 if(['externalId','league','home','away','homeId','awayId','startAt','status','bestOf'].some(k=>e[k]!==old[k]))fail('CORRECTION_IDENTITY');
 if(e.updatedAt<=old.updatedAt)fail('STALE_REVISION');
 if(e.homeScore===old.homeScore&&e.awayScore===old.awayScore)fail('NO_CHANGE');
 return rows(current.map(x=>x.externalId===e.externalId?e:x));
}
export function replayHistory(h){
 if(!exact(h,['kind','version','source','demo','initial','revisions'])||h.kind!==KIND||h.version!==1||h.source!=='demo'||h.demo!==true||!Array.isArray(h.revisions)||h.revisions.length>MAX_REVISIONS)fail('INVALID_HISTORY');
 const initial=rows(h.initial);
 if(!h.revisions.length&&initial.length)fail('UNREVIEWED_BASELINE');
 const snapshots=[initial],details=[];
 for(let i=0;i<h.revisions.length;i++){
  const r=h.revisions[i],before=snapshots[i],n=i+1;
  if(!exact(r,['version','parent','type','reviewer','reason','at','candidate','target'])||r.version!==n||r.parent!==i)fail('BROKEN_CHAIN');
  validMeta(r.reviewer,r.reason,r.at);
  if(i>0&&r.at<h.revisions[i-1].at)fail('REVIEW_TIME_REGRESSION');
  let after;
  if(r.type==='apply'&&r.target===null){const c=rows(r.candidate,false);after=raw(reviewLolCandidates(candidateJSON(before),candidateJSON(c)).merged)}
  else if(r.type==='correct'&&r.target===null)after=applyCorrection(before,r.candidate);
  else if(r.type==='rollback'&&Array.isArray(r.candidate)&&r.candidate.length===0&&Number.isInteger(r.target)&&r.target>=0&&r.target<i)after=snapshots[r.target];
  else fail('INVALID_ACTION');
  const changes=diffSnapshots(before,after);if(!changes.length)fail('NO_CHANGE');
  snapshots.push(after);details.push({record:r,changes,count:after.length});
 }
 return {snapshots,details,current:snapshots.at(-1)};
}
export function serializeHistory(h){replayHistory(h);const s=JSON.stringify(h);if(size(s)>MAX_HISTORY_BYTES)fail('HISTORY_SIZE');return s}
export function parseHistory(text){const h=parse(text);replayHistory(h);return h}
function append(h,type,candidate,target,meta,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 const n=h.revisions.length;if(n>=MAX_REVISIONS)fail('HISTORY_LIMIT');
 validMeta(meta?.reviewer,meta?.reason,meta?.at);
 const next={...h,revisions:[...h.revisions,{version:n+1,parent:n,type,reviewer:meta.reviewer,reason:meta.reason,at:meta.at,candidate,target}]};
 serializeHistory(next);return next;
}
export function previewPending(h,text){
 const r=readPending(text),v=replayHistory(h),first=!h.revisions.length;
 if(!first&&!eq(v.current,r.baseline))fail('BASELINE_MISMATCH');
 const before=first?r.baseline:v.current,changes=diffSnapshots(before,r.merged);
 if(!changes.length)fail('NO_CHANGE');
 return {before,after:r.merged,changes,candidate:r.candidate};
}
export function approvePending(h,text,meta,confirmed){
 const p=previewPending(h,text),base=h.revisions.length?h:{...h,initial:p.before};
 return append(base,'apply',p.candidate,null,meta,confirmed);
}
export function previewCorrection(h,text){
 const v=replayHistory(h),c=parseLolCandidate(text);
 if(c.duplicates)fail('DUPLICATE_HISTORY_ROW');
 const candidate=raw(c.events),after=applyCorrection(v.current,candidate);
 return {before:v.current,after,changes:diffSnapshots(v.current,after),candidate};
}
export function approveCorrection(h,text,meta,confirmed){const p=previewCorrection(h,text);return append(h,'correct',p.candidate,null,meta,confirmed)}
export function previewRollback(h,target){
 const v=replayHistory(h),n=h.revisions.length;
 if(!Number.isInteger(target)||target<0||target>=n)fail('INVALID_TARGET');
 const after=v.snapshots[target],changes=diffSnapshots(v.current,after);if(!changes.length)fail('NO_CHANGE');
 return {before:v.current,after,changes};
}
export function approveRollback(h,target,meta,confirmed){previewRollback(h,target);return append(h,'rollback',[],target,meta,confirmed)}
export function restoreHistory(existing,text){
 const restored=parseHistory(text);replayHistory(existing);
 // Backup can restore an empty device or extend the exact existing prefix, never discard revisions.
 if(existing.revisions.length&&(!eq(existing.initial,restored.initial)||existing.revisions.length>restored.revisions.length||!eq(existing.revisions,restored.revisions.slice(0,existing.revisions.length))))fail('BACKUP_DIVERGENCE');
 return restored;
}
// Preview is read-only and can extend history even if the final snapshot is unchanged.
export function previewLolRestore(existing,text){
 const next=restoreHistory(existing,text),before=replayHistory(existing).current,v=replayHistory(next),after=v.current;
 if(existing.revisions.length===next.revisions.length)fail('NO_CHANGE');
 return {before,after,changes:diffSnapshots(before,after),next,added:v.details.slice(existing.revisions.length)};
}
export function approveLolRestore(existing,text,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 return previewLolRestore(existing,text).next;
}
export function demoPending(h){
 const v=replayHistory(h);
 if(!h.revisions.length){const s=demoLolImport();return exportLolReview(s.baseline,s.candidate,true)}
 const e=v.current.find(x=>x.status==='scheduled');if(!e)fail('NO_SCHEDULED_SAMPLE');
 const next={...e,startAt:new Date(Date.parse(e.startAt)+3600000).toISOString(),updatedAt:new Date(Date.parse(e.updatedAt)+3600000).toISOString()};
 return exportLolReview(candidateJSON(v.current),candidateJSON([next]),true);
}
