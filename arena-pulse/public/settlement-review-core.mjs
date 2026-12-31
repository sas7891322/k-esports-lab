// Reviewed settlement projection and breakdowns. No network, payments or raw draft material.
import {eligibleAnalyses,validateArticles} from './article-core.mjs';
import {reconcileSettlements,summarizeSettlements,gradeAnalysis,resultFacts} from './nba-settlement.mjs';
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const keys=(obj,fields)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===fields.length&&fields.every(k=>Object.hasOwn(obj,k));
const rowKeys=['state','outcome','matchId','analysisId','rule','resultRevision','resultObservedAt','sequence'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function verifyAudit(audit,records,events){
 if(!Array.isArray(audit))throw Error('INVALID_AUDIT');
 const rmap=new Map(records.map(a=>[a.id,a])),emap=new Map(events.map(e=>[e.id,e]));
 for(const row of audit){
  if(!keys(row,rowKeys))throw Error('INVALID_AUDIT_ROW');
  const r=rmap.get(row.analysisId),m=emap.get(row.matchId);
  if(!r||!m||r.matchId!==m.id)throw Error('AUDIT_ARTICLE_MISMATCH');
  let v;try{v=JSON.parse(row.resultRevision)}catch{throw Error('INVALID_AUDIT_REVISION')}
  if(!Array.isArray(v)||v.length!==6||v[0]!==m.id||v[1]!==m.homeId||v[2]!==m.awayId||v[3]!==m.startAt)throw Error('AUDIT_RESULT_IDENTITY');
  const expected=gradeAnalysis(r,{...m,status:'final',homeScore:v[4],awayScore:v[5],updatedAt:row.resultObservedAt});
  if(expected.state!=='settled'||!rowKeys.filter(k=>k!=='sequence').every(k=>row[k]===expected[k]))throw Error('AUDIT_OUTCOME_MISMATCH');
 }
 return audit;
}
export function verifyReviewLog(audit,log,now=new Date().toISOString()){
 if(!Array.isArray(log)||!iso(now))throw Error('INVALID_REVIEW_LOG');
 let previous=0,lastTime='';
 for(const entry of log){
  if(!keys(entry,['previousCount','newCount','candidateDigest','approvedAt','corrections'])||entry.previousCount!==previous||!Number.isSafeInteger(entry.newCount)||entry.newCount<=previous||entry.newCount>audit.length||typeof entry.candidateDigest!=='string'||!/^[a-f0-9]{64}$/.test(entry.candidateDigest)||!iso(entry.approvedAt)||entry.approvedAt<lastTime||entry.approvedAt>now||!Array.isArray(entry.corrections))throw Error('INVALID_REVIEW_LOG');
  const revised=audit.slice(previous,entry.newCount).filter(r=>r.sequence>1);
  if(entry.corrections.length!==revised.length||new Set(entry.corrections.map(c=>c.analysisId)).size!==revised.length)throw Error('INVALID_CORRECTION_LOG');
  for(const c of entry.corrections)if(!keys(c,['analysisId','resultRevision','reason'])||typeof c.reason!=='string'||!c.reason.trim()||c.reason.length>300||!revised.some(r=>r.analysisId===c.analysisId&&r.resultRevision===c.resultRevision))throw Error('INVALID_CORRECTION_LOG');
  if(audit.slice(previous,entry.newCount).some(r=>r.resultObservedAt>entry.approvedAt))throw Error('FUTURE_RESULT');
  previous=entry.newCount;lastTime=entry.approvedAt;
 }
 if(previous!==audit.length)throw Error('UNREVIEWED_AUDIT_ROWS');
 return log;
}
export function settlementProposal(archive,events,audit,log,corrections=[],now=new Date().toISOString()){
 const records=eligibleAnalyses(archive,events,now);verifyAudit(audit,records,events);verifyReviewLog(audit,log,now);
 const initial=reconcileSettlements(records,events,audit);
 if(!Array.isArray(corrections)||new Set(corrections.map(c=>c?.analysisId)).size!==corrections.length)throw Error('INVALID_CORRECTIONS');
 const reviewed=Object.create(null);
 for(const c of corrections){
  if(!keys(c,['analysisId','resultRevision','reason'])||typeof c.reason!=='string'||!c.reason.trim()||c.reason.length>300||!initial.held.some(h=>h.analysisId===c.analysisId&&h.reason==='CORRECTION_REVIEW_REQUIRED'))throw Error('INVALID_CORRECTION');
  const record=records.find(r=>r.id===c.analysisId),m=events.find(e=>e.id===record.matchId);
  if(resultFacts(m)?.revision!==c.resultRevision)throw Error('CORRECTION_REVISION_MISMATCH');
  reviewed[c.analysisId]=c.resultRevision;
 }
 const result=reconcileSettlements(records,events,audit,{reviewedCorrections:reviewed});
 const added=result.audit.slice(audit.length);
 if(added.some(r=>r.resultObservedAt>now))throw Error('FUTURE_RESULT');
 if(corrections.some(c=>!added.some(r=>r.analysisId===c.analysisId&&r.resultRevision===c.resultRevision&&r.sequence>1)))throw Error('CORRECTION_NOT_APPLIED');
 return {previousCount:audit.length,newCount:result.audit.length,corrections,added,held:result.held,audit:result.audit};
}
export function reviewedPerformance(archive,events,audit,log,now=new Date().toISOString()){
 const all=validateArticles(archive,events),records=eligibleAnalyses(all,events,now);
 verifyAudit(audit,records,events);verifyReviewLog(audit,log,now);
 const projected=reconcileSettlements(records,events,audit);
 const saved=new Map(audit.map(r=>[r.analysisId,r])),current=[],held=[...projected.held];
 for(const r of projected.current){
  if(saved.has(r.analysisId)&&same(saved.get(r.analysisId),r))current.push(r);
  else held.push({analysisId:r.analysisId,state:'review',reason:'SETTLEMENT_REVIEW_REQUIRED'});
 }
 const byMarket={},byCategory={};
 const marketById=new Map(records.map(r=>[r.id,r.market]));
 const categoryById=new Map(all.flatMap(a=>a.directions.map((_,i)=>[a.id+'-'+(i+1),a.category])));
 for(const market of ['winner','spread','total','team_total','margin'])byMarket[market]=summarizeSettlements(current.filter(r=>marketById.get(r.analysisId)===market));
 for(const category of ['general','featured'])byCategory[category]=summarizeSettlements(current.filter(r=>categoryById.get(r.analysisId)===category));
 return {approved:records.length,current,held,summary:summarizeSettlements(current),byMarket,byCategory,auditCount:audit.length,reviewCount:log.length};
}
