// Read-only authoring schedule; reuse the existing validated NBA feeds, never provider writes.
import {fetchFeed} from '../public/nba-feed-core.mjs';
import {fetchRapidFeed} from '../public/nba-rapid-feed.mjs';
const MAX_AGE=60*60*1000;
const validTime=t=>typeof t==='string'&&Number.isFinite(Date.parse(t));
const same=(a,b)=>a.homeId===b.homeId&&a.awayId===b.awayId&&a.startAt===b.startAt;
export function mergePublicationSchedule(data,feeds,now){
 if(!data.nba||!Array.isArray(data.nba.events))return data;
 const time=Date.parse(now);
 const fresh=feeds.filter(f=>validTime(f?.observedAt)&&Date.parse(f.observedAt)<=time&&time-Date.parse(f.observedAt)<=MAX_AGE).sort((a,b)=>b.observedAt.localeCompare(a.observedAt));
 if(!fresh.length)return {...data,publicationScheduleState:'unavailable'};
 const latest=new Map(fresh[0].snapshots.flatMap(s=>s.events).map(e=>[e.id,e]));
 const other=fresh.slice(1).map(f=>new Map(f.snapshots.flatMap(s=>s.events).map(e=>[e.id,e])));
 const events=new Map(data.nba.events.map(e=>[e.id,e]));
 for(const e of latest.values()){
  if(e.demo!==false||e.source!=='bdl-nba'||e.status!=='scheduled'||e.startAt<=now||e.homeScore!==null||e.awayScore!==null||!validTime(e.updatedAt)||Date.parse(e.updatedAt)>time||time-Date.parse(e.updatedAt)>MAX_AGE)continue;
  const prior=events.get(e.id);
  if(prior)continue; // Existing reviewed archive, identities and results never overwritten.
  if(other.some(m=>{const r=m.get(e.id);return r&&(!same(r,e)||r.status!=='scheduled');}))continue;
  events.set(e.id,e);
 }
 return {...data,nba:{...data.nba,events:[...events.values()]},publicationScheduleState:'checked'};
}
export async function publicationSchedule({data,now,fetcher=fetch}){
 const options={fetcher,now:Date.parse(now)};
 const res=await Promise.allSettled([fetchFeed(options),fetchRapidFeed({...options,allowStale:true})]);
 return mergePublicationSchedule(data,res.filter(r=>r.status==='fulfilled').map(r=>r.value),now);
}
