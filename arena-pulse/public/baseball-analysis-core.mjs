// Baseball analysis evidence boundary: existing free sources, no publication/ledger writes.
// Announcement facts and same-provider archive copies are not independent result authority.
import {baseballTeam,baseballDate,baseballLocalTime,MLB_SOURCE} from './baseball-source.mjs';
import {CPBL_SOURCE,assertCpblPacket} from './baseball-cpbl-source.mjs';
import {cpblHistoryTeam} from './cpbl-history-core.mjs';
import {mlbAnnouncedFixtures} from './mlb-announced.mjs';
import {cpblAnnouncedFixtures} from './cpbl-announced.mjs';
import {assertMlbMonthPacket} from './baseball-live-core.mjs';
const iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))?new Date(t).toISOString():null;
const runs=n=>Number.isSafeInteger(n)&&n>=0&&n<=99;
const plain=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[<>\x00-\x1f\x7f]/.test(v);
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const privateText=/私人(?:投注|決策|追蹤|帳戶|帳號)|本金|投注金額|實際下注|串關金額|資金配置|bankroll|(?:password|api.key|access.token)\s*[:=]/i;
const typeOk=(league,type)=>league==='MLB'?['regular','postseason'].includes(type):league==='CPBL'&&['regular','challenge','taiwan_series'].includes(type);
const validId=g=>g.league==='MLB'?/^bdl-mlb:[1-9]\d{0,14}$/.test(g.id):/^rebas-cpbl:CPBL-20\d{2}-[A-Za-z0-9]{1,12}:[1-9]\d{0,2}$/.test(g.id);
const identity=g=>g&&typeOk(g.league,g.type)&&validId(g)&&g.source===(g.league==='MLB'?MLB_SOURCE:CPBL_SOURCE)&&Number.isSafeInteger(g.season)&&g.season>=2000&&g.season<=2099&&baseballTeam(g.homeId)?.league===g.league&&baseballTeam(g.awayId)?.league===g.league&&g.homeId!==g.awayId&&iso(g.startAt)&&g.date===baseballDate(g.startAt)&&g.time===baseballLocalTime(g.startAt);
const sameIdentity=(a,b)=>!!a&&!!b&&['id','league','source','season','type','homeId','awayId','date','time'].every(k=>a[k]===b[k])&&iso(a.startAt)===iso(b.startAt);
const sameScore=(a,b)=>!!a&&!!b&&a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
const sameInnings=(a,b)=>a.inning===b.inning&&JSON.stringify(a.homeInnings)===JSON.stringify(b.homeInnings)&&JSON.stringify(a.awayInnings)===JSON.stringify(b.awayInnings);
const validFinal=(g,now)=>identity(g)&&!g.announcementOnly&&g.status==='final'&&!g.revision&&runs(g.homeScore)&&runs(g.awayScore)&&g.homeScore!==g.awayScore&&iso(g.observedAt)>iso(g.startAt)&&iso(g.observedAt)<=now;
const dupes=rows=>{const seen=new Set(),duplicates=new Set();for(const g of rows){if(seen.has(g.id))duplicates.add(g.id);seen.add(g.id);}return duplicates;};
export function mlbArchiveAgreement(primary,backup,now){
 if(!iso(now)||!Array.isArray(primary?.games)||!Array.isArray(backup?.games))return [];
 const a=primary.games,b=backup.games,blocked=new Set([...dupes(a),...dupes(b)]),index=new Map(b.map(g=>[g.id,g]));
 return a.filter(g=>g.league==='MLB'&&!blocked.has(g.id)&&validFinal(g,now)&&validFinal(index.get(g.id),now)&&sameIdentity(g,index.get(g.id))&&sameScore(g,index.get(g.id))&&sameInnings(g,index.get(g.id)));
}
export function cpblArchiveAgreement(packet,history,now){
 if(!iso(now)||!history?.rows||!Array.isArray(history.rows))return [];
 try{assertCpblPacket(packet);}catch{return [];}
 const groups=new Map();for(const r of history.rows){const id='rebas-cpbl:'+r[0]+':'+r[1];if(!groups.has(id))groups.set(id,[]);groups.get(id).push(r);}
 return packet.games.filter(g=>{
  const rows=groups.get(g.id);if(rows?.length!==1||!validFinal(g,now))return false;
  const [id,seq,kind,date,time,home,away,h,a,hi,ai]=rows[0];
  return kind===g.type&&date===g.date&&time===g.time&&cpblHistoryTeam(home)?.teamId===g.homeId&&cpblHistoryTeam(away)?.teamId===g.awayId&&h===g.homeScore&&a===g.awayScore&&JSON.stringify(hi)===JSON.stringify(g.homeInnings)&&JSON.stringify(ai)===JSON.stringify(g.awayInnings);
 });
}
const teamsMatch=(a,b)=>a.league===b.league&&a.season===b.season&&a.type===b.type&&a.homeId===b.homeId&&a.awayId===b.awayId;
const exactKickoff=(announcement,g)=>!!announcement.startAt&&teamsMatch(announcement,g)&&iso(announcement.startAt)===iso(g.startAt);
export function baseballReadiness({monthPacket=null,month='2027-03',now=new Date().toISOString()}={}){
 if(!iso(now))throw Error('INVALID_CLOCK');
 let sourceState='unavailable',source=[];
 if(monthPacket){
  try{assertMlbMonthPacket(monthPacket,month,Date.parse(now));source=monthPacket.games;sourceState=source.length?'available':monthPacket.coverage?.complete&&!monthPacket.scanning?'checked-empty':'partial';}
  catch{sourceState='invalid';}
 }
 const mlb=mlbAnnouncedFixtures.filter(g=>g.announcedDate.slice(0,7)===month&&(!g.startAt||iso(g.startAt)>now));
 const cpbl=cpblAnnouncedFixtures.filter(g=>g.date>=baseballDate(now));
 const duplicateIds=dupes(source),rows=[...mlb,...cpbl].map(a=>{
  let state=!a.startAt?'kickoff-unconfirmed':'provider-id-unconfirmed',providerId=null;
  if(a.league==='MLB'&&a.startAt){
   const found=source.filter(g=>exactKickoff(a,g)&&identity(g)&&g.status==='scheduled'&&g.homeScore===null&&g.awayScore===null&&!g.revision&&!duplicateIds.has(g.id)&&iso(g.observedAt)<=now&&Date.parse(now)-Date.parse(g.observedAt)<=86400000);
   if(found.length===1){state='schedule-matched';providerId=found[0].id;}else if(found.length>1)state='identity-conflict';
  }
  return {id:a.id,league:a.league,home:baseballTeam(a.homeId).zhTW,away:baseballTeam(a.awayId).zhTW,date:a.date??a.announcedDate,time:a.time,startAt:a.startAt,state,providerId};
 });
 return {schema:'arena-baseball-readiness-v1',sourceState,providerRows:source.length,rows,summary:Object.fromEntries(['MLB','CPBL'].map(l=>{const r=rows.filter(g=>g.league===l);return [l,{announced:r.length,kickoffKnown:r.filter(g=>g.startAt).length,matched:r.filter(g=>g.state==='schedule-matched').length,publishable:0}];})),publicationAllowed:false,reason:'baseball-publication-schema-pending'};
}
export const baseballMarkets=Object.freeze(['winner','spread','total','team_total']);
const side=v=>['home','away'].includes(v),direction=v=>['over','under'].includes(v);
const half=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max&&Number.isInteger(n*2);
export function validateBaseballRules(rules){
 if(!Array.isArray(rules)||rules.length<1||rules.length>4)throw Error('INVALID_BASEBALL_RULES');
 const seen=new Set();
 return rules.map(r=>{
  const k=r?.market;let ok=false;
  if(k==='winner')ok=exact(r,['market','side'])&&side(r.side);
  if(k==='spread')ok=exact(r,['market','side','line'])&&side(r.side)&&half(r.line,-30,30);
  if(k==='total')ok=exact(r,['market','direction','line'])&&direction(r.direction)&&half(r.line,0,99);
  if(k==='team_total')ok=exact(r,['market','side','direction','line'])&&side(r.side)&&direction(r.direction)&&half(r.line,0,99);
  const group=k==='team_total'?k+':'+r.side:k;
  if(!ok||seen.has(group))throw Error('INVALID_OR_DUPLICATE_BASEBALL_RULE');seen.add(group);return Object.freeze({...r});
 });
}
// A prepared public text is deliberately not a management request or a published article.
// Use stable provider ID only after exact schedule matching, never save an invented ID.
export function prepareBaseballDraft({matchId,title,body,rules},readiness,now){
 const m=readiness?.rows?.find(g=>g.providerId===matchId&&g.state==='schedule-matched');
 if(!m||!iso(now)||!iso(m.startAt)||m.startAt<=now||readiness.publicationAllowed!==false)throw Error('BASEBALL_SCHEDULE_UNVERIFIED');
 if(!plain(title,100)||!plain(body,12000)||privateText.test(title)||privateText.test(body))throw Error('INVALID_PUBLIC_TEXT');
 return Object.freeze({schema:'arena-baseball-preparation-v1',sport:m.league,matchId,matchStartAt:m.startAt,title,body,directions:validateBaseballRules(rules),preparationOnly:true,published:false});
}
const verdict=v=>v===0?'push':v>0?'hit':'miss';
export function gradeBaseballRules(rules,home,away){
 const checked=validateBaseballRules(rules);if(!runs(home)||!runs(away)||home===away)throw Error('BASEBALL_FINAL_REVIEW');
 return checked.map(r=>{const chosen=r.side==='home'?home:away,other=r.side==='home'?away:home;
  if(r.market==='winner')return chosen>other?'hit':'miss';
  if(r.market==='spread')return verdict(chosen-other+r.line);
  const total=r.market==='total'?home+away:chosen;
  return verdict((total-r.line)*(r.direction==='over'?1:-1));
 });
}
// Same-source archive agreement allows ONLY a review candidate, never ledger mutation.
// Reject ambiguous identity, moved kickoff, incomplete innings, late timestamps and ties.
export function baseballOutcomeCandidate({draft,match,final,agreed,now,publishedAt}){
 if(!iso(now)||!iso(publishedAt)||!iso(match?.startAt)||iso(publishedAt)>=iso(match.startAt)||iso(publishedAt)>now||match.status!=='scheduled'||match.homeScore!==null||match.awayScore!==null||draft?.matchId!==match.id||draft.matchStartAt!==iso(match.startAt)||!sameIdentity(match,final)||!validFinal(final,now)||!Array.isArray(agreed)||agreed.filter(g=>sameIdentity(g,final)&&sameScore(g,final)&&sameInnings(g,final)&&validFinal(g,now)).length!==1||!Number.isInteger(final.inning)||final.inning<9)return {state:'review',outcomes:null,eligibleForPerformance:false};
 // Full-game rules require recorded full totals. Shortened game/uncertain lines are held.
 if(!Array.isArray(final.homeInnings)||!Array.isArray(final.awayInnings)||final.awayInnings.length!==final.inning||![final.inning-1,final.inning].includes(final.homeInnings.length)||!final.homeInnings.every(runs)||!final.awayInnings.every(runs)||final.homeInnings.reduce((a,b)=>a+b,0)!==final.homeScore||final.awayInnings.reduce((a,b)=>a+b,0)!==final.awayScore)return {state:'review',outcomes:null,eligibleForPerformance:false};
 try{return {state:'candidate',outcomes:gradeBaseballRules(draft.directions,final.homeScore,final.awayScore),finalScore:[final.homeScore,final.awayScore],source:'same-provider-archive-agreement',eligibleForPerformance:false};}catch{return {state:'review',outcomes:null,eligibleForPerformance:false};}
}
