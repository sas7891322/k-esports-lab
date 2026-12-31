import {validateHistory,mergeHistory} from './nba-archive.mjs';
import {stagePeriod} from './nba-feed-evidence.mjs';
export function checkedAutoHistory(raw){
 if(!Array.isArray(raw)||raw.length>14)throw Error('INVALID_AUTO_HISTORY');
 const history=validateHistory(raw);
 for(const s of history){
  if(s.events.length>100||raw.find(x=>x.date===s.date).events.length!==s.events.length)throw Error('DUPLICATE_OR_OVERSIZE');
  for(const e of s.events){
   if(!/^bdl-nba:[1-9]\d{0,14}$/.test(e.id)||e.updatedAt>s.syncedAt||[e.homeScore,e.awayScore].some(x=>x!==null&&x>500)||e.status==='final'&&(e.homeScore===e.awayScore||e.updatedAt<e.startAt)||e.status==='live'&&(e.updatedAt<e.startAt||e.homeScore===null||e.awayScore===null))throw Error('INVALID_AUTO_EVENT');
  }
 }
 return history;
}
const sameIdentity=(a,b)=>a.homeId===b.homeId&&a.awayId===b.awayId&&a.startAt===b.startAt;
const sameResult=(a,b)=>a.status===b.status&&a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
export function updateAutoHistory(previous,incoming,reviewed){
 let history=checkedAutoHistory(previous);
 const trusted=validateHistory(reviewed);
 const candidates=checkedAutoHistory(incoming);
 for(const s of candidates){
  const official=trusted.find(x=>x.date===s.date);
  for(const e of s.events){const existing=trusted.flatMap(x=>x.events).find(x=>x.id===e.id);if(existing&&!sameIdentity(existing,e))throw Error('REVIEWED_ARCHIVE_CONFLICT')}
  for(const e of official?.events??[]){
   const n=s.events.find(x=>x.id===e.id);
   if(!n||!sameIdentity(e,n)||e.status==='final'&&!sameResult(e,n))throw Error('REVIEWED_ARCHIVE_CONFLICT');
  }
  const old=history.find(x=>x.date===s.date);
  for(const e of old?.events??[]){
   const n=s.events.find(x=>x.id===e.id);
   if(!n||!sameIdentity(e,n)||e.status==='live'&&(!['live','final'].includes(n.status)||n.homeScore<e.homeScore||n.awayScore<e.awayScore))throw Error('AUTO_REGRESSION');
   if(e.status==='live'&&n.status==='live'&&stagePeriod(e.stage)!==null&&stagePeriod(n.stage)!==null&&stagePeriod(n.stage)<stagePeriod(e.stage))throw Error('AUTO_PERIOD_REGRESSION');
  }
  history=mergeHistory(history,s);
 }
 return checkedAutoHistory(history.slice(0,14));
}
// Public scoreboard only: isolate a conflicting row instead of freezing unrelated games.
const sameTeams=(a,b)=>a.homeId===b.homeId&&a.awayId===b.awayId;
const canMove=e=>!['live','final'].includes(e.status);
const regression=(old,g)=>!sameTeams(old,g)||old.startAt!==g.startAt&&!canMove(old)||
 old.status==='final'&&!sameResult(old,g)||
 old.status==='live'&&(['scheduled','unknown'].includes(g.status)||['live','final'].includes(g.status)&&(g.homeScore<old.homeScore||g.awayScore<old.awayScore))||
 old.status==='live'&&g.status==='live'&&stagePeriod(old.stage)!==null&&stagePeriod(g.stage)!==null&&stagePeriod(g.stage)<stagePeriod(old.stage);
export function reconcileAutoHistory(previous,incoming,reviewed){
 const old=checkedAutoHistory(previous),next=checkedAutoHistory(incoming),trusted=validateHistory(reviewed);
 if(next.length&&old.length&&next.map(s=>s.syncedAt).sort().at(-1)<old.map(s=>s.syncedAt).sort().at(-1))throw Error('STALE_SNAPSHOT');
 const events=new Map(old.flatMap(s=>s.events).map(e=>[e.id,e])),dates=new Map(old.map(s=>[s.date,s.syncedAt]));
 const official=new Map(trusted.flatMap(s=>s.events).map(e=>[e.id,e]));
 const conflicts=[],missing=[];
 for(const s of next){
  if(dates.get(s.date)>s.syncedAt)continue;
  dates.set(s.date,s.syncedAt);
  for(const e of s.events){
   const prior=events.get(e.id),known=official.get(e.id);
   if(prior&&e.updatedAt<prior.updatedAt)continue;
   if(known&&(!sameTeams(known,e)||known.status==='final'&&(!sameIdentity(known,e)||!sameResult(known,e)))||
      prior&&(regression(prior,e)||prior.updatedAt===e.updatedAt&&JSON.stringify(prior)!==JSON.stringify(e))){
    conflicts.push(e.id);continue;
   }
   events.set(e.id,e);
  }
 }
 const incomingDates=new Set(next.map(s=>s.date)),incomingIds=new Set(next.flatMap(s=>s.events).map(e=>e.id));
 for(const e of old.flatMap(s=>s.events))if(incomingDates.has(e.date)&&!incomingIds.has(e.id))missing.push(e.id);
 const history=checkedAutoHistory([...dates].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,14).map(([date,syncedAt])=>({schemaVersion:1,source:'bdl-nba',date,syncedAt,events:[...events.values()].filter(e=>e.date===date)})));
 return {history,conflicts,missing};
}
export function displayHistory(reviewed,raw){
 const trusted=validateHistory(reviewed);
 try{
  const auto=checkedAutoHistory(raw),map=new Map(trusted.flatMap(s=>s.events).map(e=>[e.id,e]));
  const dates=new Map(trusted.map(s=>[s.date,s.syncedAt])),autoDates=new Set(auto.map(s=>s.date));
  for(const s of auto){
   if(!dates.has(s.date)||dates.get(s.date)<s.syncedAt)dates.set(s.date,s.syncedAt);
   for(const e of s.events){
    const known=map.get(e.id);
    if(known&&(!sameTeams(known,e)||known.status==='final'||known.updatedAt>e.updatedAt))continue;
    map.set(e.id,Object.freeze({...e,autoDisplay:true,settlementAllowed:false}));
   }
  }
  return [...dates].map(([date,syncedAt])=>{const events=[...map.values()].filter(e=>e.date===date).sort((a,b)=>a.startAt.localeCompare(b.startAt)||a.id.localeCompare(b.id));return {schemaVersion:1,source:'bdl-nba',date,syncedAt,events,autoDisplay:events.some(e=>e.autoDisplay)||!events.length&&autoDates.has(date)}}).sort((a,b)=>b.date.localeCompare(a.date));
 }catch{return trusted}
}
