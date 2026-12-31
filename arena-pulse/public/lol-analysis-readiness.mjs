// LoL public-analysis preparation and review evidence. No writes, no publication or ledger authority.
import {lolSourceLeagues} from './lol-schedule-core.mjs';
import {verifySeriesMaps} from './lol-series-map-core.mjs';
import {assertLol2026Archive} from './lol-2026-archive-core.mjs';

const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const validId=id=>typeof id==='string'&&/^trix:[1-9]\d{0,11}$/.test(id);
const team=s=>typeof s==='string'&&s===s.trim()&&s.length>=2&&s.length<=120&&!/[<>\x00-\x1f\x7f]/.test(s)&&!(/^(tbd|tba|unknown|bye|待定|未定|未公布)(?:\b|$)/i.test(s)||/^(?:winner|loser|seed|team)\s*(?:of\b|\d+$)/i.test(s));
const sameTeam=(a,b)=>a.normalize('NFKC').toLowerCase()===b.normalize('NFKC').toLowerCase();
const formats=[1,3,5];
const timestamp=(g)=>{const t=iso(g?.startUtc);if(!t)return false;const local=new Date(Date.parse(t)+28800000).toISOString();return g.date===local.slice(0,10)&&g.time===local.slice(11,16);};
const blocked=g=>!!(g.previousStartUtc||g.secondaryFinalConflict||g.finalViaSecondary||g.secondaryScoreRevisions?.length||g.elapsedSupplement||g.revision||g.demo||g.announcementOnly);
const sameIdentity=(a,b)=>!!a&&!!b&&a.id===b.id&&a.league===b.league&&a.a===b.a&&a.b===b.b&&iso(a.startUtc)===iso(b.startUtc)&&a.date===b.date&&a.time===b.time&&a.bestOf===b.bestOf;
const validIdentity=g=>!!g&&validId(g.id)&&lolSourceLeagues.includes(g.league)&&team(g.a)&&team(g.b)&&!sameTeam(g.a,g.b)&&formats.includes(g.bestOf)&&timestamp(g)&&!blocked(g);
const eventLink=g=>new RegExp('^https://trixcity\\.lol/event/[a-z0-9-]+#m'+g.id.slice(5)+'$').test(g.sourceUrl??'');
const resultLink=g=>new RegExp('^https://trixcity\\.lol/match/'+g.id.slice(5)+'-[a-z0-9.-]+-\\d{4}-\\d{2}-\\d{2}$').test(g.sourceUrl??'')&&g.sourceUrl.endsWith(g.sourceDate??'!');
const knownSchedule=g=>validIdentity(g)&&eventLink(g)&&g.status==='scheduled'&&g.aScore===null&&g.bScore===null&&g.currentGame===null&&!g.lastLiveObservedAt&&!g.lastLiveScore&&!g.liveObservedAt;
const scores=(a,b,bo)=>formats.includes(bo)&&[a,b].every(v=>Number.isSafeInteger(v)&&v>=0)&&a!==b&&Math.max(a,b)===(bo+1)/2&&a+b<=bo;
const packets=p=>[...(Array.isArray(p?.matches)?p.matches:[]),...(Array.isArray(p?.archivedFinals)?p.archivedFinals:[])];
const countIds=rows=>{const counts=new Map();for(const g of rows)if(g&&typeof g.id==='string')counts.set(g.id,(counts.get(g.id)??0)+1);return counts;};
const quarantined=p=>new Set([...(p?.quarantinedIds??[]),...(p?.secondaryQuarantinedFixtureIds??[]),...(p?.nativeQuarantinedIds??[])]);
export function lolAnalysisReadiness(packet,now=new Date().toISOString()){
 const n=iso(now);if(!n)throw Error('INVALID_CLOCK');
 const all=packets(packet),counts=countIds(all),hold=quarantined(packet);
 const observed=iso(packet?.nativeCheckedAt),published=iso(packet?.nativePublication?.upcoming);
 const feedOk=packet?.nativeAvailable?.upcoming===true&&packet?.nativePublicationState?.upcoming!=='older'&&observed&&observed<=n&&Date.parse(n)-Date.parse(observed)<=900000&&published&&published<=observed;
 const current=feedOk&&Array.isArray(packet?.nativeUpcomingEvidence)?packet.nativeUpcomingEvidence:[],currentCount=countIds(current);
 const evidenceIndex=new Map(current.map(g=>[g.id,g]));
 const schedule=all.filter(g=>knownSchedule(g)&&iso(g.startUtc)>n&&counts.get(g.id)===1&&!hold.has(g.id)).map(g=>{
   const e=evidenceIndex.get(g.id),confirmed=!!e&&currentCount.get(g.id)===1&&knownSchedule(e)&&sameIdentity(g,e)&&g.sourceUrl===e.sourceUrl;
   return {...g,startUtc:iso(g.startUtc),evidence:confirmed?'current-source':'saved-schedule',verifiedAt:confirmed?observed:null,publicationAllowed:false};
 }).sort((a,b)=>a.startUtc.localeCompare(b.startUtc)||a.id.localeCompare(b.id));
 return {schema:'arena-lol-analysis-readiness-v1',schedule,summary:{saved:schedule.length,confirmed:schedule.filter(g=>g.evidence==='current-source').length,publishable:0,leagues:[...new Set(schedule.map(g=>g.league))]},sourceState:feedOk?'checked':packet?.nativeAvailable?'unavailable':'not-checked',checkedAt:observed,publishedAt:published,publicationAllowed:false};
}
const keys=(r,names)=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.keys(r).length===names.length&&names.every(n=>Object.hasOwn(r,n));
const side=v=>v==='a'||v==='b',direction=v=>v==='over'||v==='under',half=v=>typeof v==='number'&&Number.isFinite(v)&&Number.isInteger(v*2);
export function validateLolAnalysisRules(rules,bo){
 if(!formats.includes(bo)||!Array.isArray(rules)||rules.length<1||rules.length>6)throw Error('INVALID_LOL_RULES');
 const used=new Set();
 return rules.map(r=>{
  const m=r?.market;let ok=false,group=m;
  if(m==='series_winner')ok=keys(r,['market','side'])&&side(r.side);
  if(m==='map_spread')ok=keys(r,['market','side','line'])&&side(r.side)&&half(r.line)&&Math.abs(r.line)<=bo;
  if(m==='total_maps')ok=keys(r,['market','direction','line'])&&direction(r.direction)&&half(r.line)&&r.line>=1&&r.line<=bo;
  if(m==='exact_score')ok=keys(r,['market','aScore','bScore'])&&scores(r.aScore,r.bScore,bo);
  if(m==='map_winner'){ok=keys(r,['market','map','side'])&&Number.isSafeInteger(r.map)&&r.map>=1&&r.map<=bo&&side(r.side);group=m+':'+r.map;}
  if(!ok||used.has(group))throw Error('INVALID_OR_DUPLICATE_LOL_RULE');used.add(group);return Object.freeze({...r});
 });
}
const publicText=(v,min,max)=>typeof v==='string'&&v.trim()===v&&v.length>=min&&v.length<=max&&!/[<>\x00-\x08\x0b-\x1f\x7f]/.test(v)&&!/私人(?:投注|帳號|決策|追蹤)|本金|下注金額|資金配置|bankroll|(?:password|api.key|access.token)\s*[:=]/i.test(v);
export function prepareLolAnalysis({matchId,title,body,rules},readiness,now){
 const n=iso(now),m=readiness?.schedule?.filter(g=>g.id===matchId)??[];
 if(!n||m.length!==1||!knownSchedule(m[0])||iso(m[0].startUtc)<=n||readiness.publicationAllowed!==false)throw Error('LOL_SCHEDULE_UNVERIFIED');
 if(!publicText(title,1,100)||!publicText(body,1,12000))throw Error('INVALID_PUBLIC_TEXT');
 const g=m[0],fresh=g.evidence==='current-source'&&iso(g.verifiedAt)&&iso(g.verifiedAt)<=n&&Date.parse(n)-Date.parse(g.verifiedAt)<=900000;
 return Object.freeze({schema:'arena-lol-preparation-v1',sport:'LoL',matchId:g.id,matchStartAt:iso(g.startUtc),league:g.league,teamA:g.a,teamB:g.b,bestOf:g.bestOf,title,body,directions:validateLolAnalysisRules(rules,g.bestOf),sourceEvidence:fresh?'current-source':'saved-schedule',preparationOnly:true,published:false});
}
export function lolSeriesEvidence(packet,archive,now=new Date().toISOString()){
 const n=iso(now);if(!n)throw Error('INVALID_CLOCK');
 const a=assertLol2026Archive(archive),all=packets(packet),counts=countIds(all),hold=quarantined(packet);
 if(iso(a.observedAt)>n)return {mapCount:0,matched:[],qualified:[]};
 const mapRows=a.rows.map(([id,league,date,number,a,b,winner])=>({id,league,date,number,a,b,winner}));
 const verified=verifySeriesMaps(all,mapRows),matched=[],qualified=[];
 for(const g of all){
  if(counts.get(g.id)!==1||hold.has(g.id)||blocked(g)||!validId(g.id)||!verified.has(g.id)||g.status!=='final'||!resultLink(g)||!iso(g.firstFinalObservedAt)||iso(g.firstFinalObservedAt)>n)continue;
  const v=verified.get(g.id);
  const record={id:g.id,league:g.league,a:g.a,b:g.b,startUtc:iso(g.startUtc),date:g.date,time:g.time,bestOf:g.bestOf,aScore:g.aScore,bScore:g.bScore,maps:v.maps,mapDate:v.mapDate,sourceObservedAt:iso(g.firstFinalObservedAt),archiveObservedAt:iso(a.observedAt)};
  matched.push(record);
  if(validIdentity(g)&&scores(g.aScore,g.bScore,g.bestOf)&&iso(g.startUtc)<iso(g.firstFinalObservedAt)&&v.mapDate===g.date&&iso(a.observedAt)>iso(g.startUtc))qualified.push(record);
 }
 return {mapCount:a.rows.length,matched,qualified};
}
const verdict=v=>v===0?'push':v>0?'hit':'miss';
export function gradeLolAnalysis(rules,bo,a,b,maps){
 if(!scores(a,b,bo)||!Array.isArray(maps)||maps.length!==a+b||new Set(maps.map(m=>m.id)).size!==maps.length||maps.some((m,i)=>m.number!==i+1||!side(m.winner)||typeof m.id!=='string')||maps.filter(m=>m.winner==='a').length!==a||maps.filter(m=>m.winner==='b').length!==b||maps.slice(0,-1).filter(m=>m.winner==='a').length>=(bo+1)/2||maps.slice(0,-1).filter(m=>m.winner==='b').length>=(bo+1)/2)throw Error('LOL_FINAL_REVIEW');
 return validateLolAnalysisRules(rules,bo).map(r=>{
  const left=r.side==='a'?a:b,right=r.side==='a'?b:a;
  if(r.market==='series_winner')return left>right?'hit':'miss';
  if(r.market==='map_spread')return verdict(left-right+r.line);
  if(r.market==='total_maps')return verdict((a+b-r.line)*(r.direction==='over'?1:-1));
  if(r.market==='exact_score')return r.aScore===a&&r.bScore===b?'hit':'miss';
  return r.map>maps.length?'void':maps[r.map-1].winner===r.side?'hit':'miss';
 });
}
export function lolOutcomeCandidate({draft,match,packet,archive,now,publishedAt}){
 const review={state:'review',outcomes:null,eligibleForPerformance:false};
 const n=iso(now),p=iso(publishedAt);if(!n||!p||draft?.preparationOnly===true||draft?.published===false||!knownSchedule(match)||p>=iso(match.startUtc)||p>n||draft?.matchId!==match.id||draft.matchStartAt!==iso(match.startUtc)||draft.bestOf!==match.bestOf||draft.teamA!==match.a||draft.teamB!==match.b||draft.league!==match.league)return review;
 try{
  const all=packets(packet).filter(g=>g.id===match.id),evidence=lolSeriesEvidence(packet,archive,n).qualified.filter(g=>g.id===match.id);
  if(all.length!==1||evidence.length!==1||!sameIdentity(match,all[0]))return review;
  const g=evidence[0],outcomes=gradeLolAnalysis(draft.directions,g.bestOf,g.aScore,g.bScore,g.maps);
  return {state:'candidate',outcomes,finalScore:[g.aScore,g.bScore],source:'series-map-cross-check',eligibleForPerformance:false};
 }catch{return review;}
}
