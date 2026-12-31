// Deterministic all-or-nothing handoff; no persistence or publication.
import {footballDraftHandoff,requirePublicationAccess} from './football-publication-core.mjs';
import {approveFootballDraft,validateFootballArticles,footballPerformance} from './football-analysis-core.mjs';
export const batchLimit=10,batchBytes=256000;
const fail=c=>{throw Error(c)};
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const encode=x=>JSON.stringify(x,null,2)+'\n';
export function prepareFootballBatch(input,events,articles,now){
 if(!exact(input,['schema','articles'])||input.schema!=='arena-football-batch-v1'||!Array.isArray(input.articles)||input.articles.length<1||input.articles.length>batchLimit)fail('INVALID_BATCH');
 if(new TextEncoder().encode(encode(input)).length>batchBytes)fail('BATCH_SIZE');
 const ids=new Set(),matches=new Set();
 const drafts=input.articles.map(d=>{
  const a=JSON.parse(footballDraftHandoff(d,events,articles,now));
  if(ids.has(a.id)||matches.has(a.matchId))fail('DUPLICATE_BATCH');
  ids.add(a.id);matches.add(a.matchId);return a;
 });
 return {schema:input.schema,articles:drafts};
}
export function readFootballBatch(raw,events,articles,now){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>batchBytes)fail('BATCH_SIZE');
 return prepareFootballBatch(JSON.parse(raw),events,articles,now);
}
export function confirmedBatchExport(storage,role,raw,expected,confirmed,events,articles,now){
 if(!['edit','review'].includes(role))fail('DENIED');
 requirePublicationAccess(storage,role);
 if(confirmed!==true)fail('CONFIRM_REQUIRED');
 const value=encode(readFootballBatch(raw,events,articles,now));
 if(value!==expected)fail('STALE_PREVIEW');return value;
}
export function approveFootballBatch(input,events,articles,now,digests){
 const batch=prepareFootballBatch(input,events,articles,now);
 if(!Array.isArray(digests)||digests.length!==batch.articles.length||new Set(digests).size!==digests.length)fail('INVALID_DIGESTS');
 return validateFootballArticles([...articles,...batch.articles.map((d,i)=>approveFootballDraft(d,events,now,digests[i]))],events);
}
export function pendingFootballResults(ids,articles,ledger,events,now){
 if(!Array.isArray(ids)||!ids.length||ids.length>batchLimit||new Set(ids).size!==ids.length)fail('INVALID_RESULT_BATCH');
 const rows=footballPerformance(articles,ledger,events,now).rows;
 return ids.map(id=>{const row=rows.find(r=>r.article.id===id);if(!row?.candidate||!['review-pending','revision-pending'].includes(row.state))fail('RESULT_NOT_READY');return row.candidate});
}
export function approveFootballResults(staged,articles,ledger,events,now){
 if(!Array.isArray(staged))fail('INVALID_RESULT_BATCH');
 const ids=staged.map(c=>c?.articleId),current=pendingFootballResults(ids,articles,ledger,events,now);
 if(encode(staged)!==encode(current))fail('STALE_RESULT');
 const next=[...ledger.filter(r=>!ids.includes(r.candidate.articleId)),...current.map(candidate=>({candidate,approvedAt:now}))];
 footballPerformance(articles,next,events,now);return next;
}
