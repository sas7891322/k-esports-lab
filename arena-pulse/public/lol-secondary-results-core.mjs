// Persisted source observations; final fallback only when a previously known exact fixture and BO match.
// Both series providers use Liquipedia: this is a consistency check, not independent official verification.
import {lolSecondaryResultsSnapshot} from './lol-secondary-results-data.mjs';
import {validEssUrl} from './lol-secondary-core.mjs';
const worlds='https://esportsschedule.com/league-of-legends/events/world-championship-2026/';
export const validEssResultUrl=(u,l)=>(l==='Worlds'&&u===worlds)||validEssUrl(u,l)&&u.includes('/events/');
const norm=s=>typeof s==='string'?s.trim().toLowerCase().replace(/\s+/g,' '):'';
const pair=g=>[norm(g.a),norm(g.b)].sort().join('|');
const validScore=(a,b)=>[a,b].every(n=>Number.isInteger(n)&&n>=0&&n<=4)&&a!==b;
const boScore=(bo,a,b)=>[1,3,5,7].includes(bo)&&validScore(a,b)&&Math.max(a,b)===Math.floor(bo/2)+1&&a+b<=bo;
const aligned=(r,p)=>norm(r.a)===norm(p.a)?[r.aScore,r.bScore]:[r.bScore,r.aScore];
function valid(r,now){
 const utc=Date.parse(r?.listedUtc),seen=Date.parse(r?.observedAt);
 if(!r||!/^ess:[a-f0-9]{32}$/.test(r.id)||!validEssResultUrl(r.sourceUrl,r.league)||!validScore(r.aScore,r.bScore)||!norm(r.a)||!norm(r.b)||norm(r.a)===norm(r.b)||!Number.isFinite(utc)||utc>=now||!Number.isFinite(seen)||seen<utc||seen>now+60000)return false;
 const local=new Date(utc+8*3600000).toISOString();
 return r.sourceDate===new Date(utc).toISOString().slice(0,10)&&r.localDate===local.slice(0,10)&&r.localTime===local.slice(11,16);
}
function eligible(g,r){
 if(!g||g.league!==r.league||pair(g)!==pair(r))return false;
 if(g.id===r.id&&g.elapsedSupplement===true)return g.startUtc===r.listedUtc&&g.sourceUrl===r.sourceUrl;
 if(!g.id?.startsWith('trix:'))return false;
 return g.startUtc?g.startUtc===r.listedUtc:g.status==='final'&&g.sourceDate===r.sourceDate;
}
function linkValid(r){
 const l=r.link;
 if(r.linkBlocked===true)return false;
 if(!l||l.league!==r.league||pair(l)!==pair(r)||l.startUtc!==r.listedUtc||l.date!==r.localDate||l.time!==r.localTime)return false;
 const primary=/^trix:\d{1,12}$/.test(l.id)&&/^https:\/\/trixcity\.lol\/(?:event|match)\/[a-z0-9.-]+(?:#m\d{1,12})?$/.test(l.sourceUrl??'');
 const supplemental=l.id===r.id&&/^ess:[a-f0-9]{32}$/.test(l.id)&&l.sourceUrl===r.sourceUrl&&validEssResultUrl(l.sourceUrl,l.league);
 if(!primary&&!supplemental)return false;
 return boScore(l.bestOf,...aligned(r,l));
}
const evidence=r=>({sourceUrl:r.sourceUrl,listedUtc:r.listedUtc,localDate:r.localDate,localTime:r.localTime,observedAt:r.observedAt});
function fallback(p,r){
 const [aScore,bScore]=aligned(r,p);
 if(!boScore(p.bestOf,aScore,bScore))return null;
 // Never let a lower score overwrite a previously observed live score.
 if(p.status==='live'&&[p.aScore,p.bScore].every(Number.isInteger)&&(aScore<p.aScore||bScore<p.bScore))return null;
 const prev=Array.isArray(p.lastLiveScore)?p.lastLiveScore:null;
 if(prev&&prev.every(Number.isInteger)&&(aScore<prev[0]||bScore<prev[1]))return null;
 return {...p,status:'final',aScore,bScore,currentGame:null,sourcePublishedAt:null,liveObservedAt:null,sourceDate:r.sourceDate,
  firstFinalObservedAt:r.observedAt,finalViaSecondary:true,secondaryFinalEvidence:evidence(r),
  ...(r.scoreRevisions?.length?{secondaryScoreRevisions:r.scoreRevisions}:{})};
}
export function withLolFinalResults(packet,secondary=lolSecondaryResultsSnapshot,now=Date.now()){
 const main=new Map((packet.matches||[]).map(g=>[g.id,g])),archive=new Map((packet.archivedFinals||[]).map(g=>[g.id,g]));
 const primary=[...new Map([...archive,...main]).values()],rows=(secondary?.results||[]).filter(r=>valid(r,now));
 const quarantined=new Set([...(Array.isArray(packet.secondaryQuarantinedFixtureIds)?packet.secondaryQuarantinedFixtureIds:[]),...(Array.isArray(secondary?.quarantinedResultIds)?secondary.quarantinedResultIds:[])]);
 const coverage={state:secondary?.state??'unavailable',available:rows.length,matched:0,conflicts:0,fallback:0,unmatched:0,quarantined:0};
 const seen=new Map();for(const r of rows)seen.set(r.id,(seen.get(r.id)||0)+1);
 const candidates=rows.filter(r=>{if(quarantined.has(r.id)){coverage.quarantined++;return false}return true}).map(r=>{
  const eligibleRows=primary.filter(g=>eligible(g,r));
  // A preserved association may restore a missing primary fixture, but never replace a rescheduled/replaced one.
  if(eligibleRows.length===1)return {r,g:eligibleRows[0],restore:false};
  if(!eligibleRows.length&&linkValid(r)&&!primary.some(g=>g.id===r.link.id||g.league===r.league&&pair(g)===pair(r)&&Math.abs(Date.parse(g.startUtc)-Date.parse(r.listedUtc))<86400000))return {r,g:r.link,restore:true};
  return {r,g:null};
 });
 const claims=new Map();for(const {g} of candidates)if(g)claims.set(g.id,(claims.get(g.id)||0)+1);
 for(const {r,g,restore} of candidates){
  if(!g||seen.get(r.id)!==1||claims.get(g.id)!==1){coverage.unmatched++;continue}
  const score=aligned(r,g);
  let next;
  if(g.status==='final'){
   if(g.aScore===score[0]&&g.bScore===score[1]){next={...g,secondaryFinalEvidence:evidence(r)};coverage.matched++}
   else{next={...g,secondaryFinalConflict:{...evidence(r),score}};coverage.conflicts++}
  }else{
   // Source-only result with no matching persisted UTC+BO fixture is not sufficient.
   if(r.linkBlocked===true){next={...g,secondaryFinalConflict:{...evidence(r),score}};coverage.conflicts++}
   else{
   if(!linkValid(r)||r.link.id!==g.id||r.link.bestOf!==g.bestOf){coverage.unmatched++;continue}
   next=fallback(g,r);
   if(!next){next={...g,secondaryFinalConflict:{...evidence(r),score}};coverage.conflicts++}
   else coverage.fallback++;
   }
  }
  if(archive.has(g.id)||restore&&packet.archiveStart&&r.localDate<packet.archiveStart)archive.set(g.id,next);
  else main.set(g.id,next);
 }
 return {...packet,matches:[...main.values()],archivedFinals:[...archive.values()],secondaryResultCoverage:coverage};
}

