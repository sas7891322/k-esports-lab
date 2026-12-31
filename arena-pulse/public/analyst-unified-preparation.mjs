// Shared, public-data-only preparation contract for sports whose automatic
// settlement authority is not yet complete. No publication, proof or grading
// permission can be supplied by a client. All match IDs are source-bound.
import {baseballReadiness,validateBaseballRules} from './baseball-analysis-core.mjs';
import {lolAnalysisReadiness,validateLolAnalysisRules} from './lol-analysis-readiness.mjs';
import {lolSeriesSnapshot} from './lol-series-data.mjs';
export const extendedSports=Object.freeze(['MLB','CPBL','LoL']);
const date=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const today=n=>new Date(Date.parse(n)+28800000).toISOString().slice(0,10);
const iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))?new Date(t).toISOString():null;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const text=(v,max)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=max&&!/[<>\x00-\x08\x0b-\x1f\x7f]/.test(v);
export function validatePreparationDraft(d,sport){
 const common=['schemaVersion','id','matchId','source','title','summary','body','directions'];
 if(!extendedSports.includes(sport)||!exact(d,sport==='LoL'?[...common,'bestOf']:Object.hasOwn(d??{},'matchDate')?[...common,'matchDate']:common)||d.schemaVersion!==1||d.source!=='analysis-center'||typeof d.id!=='string'||!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(d.id)||!text(d.title,100)||!text(d.summary,300)||!text(d.body,12000))throw Error('INVALID_PREPARATION_DRAFT');
 const id=d.matchId;
 if(Object.hasOwn(d,'matchDate')&&(!date(d.matchDate)||sport!=='CPBL'||typeof id!=='string'||!id.startsWith('cpbl-announced:')))throw Error('INVALID_PREPARATION_DATE');
 if(typeof id!=='string'||!(sport==='LoL'?/^trix:[1-9]\d{0,11}$/.test(id):sport==='MLB'?/^(?:bdl-mlb:[1-9]\d{0,14}|mlb-announced:20\d{2}-\d{2}-\d{2}:[A-Z0-9]{2,5}:[A-Z0-9]{2,5})$/.test(id):/^(?:rebas-cpbl:CPBL-20\d{2}-[A-Za-z0-9]{1,12}:[1-9]\d{0,2}|cpbl-announced:20\d{2}-\d{2}-\d{2}:[A-Z0-9]{2,5}:[A-Z0-9]{2,5})$/.test(id)))throw Error('INVALID_PREPARATION_MATCH');
 const directions=sport==='LoL'?validateLolAnalysisRules(d.directions,d.bestOf):validateBaseballRules(d.directions);
 if(directions.length>5)throw Error('INVALID_PREPARATION_DRAFT');
 return Object.freeze({...d,directions});
}
export function preparationCatalog(now,{lolPacket=lolSeriesSnapshot,monthPacket=null}={}){
 const n=iso(now);if(!n)throw Error('INVALID_CLOCK');
 const readiness=baseballReadiness({now:n,monthPacket}),lol=lolAnalysisReadiness(lolPacket,n);
 const matches=[];
 // An announced MLB matchup with an actual published kickoff can be used for
 // a private draft. Its announcement ID NEVER enters a publication/settlement
 // ledger, even if a provider ID later appears; the author must reselect it.
 for(const r of readiness.rows){
  const startAt=iso(r.startAt);
  if(r.state==='identity-conflict'||(startAt?startAt<=n:r.league!=='CPBL'||!date(r.date)||r.date<=today(n)))continue;
  // Missing kickoff remains null. Date-only drafts cannot carry a publishing
  // plan, be submitted, or be considered a match for public results.
  matches.push({sport:r.league,id:r.providerId??r.id,home:r.home,away:r.away,league:r.league,startAt,date:r.date,preparationOnly:true,evidence:!startAt?'date-only':r.providerId?'provider-schedule':'announcement-only'});
 }
 for(const r of lol.schedule)matches.push({sport:'LoL',id:r.id,home:r.a,away:r.b,league:r.league,startAt:iso(r.startUtc),bestOf:r.bestOf,preparationOnly:true,evidence:r.evidence});
 return {matches,readiness:{MLB:{...readiness.summary.MLB,reason:'provider-id-and-independent-final-required'},CPBL:{...readiness.summary.CPBL,reason:'confirmed-kickoff-and-provider-id-required'},LoL:{...lol.summary,reason:'series-and-map-settlement-authority-required'}}};
}
export function inspectPreparation(p,now,catalog=preparationCatalog(now)){
 if(!extendedSports.includes(p.sport)||p.preparationOnly!==true)return {state:'blocked',reason:'此運動尚未具備完整發布及結算權限'};
 if(p.matchStartAt!==null&&p.matchStartAt<=now||p.matchStartAt===null&&p.draft.matchDate<=today(now))return {state:'expired',reason:'原賽事已開賽，不可事後補發'};
 const found=catalog.matches.filter(m=>m.sport===p.sport&&m.id===p.draft.matchId);
 if(found.length!==1)return {state:'blocked',reason:'無法核對原始賽事，請重新選擇'};
 const m=found[0];
 if(m.startAt!==p.matchStartAt||p.matchStartAt===null&&p.draft.matchDate!==m.date||p.sport==='LoL'&&p.draft.bestOf!==m.bestOf)return {state:'conflict',reason:'賽程或賽制已異動，請重新核對'};
 return {state:'preparation',reason:'已核對準備用賽程；尚未開放公開發布與績效入帳',match:m};
}
