// Single isolated MLB scorer. Browser reads never initiate provider requests.
import {MLB_FEED_SCHEMA,MLB_POLL_MS,MLB_IDLE_MS,MLB_WINDOW_MS,MLB_BACKOFF_MS,MLB_DAILY_LIMIT,mlbRange,makeMlbURL,makeMlbSeasonURL,normalizeMlbSeasonPage,normalizeMlbPage,mergeMlbRows,hasActiveMlb,assertMlbFeed,assertMlbDayPacket,validDate,validMonth,mlbMonthRange,mlbFutureMonths,assertMlbMonthPacket,MLB_MONTH_REFRESH_MS,MLB_MONTH_PARTIAL_MS} from '../../public/baseball-live-core.mjs';
import {boundedJson} from '../../public/nba-feed-core.mjs';
const SITE='https://arena-pulse-omega.vercel.app',PATH='/mlb-scores.json',KEY='mlb-v1',MAX_BYTES=2*1024*1024,MAX_PAGES=12,MAX_SEASON_PAGES=40;
const iso=ms=>new Date(ms).toISOString(),utcDay=ms=>iso(ms).slice(0,10),active=env=>env.MLB_FREE_PLAN_CONFIRMED==='yes'&&typeof env.BALLDONTLIE_API_KEY==='string'&&!!env.BALLDONTLIE_API_KEY.trim();
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers});
const fresh=()=>({day:'',calls:0,nextAt:0,liveAt:0,windowAt:0,liveScan:null,windowScan:null,games:[],window:null,live:null,state:'starting',observedAt:null,lastAttemptAt:null,lastKind:null,lastError:null});
const monthPath=p=>{const m=/^\/month\/(20[0-9]{2}-(?:0[1-9]|1[0-2]))\.json$/.exec(p)?.[1];return validMonth(m)?m:null};
const dayPath=p=>{const d=/^\/day\/(\d{4}-\d\d-\d\d)\.json$/.exec(p)?.[1];return validDate(d)?d:null};
export function nextMlbRequest(s,now){
 const day=utcDay(now),calls=s.day===day?s.calls:0;
 if(now<(s.nextAt??0)||calls>=MLB_DAILY_LIMIT)return null;
 const range=mlbRange(now,'window'),oldWindow=s.window?.from!==range.from||s.window?.to!==range.to;
 const w=s.windowScan||now>=s.windowAt||oldWindow;
 const active=hasActiveMlb(s.games,now);
 const l=s.liveScan||now>=s.liveAt||(active&&now-Date.parse(s.live?.observedAt??'1970-01-01T00:00:00Z')>=MLB_POLL_MS);
 if(w&&l)return {kind:s.lastKind==='window'?'live':'window',day,calls};
 if(w)return {kind:'window',day,calls};
 if(l)return {kind:'live',day,calls};
 // No season download can displace a due live or rolling request.
 const months=mlbFutureMonths(now);
 const scanMonth=s.monthScan?.month;
 if(scanMonth&&months.includes(scanMonth))return {kind:'month',month:scanMonth,day,calls};
 const due=months.filter(m=>now>=(s.monthDue?.[m]??0)).sort((a,b)=>(s.monthDue?.[a]??0)-(s.monthDue?.[b]??0)||Number(!a.endsWith('-03'))-Number(!b.endsWith('-03'))||a.localeCompare(b));
 if(due.length)return {kind:'month',month:due[0],day,calls};
 // Low-priority offseason season-index scan: the documented seasons[] filter
 // may expose published fixtures before dates[] does, but never displace live queries.
 const month=Number(utcDay(now).slice(5,7)),year=Number(months[0]?.slice(0,4));
 if((month>=11||month<=3)&&Number.isSafeInteger(year)){
  if(s.seasonScan?.year===year||now>=(s.seasonDue?.[year]??0))
   return {kind:'season',year,day,calls};
 }
 return null
}
const scan=(s,kind,now,month,year)=>{const k=kind+'Scan';
 if(kind==='season'){const q=s.seasonScan;return q?.year===year?q:{year,cursor:null,pages:0,rejected:0,received:0,startedAt:iso(now)}}
 const range=kind==='month'?mlbMonthRange(month):mlbRange(now,kind),old=s[k];return old&&old.from===range.from&&old.to===range.to?old:{...range,...(month?{month}:{}),cursor:null,pages:0,rejected:0,startedAt:iso(now)}};
