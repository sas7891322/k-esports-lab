import {boundedJson,checkFeed,createFeed,mergeFeed,fetchFeed,FEED_POLL_MS} from './nba-feed-core.mjs';
import {NBA_RAPID_FEED_URL} from './nba-live-config.mjs';

export const RAPID_POLL_MS=30000,RAPID_STALE_MS=90000,IDLE_STALE_MS=420000;
// Same activity window as the existing Worker scheduler; no extra provider call.
export function boardActive(feed,now=Date.now()){
 return feed.snapshots.some(s=>s.events.some(g=>{const delta=now-Date.parse(g.startAt);return g.status==='live'&&delta>=-600000&&delta<12*3600000||['scheduled','delayed','unknown','suspended'].includes(g.status)&&delta>=-600000&&delta<6*3600000}));
}
export function boardFreshness(feed,now=Date.now()){
 const active=boardActive(feed,now),age=Math.max(0,now-Date.parse(feed.observedAt));
 return {active,age,stale:age>=(active?RAPID_STALE_MS:IDLE_STALE_MS)};
}
// Whole-feed freshness does not imply that every live fixture has advanced.
export function stalledLiveRows(feed,now=Date.now()){
 return feed.snapshots.flatMap(s=>s.events).filter(g=>g.status==='live'&&
  now-Date.parse(g.startAt)>=0&&now-Date.parse(g.startAt)<12*3600000&&
  now-Date.parse(g.updatedAt)>=RAPID_STALE_MS);
}
export const validRapidUrl=url=>typeof url==='string'&&/^https:\/\/arena-pulse-nba-live\.[a-z0-9][a-z0-9-]*\.workers\.dev\/nba-scores\.json$/.test(url);
export const RAPID_ENABLED=validRapidUrl(NBA_RAPID_FEED_URL);
export const BOARD_POLL_MS=RAPID_ENABLED?RAPID_POLL_MS:FEED_POLL_MS;
export async function fetchRapidFeed({url=NBA_RAPID_FEED_URL,now=Date.now(),fetcher=globalThis.fetch,allowStale=false}={}){
 if(!validRapidUrl(url))throw Error('RAPID_DISABLED');
 const response=await fetcher(url,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
 const feed=checkFeed(await boundedJson(response),{now});
 if(!allowStale&&now-Date.parse(feed.observedAt)>=RAPID_STALE_MS)throw Error('RAPID_STALE');
 return feed;
}
// A failed or stale rapid read falls back at the original five-minute cadence.
// The caller never replaces a newer accepted feed with an older fallback.
// Fixed, non-sensitive error categories only; never display arbitrary exceptions.
const FAILURE_LABELS=Object.freeze({RAPID_DISABLED:'未啟用',RAPID_STALE:'來源快照逾時',INVALID_FEED:'來源格式或時間待核對',INVALID_FEED_SNAPSHOT:'來源快照待核對',INVALID_FEED_EVENT:'來源賽事待核對',NONCANONICAL_FEED_EVENT:'來源賽事待核對',INVALID_FEED_STAGE:'來源節次待核對',INVALID_FEED_TIME:'來源時間待核對',FEED_HTTP_ERROR:'來源暫無可用快照',FEED_TOO_LARGE:'來源資料超出限制',FEED_BODY_UNAVAILABLE:'來源內容暫不可讀',FEED_INVALID_JSON:'來源格式異常'});
const rapidFailureLabel=e=>FAILURE_LABELS[e?.message]??(e?.name==='TimeoutError'||e?.name==='AbortError'?'連線逾時':e?.name==='TypeError'?'來源連線失敗':'來源讀取待核對');
export async function readBoardFeed({rapid=RAPID_ENABLED,lastFallback=-Infinity,now=Date.now(),rapidRead=fetchRapidFeed,fallbackRead=fetchFeed,onFallback=()=>{}}={}){
 let rapidFailure=null;
 if(rapid){try{
  const packet=await rapidRead({now,allowStale:true});
  // Idle sampling is five minutes, with a bounded two-minute allowance.
  // Individual live rows still expire at 90s even if another row is fresh.
  const state=boardFreshness(packet,now);
  if(!state.stale){
   const mode=state.active?'rapid':'rapid-idle';
   if(stalledLiveRows(packet,now).length&&now-lastFallback>=FEED_POLL_MS){
    // Read the existing static public backup, never make a provider request.
    onFallback(now);let fallbackPacket=null;
    try{fallbackPacket=await fallbackRead({now})}catch{}
    return {packet,mode,fallbackPacket,partialFallback:true,checkedAt:now};
   }
   return {packet,mode};
  }
  let fallbackPacket=null;
  if(now-lastFallback>=FEED_POLL_MS){onFallback(now);try{fallbackPacket=await fallbackRead({now})}catch{}}
  return {packet,mode:'rapid-stale',rapidFailure:FAILURE_LABELS.RAPID_STALE,fallbackPacket};
 }catch(e){rapidFailure=rapidFailureLabel(e)}}
 if(now-lastFallback<FEED_POLL_MS)return {packet:null,mode:'retained',rapidFailure};
 onFallback(now);
 try{return {packet:await fallbackRead({now}),mode:rapid?'fallback':'archive',rapidFailure}}catch{return {packet:null,mode:'unavailable',rapidFailure}}
}

// A globally older backup can still hold a newer observation of ONE game.
 // Keep timestamps and exact identities, and run the original non-regression
 // rules on the proposed rows. Never replace a fresh fixture or reviewed final.
export function recoverStalledRows(primary,backup,now=Date.now()){
 const p=checkFeed(primary,{now}),b=checkFeed(backup,{now});
 const stalled=new Set(stalledLiveRows(p,now).map(g=>g.id));
 const other=new Map(b.snapshots.flatMap(s=>s.events).map(g=>[g.id,g]));
 const proposed=createFeed(p.snapshots.map(s=>{
  const events=s.events.map(g=>{
   const n=other.get(g.id);
   return stalled.has(g.id)&&n&&n.updatedAt>g.updatedAt&&n.homeId===g.homeId&&n.awayId===g.awayId&&n.startAt===g.startAt&&
    ['live','final'].includes(n.status)?n:g;
  });
  return {...s,events,syncedAt:[s.syncedAt,...events.map(g=>g.updatedAt)].sort().at(-1)};
 }));
 const merged=createFeed(mergeFeed(p.snapshots,proposed,[],{now}));
 const before=new Map(p.snapshots.flatMap(s=>s.events).map(g=>[g.id,g]));
 const count=merged.snapshots.flatMap(s=>s.events).filter(g=>stalled.has(g.id)&&g.updatedAt>before.get(g.id).updatedAt).length;
 return {packet:merged,count};
}

// The raw rapid packet can be stale relative to locally accepted finals.
// Try an eligible backup independently, and report only an accepted timestamp.
export function applyNbaBoardRead(read,accept){
 let changed=false,accepted=null,primaryRejected=false,backupRejected=false,recoveredRows=0;
 if(read.packet){try{changed=!!accept(read.packet);accepted=read.packet}catch{primaryRejected=true}}
 if(read.partialFallback&&accepted&&read.fallbackPacket){
  try{
   const recovery=recoverStalledRows(accepted,read.fallbackPacket,read.checkedAt);
   if(recovery.count&&accept(recovery.packet)){changed=true;accepted=recovery.packet;recoveredRows=recovery.count}
  }catch{backupRejected=true}
 }else if(read.fallbackPacket&&(!accepted||read.fallbackPacket.observedAt>accepted.observedAt)){
  try{changed=!!accept(read.fallbackPacket)||changed;accepted=read.fallbackPacket}catch{backupRejected=true}
 }
 return {changed,accepted,usedBackup:!!accepted&&accepted===read.fallbackPacket,primaryRejected,backupRejected,recoveredRows};
}
