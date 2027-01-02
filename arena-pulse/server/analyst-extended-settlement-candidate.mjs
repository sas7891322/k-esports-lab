// Read-only bridge from verified source packets to future extended-sport ledger.
// It must not write, issue an entitlement, or count a preparation draft as performance.
// Existing MLB/CPBL copies are not independent providers; existing LoL archive is historical.
import {baseballOutcomeCandidate} from '../public/baseball-analysis-core.mjs';
import {lolOutcomeCandidate} from '../public/lol-analysis-readiness.mjs';
const sports=new Set(['MLB','CPBL','LoL']);
const rejected=reason=>({state:'review',reason,outcomes:null,eligibleForPerformance:false});
const iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))?new Date(t).toISOString():null;
export function extendedSettlementCandidate({sport,draft,match,publishedAt,now,evidence}){
 if(!sports.has(sport)||!draft||draft.sport!==sport||draft.preparationOnly===true||draft.published!==true||!match||!iso(now)||!iso(publishedAt)||iso(publishedAt)>iso(now))return rejected('PUBLICATION_UNVERIFIED');
 try{
  if(sport==='LoL'){
   if(!evidence?.lolPacket||!evidence?.lolArchive)return rejected('SOURCE_UNAVAILABLE');
   const r=lolOutcomeCandidate({draft,match,packet:evidence.lolPacket,archive:evidence.lolArchive,now:iso(now),publishedAt:iso(publishedAt)});
   return r.state==='candidate'?{...r,sport,reason:'LEDGER_NOT_ENABLED'}:rejected('RESULT_UNVERIFIED');
  }
  if(match.league!==sport||!Array.isArray(evidence?.baseball?.[sport]))return rejected('SOURCE_UNAVAILABLE');
  const rows=evidence.baseball[sport].filter(g=>g.id===match.id);
  if(rows.length!==1)return rejected('RESULT_UNVERIFIED');
  const r=baseballOutcomeCandidate({draft,match,final:rows[0],agreed:rows,now:iso(now),publishedAt:iso(publishedAt)});
  return r.state==='candidate'?{...r,sport,reason:'LEDGER_NOT_ENABLED'}:rejected('RESULT_UNVERIFIED');
 }catch{return rejected('RESULT_UNVERIFIED');}
}
// Only the verified provider-agreement arrays produced by readSourceStability may be supplied.
// This interface is intentionally server-only and does not expose raw packets over an API.
export function extendedSettlementPreview(publications,evidence,now){
 if(!Array.isArray(publications)||publications.length>200)throw Error('INVALID_PUBLICATION_BATCH');
 const seen=new Set();
 return publications.map(p=>{
  if(typeof p?.id!=='string'||!p.id||seen.has(p.id))throw Error('INVALID_PUBLICATION_ID');
  seen.add(p.id);
  return {id:p.id,...extendedSettlementCandidate({...p,evidence,now})};
 });
}