function feed(s){return assertMlbFeed({schema:MLB_FEED_SCHEMA,state:s.state,observedAt:s.observedAt,lastAttemptAt:s.lastAttemptAt,window:s.window,live:s.live,games:s.games,...(s.seasonObservation?{seasonIndex:s.seasonObservation}:{})})}
export class MlbBoard {
 constructor(state,env){this.storage=state.storage;this.env=env;this.running=false}
 async fetch(req){
  const u=new URL(req.url);
  if(req.method==='POST'&&u.pathname==='/tick'){if(active(this.env)){await this.arm();await this.tick()}return new Response(null,{status:204})}
  if(req.method!=='GET'||u.search)return json({error:'NOT_FOUND'},404);
  if(!active(this.env))return json({error:'MLB_FEED_DISABLED'},503);
  const month=monthPath(u.pathname);if(month){const p=await this.storage.get('month:'+month);return p?json(assertMlbMonthPacket(p,month)):json({error:'MLB_MONTH_NOT_FETCHED'},404)}
  const day=dayPath(u.pathname);
  if(day){const p=await this.storage.get('final:'+day);return p?json(assertMlbDayPacket(p,day)):json({error:'NO_SAVED_FINALS'},404)}
  if(u.pathname!==PATH)return json({error:'NOT_FOUND'},404);
  const s=await this.storage.get(KEY);return s?.observedAt?json(feed(s)):json({error:s?.state==='upstream_backoff'?'MLB_SOURCE_BACKOFF':'MLB_STARTING',lastAttemptAt:s?.lastAttemptAt??null,nextEligibleAt:s?.nextAt?iso(s.nextAt):null,lastError:s?.lastError??null},503)
 }
 // Cron is primary; this watchdog runs only when cron has not renewed it.
 // Bootstrap and scheduled internal ticks are the only ways to arm it.
 async arm(){if(typeof this.storage.setAlarm==='function')await this.storage.setAlarm(Date.now()+3*60000)}
 async alarm(){if(active(this.env)){await this.arm();await this.tick()}}
 // Every accepted source page can contain finals, including a calendar month
 // or season-index backfill. Keep the first final identity across all paths;
 // revisions are evidence, never an overwrite. Reads never trigger this writer.
 async persistFinals(rows,observedAt){
  const byDay=new Map(),saved=new Map();let conflicts=0;
  for(const g of rows){
   if(g.status!=='final')continue;
   const key='final-id:'+g.id,old=await this.storage.get(key),merged=mergeMlbRows(old?[old]:[],[g]);
   conflicts+=merged.conflicts;
   const final=merged.rows.find(v=>v.id===g.id);
   if(!final||final.status!=='final')continue;
   saved.set(g.id,final);
   if(!old||JSON.stringify(old)!==JSON.stringify(final))await this.storage.put(key,final);
   if(!byDay.has(final.date))byDay.set(final.date,[]);
   byDay.get(final.date).push(final);
  }
  for(const [date,rows] of byDay){
   const key='final:'+date,previous=await this.storage.get(key),merged=mergeMlbRows(previous?.games??[],rows);
   conflicts+=merged.conflicts;
   const packet=assertMlbDayPacket({schema:'arena-pulse-mlb-day-v1',date,observedAt,games:merged.rows},date);
   if(!previous||JSON.stringify(previous.games)!==JSON.stringify(packet.games))await this.storage.put(key,packet);
  }
  return {conflicts,saved};
 }
 async saveMonth(s,q,p,observedAt,now){
  const key='month:'+q.month,previous=await this.storage.get(key);
  const durable=await this.persistFinals(p.rows,observedAt);
  const merged=mergeMlbRows(previous?.games??[],p.rows.map(g=>durable.saved.get(g.id)??g));
  q.pages++;q.rejected+=p.rejected+merged.conflicts+durable.conflicts;
  const scanning=!!p.next&&q.pages<MAX_PAGES;
  let coverage=previous?.coverage??null;
  if(scanning){q.cursor=p.next;s.monthScan=q}
  else{
   if(p.next)q.rejected++;
   coverage={from:q.from,to:q.to,observedAt,complete:q.rejected===0,rejected:q.rejected};
   s.monthScan=null;
   s.monthDue={...Object.fromEntries(Object.entries(s.monthDue??{}).filter(([month])=>mlbFutureMonths(now).includes(month))),[q.month]:now+(coverage.complete?MLB_MONTH_REFRESH_MS:MLB_MONTH_PARTIAL_MS)}
  }
  const games=merged.rows.filter(g=>g.date>=q.from&&g.date<=q.to);
  const packet=assertMlbMonthPacket({schema:'arena-pulse-mlb-month-v1',month:q.month,observedAt,coverage,scanning,games},q.month,now);
  await this.storage.put(key,packet)
 }
 async saveSeason(s,q,p,observedAt,now){
  const durable=await this.persistFinals(p.rows,observedAt);
  const allowed=new Set(mlbFutureMonths(now)),byMonth=new Map();
  for(const raw of p.rows){const g=durable.saved.get(raw.id)??raw;
   const month=g.date.slice(0,7);if(!allowed.has(month))continue;
   if(!byMonth.has(month))byMonth.set(month,[]);byMonth.get(month).push(g);
  }
  q.pages++;q.rejected+=p.rejected+durable.conflicts;q.received+=p.rows.length;
  for(const [month,rows] of byMonth){
   const key='month:'+month,previous=await this.storage.get(key);
   const merged=mergeMlbRows(previous?.games??[],rows);q.rejected+=merged.conflicts;
   // Month coverage is set only by its date query, not the season-index scan.
   const packet=assertMlbMonthPacket({schema:'arena-pulse-mlb-month-v1',month,observedAt,coverage:previous?.coverage??null,scanning:previous?.scanning??false,games:merged.rows},month,now);
   await this.storage.put(key,packet)
  }
  if(p.next&&q.pages<MAX_SEASON_PAGES){q.cursor=p.next;s.seasonScan=q}
  else{
   if(p.next)q.rejected++;
   s.seasonScan=null;
   s.seasonDue={[q.year]:now+(q.rejected?MLB_MONTH_PARTIAL_MS:q.received?7*MLB_MONTH_REFRESH_MS:MLB_MONTH_REFRESH_MS)};
   // Keep this small diagnostic in internal state, without creating false game rows.
   s.seasonObservation={year:q.year,observedAt,complete:q.rejected===0,received:q.received,rejected:q.rejected,pages:q.pages}
  }
 }
 async tick(){
  if(this.running)return;this.running=true;
  try{
   const now=Date.now(),s=await this.storage.get(KEY)??fresh(),gate=nextMlbRequest(s,now);if(!gate)return;
   const kind=gate.kind,k=kind+'Scan',q=scan(s,kind,now,gate.month,gate.year);
   s.day=gate.day;s.calls=gate.calls+1;s.nextAt=now+MLB_POLL_MS;s.lastAttemptAt=iso(now);s.lastKind=kind;s[k]=q;
   await this.storage.put(KEY,s); // charge budget before external call
   try{
    const response=await fetch(kind==='season'?makeMlbSeasonURL(q.year,q.cursor):makeMlbURL(q,q.cursor),{headers:{Authorization:this.env.BALLDONTLIE_API_KEY},redirect:'error',signal:AbortSignal.timeout(20000)});
    if(!response.ok)throw Error('MLB_HTTP_'+response.status);
    const observedAt=iso(Date.now()),body=await boundedJson(response,MAX_BYTES),p=kind==='season'?normalizeMlbSeasonPage(body,q.year,observedAt,q.cursor):normalizeMlbPage(body,q,observedAt,q.cursor);
    if(kind==='season'){
     await this.saveSeason(s,q,p,observedAt,now);
     s.lastError=null;await this.storage.put(KEY,s);return
    }
    if(kind==='month'){
     await this.saveMonth(s,q,p,observedAt,now);
     s.lastError=null;await this.storage.put(KEY,s);return
    }
    const known=new Set(s.games.map(g=>g.id)),historical=[];
    for(const g of p.rows)if(!known.has(g.id)){const stored=await this.storage.get('final-id:'+g.id);if(stored)historical.push(stored)}
    const merged=mergeMlbRows([...s.games,...historical],p.rows);q.pages++;q.rejected+=p.rejected+merged.conflicts;
    // Save true source finals by source date, including on a partial page. Retain
    // previous final if the upstream changes score, status or start time.
    const touched=new Set(p.rows.map(g=>g.id));
    const finals=merged.rows.filter(g=>g.status==='final'&&touched.has(g.id));
    q.rejected+=(await this.persistFinals(finals,observedAt)).conflicts;
    const range=mlbRange(now,'window');s.games=merged.rows.filter(g=>g.date>=range.from&&g.date<=range.to);if(s.games.length>1000)throw Error('MLB_ROLLING_LIMIT');
    if(p.next&&q.pages<MAX_PAGES){q.cursor=p.next;s[k]=q;s.state='partial'}
    else{
     if(p.next)q.rejected++;
     const coverage={from:q.from,to:q.to,observedAt,complete:q.rejected===0,rejected:q.rejected};
     s[k]=null;s[kind]=coverage;s.state=coverage.complete?'ok':'partial';
     if(kind==='window'){
      s.windowAt=now+(coverage.complete?MLB_WINDOW_MS:MLB_BACKOFF_MS);
      if(!s.live&&coverage.complete){s.live=coverage;s.liveAt=now+(hasActiveMlb(s.games,now)?MLB_POLL_MS:MLB_IDLE_MS)}
     }else s.liveAt=now+(coverage.complete?(hasActiveMlb(s.games,now)?MLB_POLL_MS:MLB_IDLE_MS):MLB_BACKOFF_MS)
    }
    s.observedAt=observedAt;s.lastError=null;feed(s);await this.storage.put(KEY,s)
   }catch(error){
    // Keep earlier valid feed, defer all calls on errors including 429/403.
    const prior=await this.storage.get(KEY)??fresh();
    if(kind==='season'&&!/^MLB_HTTP_(?:401|403|429)$/.test(error?.message??'')){
     // Optional query failure defers only that scan; live/window keep their existing gates.
     prior.seasonScan=null;prior.seasonDue={[q.year]:now+MLB_BACKOFF_MS};
     prior.seasonObservation={year:q.year,observedAt:iso(now),complete:false,received:q.received,rejected:q.rejected+1,pages:q.pages};
     await this.storage.put(KEY,prior);return
    }
    prior.state='upstream_backoff';prior.lastError=/^MLB_HTTP_[1-5][0-9]{2}$/.test(error?.message??'')?error.message:'MLB_SOURCE_VALIDATION_OR_NETWORK';prior.nextAt=now+MLB_BACKOFF_MS;await this.storage.put(KEY,prior)
   }
  }finally{this.running=false}
 }
}
const stub=env=>env.MLB_BOARD.get(env.MLB_BOARD.idFromName('shared-mlb-v1'));
export default {
 async scheduled(_event,env,ctx){if(active(env))ctx.waitUntil(stub(env).fetch('https://internal.invalid/tick',{method:'POST'}))},
 async fetch(req,env){
  const u=new URL(req.url),origin=req.headers.get('Origin');
  // Rotated random CI token is used only to start this dedicated Free service.
  // Public GETs cannot initiate any provider call, nor arm the watchdog.
  if(req.method==='POST'&&u.pathname==='/__bootstrap'&&!u.search){
   const token=env.MLB_BOOTSTRAP_TOKEN;
   if(!active(env)||typeof token!=='string'||!/^[0-9a-f]{64}$/.test(token)||req.headers.get('Authorization')!=='Bearer '+token)return json({error:'NOT_FOUND'},404);
   try{return await stub(env).fetch('https://internal.invalid/tick',{method:'POST'})}catch{return json({error:'MLB_BOOTSTRAP_FAILED'},503)}
  }
  if(req.method!=='GET'||u.search||u.pathname!==PATH&&!dayPath(u.pathname)&&!monthPath(u.pathname))return json({error:'NOT_FOUND'},404);
  if(origin&&origin!==SITE&&origin!=='https://arena-pulse-git-analyst-center-development-zk98.vercel.app')return json({error:'ORIGIN_DENIED'},403);
  try{const r=await stub(env).fetch('https://internal.invalid'+u.pathname),h=new Headers(r.headers);h.set('Access-Control-Allow-Origin',origin??SITE);h.set('Vary','Origin');return new Response(r.body,{status:r.status,headers:h})}catch{return json({error:'MLB_UNAVAILABLE'},503)}
 }
};

