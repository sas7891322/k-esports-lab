// Evidence-layer revision guard. A checked-in batch is an explicit human-reviewed display revision,
// never an authorization for provider ingestion, auto-settlement, or browser writes.
import {applyOfficialReview,reviewSummary} from './openfootball-review-core.mjs';
import {validateDate} from './contract.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const keys=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const factKeys=['id','localDate','localTime','ft','refs','checked'];
export const reviewBaseKey=m=>[m.id,m.league,m.round,m.sourceDate,m.sourceTime,m.home.teamId,m.away.teamId,m.ft,m.ht];
const copy=v=>structuredClone(v);
export function stageOfficialRevision(events,previousChecks,batch,{sourceCommit,revision}){
 if(!keys(batch,['version','parent','sourceCommit','checked','records','settlementAllowed'])||!/^beta\d+-r\d+$/.test(batch.version)||batch.version===revision||batch.parent!==revision||batch.sourceCommit!==sourceCommit||batch.settlementAllowed!==false||!Array.isArray(batch.records)||!batch.records.length||batch.records.length>100)throw Error('REVISION_BASE_MISMATCH');
 validateDate(batch.checked);
 const previous=applyOfficialReview(events,previousChecks),prior=new Map(previousChecks.map(c=>[c.id,c])),source=new Map(events.map(m=>[m.id,m])),next=new Map(prior),seen=new Set();
 for(const r of batch.records){
  const c=r?.fact,m=source.get(c?.id),old=prior.get(c?.id)??null;
  if(!keys(r,['expected','previous','fact'])||!keys(c,factKeys)||!m||seen.has(c.id)||!equal(r.expected,reviewBaseKey(m))||!equal(r.previous,old)||c.checked!==batch.checked||old&&c.checked<old.checked)throw Error('STALE_OR_INVALID_EVIDENCE');
  // Never erase a previously verified kickoff or final result with partial evidence.
  if(old&&(old.ft!==null&&c.ft===null||old.localTime!==null&&c.localTime===null))throw Error('VERIFIED_FIELD_REMOVED');
  seen.add(c.id);next.set(c.id,copy(c));
 }
 const checks=[...next.values()],reviewed=applyOfficialReview(events,checks);
 const before=new Map(previous.map(m=>[m.id,m])),changes=reviewed.filter(m=>seen.has(m.id)).map(m=>{const p=before.get(m.id);return {id:m.id,dateChanged:m.displayDate!==p.displayDate,timeChanged:m.time!==p.time,scoreChanged:!equal(m.ft,p.ft),scoreAdded:p.ft===null&&m.ft!==null,kickoffAdded:p.time===null&&m.time!==null,previous:p.review??null,next:m.review}});
 return {version:batch.version,parent:revision,checks,reviewed,changes,summary:reviewSummary(reviewed),settlementAllowed:false,publishable:false};
}
// The commit itself is the publication boundary. A preview alone cannot activate anything.
export function activateOfficialRevision(events,previousChecks,batch,context,approval){
 if(approval!==batch?.version)throw Error('REVISION_APPROVAL_REQUIRED');
 return stageOfficialRevision(events,previousChecks,batch,context);
}
