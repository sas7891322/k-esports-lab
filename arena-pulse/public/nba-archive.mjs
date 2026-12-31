import {validateSnapshot} from './snapshot.mjs';
import {nbaTeamName,nbaTeams} from './nba-teams.mjs';
const teams=new Map(nbaTeams.map(t=>[t.zhTW,'nba-team-'+t.abbreviation]));
export function canonicalSnapshot(raw){
 const s=validateSnapshot(raw);
 if(!s)throw Error('INVALID_SNAPSHOT');
 return validateSnapshot({...s,events:s.events.map(e=>{
  const home=nbaTeamName(e.home),away=nbaTeamName(e.away),homeId=teams.get(home),awayId=teams.get(away);
  if(!homeId||!awayId||homeId===awayId)throw Error('UNKNOWN_TEAM');
  return {...e,home,away,homeId,awayId};
 })});
}
export function validateHistory(raw){
 if(!Array.isArray(raw))throw Error('INVALID_HISTORY');
 const dateSet=new Set(),ids=new Set(),result=[];
 for(const entry of raw){
  const s=canonicalSnapshot(entry);
  if(dateSet.has(s.date))throw Error('DUPLICATE_DATE');
  dateSet.add(s.date);
  for(const event of s.events){if(ids.has(event.id))throw Error('CROSS_DATE_EVENT');ids.add(event.id);}
  result.push(s);
 }
 return Object.freeze(result.sort((a,b)=>b.date.localeCompare(a.date)));
}
const result=(e)=>JSON.stringify([e.status,e.homeScore,e.awayScore]);
export function mergeHistory(current,candidate,{allowFinalCorrection=false}={}){
 const old=validateHistory(current),next=canonicalSnapshot(candidate),existing=old.find(s=>s.date===next.date);
 if(existing){
  const before=Date.parse(existing.syncedAt),after=Date.parse(next.syncedAt);
  if(after<before)throw Error('STALE_SNAPSHOT');
  if(after===before){
   if(JSON.stringify(existing)===JSON.stringify(next))return old;
   throw Error('SAME_TIME_CONFLICT');
  }
  const incoming=new Map(next.events.map(e=>[e.id,e]));
  for(const e of existing.events){
   const n=incoming.get(e.id);
   if(!n)throw Error('MISSING_PREVIOUS_EVENT');
   if(e.homeId!==n.homeId||e.awayId!==n.awayId)throw Error('TEAM_IDENTITY_CHANGED');
   if(e.updatedAt>n.updatedAt)throw Error('STALE_EVENT');
   if(e.status==='live'&&['scheduled','unknown'].includes(n.status))throw Error('LIVE_STATUS_REGRESSION');
   if(e.status==='final'&&n.status!=='final')throw Error('FINAL_STATUS_REGRESSION');
   if(e.status==='final'&&result(e)!==result(n)&&!allowFinalCorrection)throw Error('FINAL_CORRECTION_REQUIRES_REVIEW');
  }
 }
 return validateHistory([...old.filter(s=>s.date!==next.date),next]);
}
