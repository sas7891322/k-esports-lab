// Standardized editorial handoff, no network or authority to publish.
import {prepareDraft,validateArticles,eligibleAnalyses,visibleArticles} from './article-core.mjs';
import {reconcileSettlements,summarizeSettlements,resultFacts} from './nba-settlement.mjs';
import {reviewedPerformance} from './settlement-review-core.mjs';
export const MAX_BATCH_BYTES=262144;
const kind='arena-pulse-analysis-handoff';
export function validateHandoff(raw,events,archive,now=new Date().toISOString()){
 if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==3||!Object.hasOwn(raw,'schemaVersion')||!Object.hasOwn(raw,'kind')||!Object.hasOwn(raw,'articles')||raw.schemaVersion!==1||raw.kind!==kind||!Array.isArray(raw.articles)||raw.articles.length<1||raw.articles.length>20)throw Error('INVALID_HANDOFF');
 const ids=new Set(validateArticles(archive,events).map(a=>a.id));
 const articles=raw.articles.map(a=>{
  const d=prepareDraft(a,events,now);
  if(ids.has(d.id))throw Error('DUPLICATE_ARTICLE');
  ids.add(d.id);return d;
 });
 return Object.freeze({schemaVersion:1,kind,articles:Object.freeze(articles)});
}
export function serializeHandoff(raw,events,archive,now){
 const text=JSON.stringify(validateHandoff(raw,events,archive,now),null,2)+'\n';
 if(new TextEncoder().encode(text).length>MAX_BATCH_BYTES)throw Error('HANDOFF_TOO_LARGE');
 return text;
}
export function parseHandoff(text,events,archive,now){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BATCH_BYTES)throw Error('HANDOFF_TOO_LARGE');
 return validateHandoff(JSON.parse(text),events,archive,now);
}
export function combineDrafts(articles,events,archive,now){
 return validateHandoff({schemaVersion:1,kind,articles},events,archive,now);
}
export function publicationReport(archive,events,audit=[],now=new Date().toISOString(),reviewLog=null){
 const all=validateArticles(archive,events),visible=new Set(visibleArticles(all,events,now).map(a=>a.id));
 const eligible=eligibleAnalyses(all,events,now),ledger=reviewLog===null?reconcileSettlements(eligible,events,audit):reviewedPerformance(all,events,audit,reviewLog,now);
 const settled=new Map(ledger.current.map(r=>[r.analysisId,r])),held=new Map(ledger.held.map(r=>[r.analysisId,r]));
 const eventMap=new Map(events.map(m=>[m.id,m]));
 const rows=all.filter(a=>a.approvedAt<=now).map(a=>{
  const m=eventMap.get(a.matchId),proof=a.publicationProof&&a.publicationProof.observedAt<=now?a.publicationProof:null;
  const directions=a.directions.map((r,i)=>{
   const id=a.id+'-'+(i+1),s=settled.get(id),h=held.get(id);
   return {id,market:r.market,status:s?'settled':h?h.state:'unverified',outcome:s?.outcome??null,reason:h?.reason??null};
  });
  const current=directions.filter(d=>d.status==='settled').map(d=>settled.get(d.id));
  return {id:a.id,title:a.title,category:a.category,matchId:a.matchId,approvedAt:a.approvedAt,publishedAt:proof?.observedAt??null,deploymentRef:proof?.deploymentRef??null,visible:visible.has(a.id),matchStatus:m.status,finalScore:resultFacts(m)?{home:m.homeScore,away:m.awayScore}:null,directions,settled:current.length,summary:summarizeSettlements(current)};
 });
 return {rows,eligible:eligible.length,settled:ledger.current.length,held:ledger.held.length,summary:summarizeSettlements(ledger.current)};
}
