// One shared display-only NBA feed. Public requests never initiate provider calls.
import {collectAuto} from '../../core/nba-auto-client.mjs';
import {createFeed,checkFeed,boundedJson,MAX_FEED_BYTES} from '../../public/nba-feed-core.mjs';
import {reconcileAutoHistory} from '../../public/nba-auto-core.mjs';
import {taipeiDate} from '../../public/contract.mjs';
import {NBA_ARCHIVE_SCOPE} from '../../public/nba-season-core.mjs';
import {durableSeasonStore,readStoredSeason,archivePath} from './season-archive.mjs';
import {syncSeasonArchive,persistDailySeasonRows} from '../../core/nba-season-store.mjs';

export const SITE_ORIGIN='https://arena-pulse-omega.vercel.app';
export const ANALYST_PREVIEW_ORIGIN='https://arena-pulse-git-analyst-center-development-zk98.vercel.app';
// Exact, owned preview origin only. No wildcard or dynamic Vercel aliases.
const SITE_ORIGINS=new Set([SITE_ORIGIN,ANALYST_PREVIEW_ORIGIN]);
export const LIVE_PATH='/nba-scores.json', CLOCK_PATH='/nba-clock-status.json';
export const ARCHIVE_STATUS_PATH='/nba-archive-status.json';
const publicPath=path=>path===LIVE_PATH||path===CLOCK_PATH||path===ARCHIVE_STATUS_PATH||archivePath(path)!==null;
// Spend the existing archive allowance during idle windows rather than
// wasting unused slots during live play. The hard daily and shared caps stay.
export const ARCHIVE_INTERVAL_MS=10*60000,ARCHIVE_BACKOFF_MS=40*60000,MAX_ARCHIVE_PAGES_PER_DAY=36;
export const archiveDelay=receipt=>['checkpoint','scan-complete'].includes(receipt?.state)&&receipt.requests===1?ARCHIVE_INTERVAL_MS:ARCHIVE_BACKOFF_MS;
const archival=env=>enabled(env)&&env.NBA_ARCHIVE_ENABLED==='yes';
export function archiveGate(state,now){
 return (state.archiveNextAt??0)<=now&&(state.archiveDay===utcDay(now)?state.archiveCalls??0:0)<MAX_ARCHIVE_PAGES_PER_DAY;
}
const archiveSummary=s=>({schema:'arena-pulse-nba-archive-status-v1',enabled:true,scope:NBA_ARCHIVE_SCOPE,day:s?.archiveDay??null,attempts:s?.archiveCalls??0,lastAttemptAt:s?.archiveAttemptAt??null,lastResult:s?.archiveResult??null,lastFinalSavedAt:s?.archiveFinalSavedAt??null,finalSaveError:s?.archiveFinalError??null,nextEligibleAt:s?.archiveNextAt?new Date(s.archiveNextAt).toISOString():null});
export const SAMPLE_MS=31000, IDLE_MS=300000, MAX_DAILY_CALLS=2800;
const KEY='state-v1', MAX_PROVIDER_BYTES=2*1024*1024;
const enabled=env=>env.NBA_FREE_PLAN_CONFIRMED==='yes'&&typeof env.BALLDONTLIE_API_KEY==='string'&&!!env.BALLDONTLIE_API_KEY.trim();
const safeHeaders={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:safeHeaders});
const unavailable=()=>json({error:'NBA_FEED_UNAVAILABLE'},503);
const utcDay=now=>new Date(now).toISOString().slice(0,10);
const nextUtcDay=now=>Date.parse(utcDay(now)+'T00:00:00Z')+86400000;
const freshState=()=>({day:'',calls:0,nextAt:0,feed:null});
export function samplingInterval(feed,now){
 const rows=feed.snapshots.flatMap(s=>s.events);
 // Poll rapidly from 10 minutes before tip through live play; continue checking
 // delayed/unknown or missed tips for six hours, not indefinitely.
 return rows.some(g=>{
  const delta=now-Date.parse(g.startAt);
  return (g.status==='live'&&delta<12*3600000&&delta>=-600000)||
    (['scheduled','delayed','unknown','suspended'].includes(g.status)&&delta>=-600000&&delta<6*3600000);
 })?SAMPLE_MS:IDLE_MS;
}
export function nextRequest(state,now){
 if(!Number.isSafeInteger(now)||now<0)throw Error('INVALID_CLOCK');
 const day=utcDay(now),calls=state.day===day?state.calls:0;
 const available=Math.max(state.nextAt||0,calls>=MAX_DAILY_CALLS?nextUtcDay(now):0);
 return {allowed:now>=available,at:available,day,calls};
}
export function reconcileRapid(previous,packet,now){
 if(packet.schema!=='nba-auto-provider-v1'||packet.requests!==1||packet.snapshots.length!==3)throw Error('INVALID_PROVIDER_PACKET');
 const recent=packet.snapshots.map(s=>s.date),today=taipeiDate(new Date(now));
 if(!recent.includes(today))throw Error('INVALID_PROVIDER_DATE');
 const oldest=recent.slice().sort()[0];
 const prior=previous?checkFeed(previous,{now}).snapshots.filter(s=>s.date>=oldest):[];
 const incoming=packet.undatedRows>0?packet.snapshots.filter(s=>s.events.length):packet.snapshots;
 // Retain missing/conflicting rows and original observation times; frontend also
 // checks its independent trusted finals. Never publish raw provider payloads.
 const {history}=reconcileAutoHistory(prior,incoming,[]);
 const feed=checkFeed(createFeed(history),{now});
 if(new TextEncoder().encode(JSON.stringify(feed)).byteLength>MAX_FEED_BYTES)throw Error('FEED_TOO_LARGE');
 return feed;
}
async function boundedProviderFetch(url,options){
 if(url.origin!=='https://api.balldontlie.io'||url.pathname!=='/v1/games')throw Error('UPSTREAM_DENIED');
 const response=await fetch(url,options);
 if(!response.ok)return response;
 const data=await boundedJson(response,MAX_PROVIDER_BYTES);
 return {ok:true,json:async()=>data};
}
export class NbaScoreboard {
 constructor(state,env){
  this.storage=state.storage;this.env=env;this.running=false;
 }
 async fetch(request){
  const url=new URL(request.url);
  if(url.pathname==='/kick'&&request.method==='POST'){
   if(enabled(this.env)&&!this.running&&await this.storage.getAlarm()===null){
    const s=await this.storage.get(KEY)??freshState();
    await this.storage.setAlarm(Math.max(Date.now(),s.nextAt));
   }
   return new Response(null,{status:204});
  }
  if(!publicPath(url.pathname)||request.method!=='GET')return json({error:'NOT_FOUND'},404);
  if(!enabled(this.env))return unavailable();
  const s=await this.storage.get(KEY);
  if(url.pathname===ARCHIVE_STATUS_PATH)return archival(this.env)?json(archiveSummary(s)):unavailable();
  const path=archivePath(url.pathname);
  if(path){if(!archival(this.env))return unavailable();const data=await readStoredSeason(this.storage,path);return data?json(data):json({error:'ARCHIVE_NOT_AVAILABLE'},404)}
  const body=url.pathname===CLOCK_PATH?s?.clockHealth:s?.feed;
  return body?json(body):unavailable();
 }
 async alarm(){
  if(this.running)return;
  this.running=true;
  try{
   if(!enabled(this.env))return;
   const now=Date.now(),s=await this.storage.get(KEY)??freshState(),gate=nextRequest(s,now);
   if(!gate.allowed){await this.storage.setAlarm(gate.at);return}
   // Persist the budget before any external call, including in case of a retry
   // or crash. The 31s minimum leaves a margin under the shared 5/min limit.
   const scopeGate={...s,archiveNextAt:s.archiveScopeAttempt===NBA_ARCHIVE_SCOPE?s.archiveNextAt:0};
   const archiveRun=archival(this.env)&&s.archivePending===true&&archiveGate(scopeGate,now)&&s.feed&&samplingInterval(s.feed,now)===IDLE_MS&&now+60000<(s.scoreNextAt??0)&&Number.isSafeInteger(s.lastRequestAt)&&now-s.lastRequestAt>=SAMPLE_MS;
   const next={...s,day:gate.day,calls:gate.calls+1,nextAt:now+SAMPLE_MS,lastRequestAt:now,archivePending:false};
   if(archiveRun){next.archiveDay=gate.day;next.archiveCalls=(s.archiveDay===gate.day?s.archiveCalls??0:0)+1;next.archiveNextAt=now+ARCHIVE_BACKOFF_MS;next.archiveScopeAttempt=NBA_ARCHIVE_SCOPE;next.archiveAttemptAt=new Date(now).toISOString()}

   await this.storage.put(KEY,next);
   await this.storage.setAlarm(next.nextAt);
   let delay=IDLE_MS;
   if(archiveRun){
    // One page in an idle-only alarm, sharing the exact same 31s gate and hard
    // 2800/day cap as scores. Never postpone a scheduled live sample for a page.
    try{
     const r=await syncSeasonArchive({key:this.env.BALLDONTLIE_API_KEY,confirmedFree:true,store:durableSeasonStore(this.storage),fetcher:boundedProviderFetch,pages:1,previousRequestAt:s.lastRequestAt,resetWindow:s.archiveScope!==NBA_ARCHIVE_SCOPE});
     next.archiveScope=NBA_ARCHIVE_SCOPE;
     const {commit,...receipt}=r;next.archiveResult={...receipt,observedAt:new Date(Date.now()).toISOString()};
    }catch(e){next.archiveResult={state:'stopped',reason:['RATE_LIMIT','AUTH_OR_PLAN_DENIED','NETWORK_ERROR'].includes(e?.message)?e.message:'ARCHIVE_VALIDATION_OR_STORAGE',observedAt:new Date(Date.now()).toISOString()}}
    // Slow unsuccessful/no-work batches down; only a saved provider page
    // earns the shorter idle interval. Existing stored nextAt is never reset.
    next.archiveNextAt=now+archiveDelay(next.archiveResult);
    // After the recent window is complete, do not poll the archive repeatedly.
    // Its daily re-scan is due one day after the fixed scan start.
    if(next.archiveResult.complete===true&&typeof next.archiveResult.nextScanAt==='string')next.archiveNextAt=Math.max(next.archiveNextAt,Date.parse(next.archiveResult.nextScanAt)||0);
    // Auth/limit remain stop signals for the shared key. No immediate retries.
    const backoff=next.archiveResult.reason==='AUTH_OR_PLAN_DENIED'?30*60000:next.archiveResult.reason==='RATE_LIMIT'?5*60000:0;
    next.nextAt=Math.max(s.scoreNextAt,now+SAMPLE_MS,Date.now()+1000,now+backoff);
    if(next.calls>=MAX_DAILY_CALLS)next.nextAt=Math.max(next.nextAt,nextUtcDay(now));
    await this.storage.put(KEY,next);await this.storage.setAlarm(next.nextAt);return;
   }
   try{
    const packet=await collectAuto({key:this.env.BALLDONTLIE_API_KEY,confirmedFree:true,includeSeasonRows:true,fetcher:boundedProviderFetch});
    next.feed=reconcileRapid(s.feed,packet,Date.now());
    // Only fixed aggregate counts from the SAME provider call; never raw fields.
    next.clockHealth=packet.clockHealth;
    delay=samplingInterval(next.feed,Date.now());
    // Final rows are saved from the SAME provider response; no extra API call.
    // Only write on a change to the actual final identities/scores.
    if(archival(this.env)){
     const accepted=new Map(next.feed.snapshots.flatMap(s=>s.events).filter(g=>g.status==='final').map(g=>[g.id,g]));
     const finals=packet.seasonRows.filter(g=>{
      if(g.status!=='final')return false;
      if(!g.startAt)return true;
      const e=accepted.get('bdl-nba:'+g.id);
      return e&&e.homeScore===g.homeScore&&e.awayScore===g.awayScore&&e.startAt===g.startAt;
     });
     const signature=JSON.stringify(finals.map(g=>[g.season,g.id,g.home.id,g.away.id,g.startAt,g.homeScore,g.awayScore]).sort((a,b)=>a[1]-b[1]));
     if(finals.length&&signature!==s.archiveFinalSignature){
      try{
       await persistDailySeasonRows({store:durableSeasonStore(this.storage),rows:finals,observedAt:packet.observedAt,now:Date.now()});
       next.archiveFinalSignature=signature;next.archiveFinalSavedAt=packet.observedAt;delete next.archiveFinalError;
      }catch{next.archiveFinalError='ARCHIVE_FINAL_WRITE_PENDING'}
     }
     if(delay===IDLE_MS&&archiveGate({...next,archiveNextAt:next.archiveScopeAttempt===NBA_ARCHIVE_SCOPE?next.archiveNextAt:0},now)){
      next.archivePending=true;next.scoreNextAt=now+IDLE_MS;delay=SAMPLE_MS;
     }
    }
   }catch(e){
    // No immediate retry, logs, raw payloads, or secret-bearing error messages.
    delay=e?.message==='RATE_LIMIT'?5*60000:e?.message==='AUTH_OR_PLAN_DENIED'?30*60000:60000;
   }
   next.nextAt=Math.max(now+delay,Date.now()+1000);
   if(next.calls>=MAX_DAILY_CALLS)next.nextAt=Math.max(next.nextAt,nextUtcDay(now));
   await this.storage.put(KEY,next);
   await this.storage.setAlarm(next.nextAt);
  }finally{this.running=false}
 }
}
const stub=env=>env.NBA_SCOREBOARD.get(env.NBA_SCOREBOARD.idFromName('arena-pulse-nba-v1'));
export default {
 async fetch(request,env){
  const u=new URL(request.url),origin=request.headers.get('Origin');
  if(request.method!=='GET'||!publicPath(u.pathname)||u.search)return json({error:'NOT_FOUND'},404);
  if(origin&&!SITE_ORIGINS.has(origin))return json({error:'ORIGIN_DENIED'},403);
  const allowedOrigin=origin??SITE_ORIGIN;
  try{
   const r=await stub(env).fetch('https://internal.invalid'+u.pathname);
   const headers=new Headers(safeHeaders);
   headers.set('Access-Control-Allow-Origin',allowedOrigin);headers.set('Vary','Origin');
   return new Response(r.body,{status:r.status,headers});
  }catch{return new Response(JSON.stringify({error:'NBA_FEED_UNAVAILABLE'}),{status:503,headers:{...safeHeaders,'Access-Control-Allow-Origin':allowedOrigin,'Vary':'Origin'}})}
 },
 async scheduled(_controller,env){
  if(enabled(env))await stub(env).fetch('https://internal.invalid/kick',{method:'POST'});
 }
};
