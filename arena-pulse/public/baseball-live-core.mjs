// Standalone MLB source feed. No demo, no private tracker, no wagering data.
import {boundedJson} from './nba-feed-core.mjs';
import {assertBaseballPacket,baseballDate,mergeBaseballScore,normalizeMlbGame,MLB_SOURCE} from './baseball-source.mjs';
export const MLB_FEED_URL='https://arena-pulse-baseball-live.sas7891322.workers.dev/mlb-scores.json';
export const MLB_MONTH_URL='https://arena-pulse-baseball-live.sas7891322.workers.dev/month/';
export const MLB_DAY_URL='https://arena-pulse-baseball-live.sas7891322.workers.dev/day/';
export const MLB_POLL_MS=120000,MLB_BROWSER_MS=120000,MLB_IDLE_MS=3600000,MLB_WINDOW_MS=21600000,MLB_BACKOFF_MS=3600000,MLB_DAILY_LIMIT=500;
export const MLB_MONTH_REFRESH_MS=86400000,MLB_MONTH_PARTIAL_MS=21600000;
export const MLB_FEED_SCHEMA='arena-pulse-mlb-live-v1';
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const instant=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(x)&&Number.isFinite(Date.parse(x));
export const validDate=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(Date.parse(d+'T00:00:00Z')).toISOString().slice(0,10)===d;
export function shiftMlbDate(d,n){check(validDate(d)&&Number.isSafeInteger(n),'Invalid date range');return new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10)}
export function mlbRange(now,kind='window'){const d=baseballDate(new Date(now).toISOString());return kind==='live'?{from:shiftMlbDate(d,-1),to:shiftMlbDate(d,1)}:{from:shiftMlbDate(d,-14),to:shiftMlbDate(d,30)}}
// Future season months are calendar batches, not guesses at game dates.
export const validMonth=m=>typeof m==='string'&&/^20[0-9]{2}-(0[1-9]|1[0-2])$/.test(m);
export function mlbMonthRange(month){
 check(validMonth(month),'Invalid MLB month');
 const from=month+'-01',d=new Date(from+'T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);
 return {from,to:shiftMlbDate(d.toISOString().slice(0,10),-1)}
}
export function mlbFutureMonths(now=Date.now()){
 const today=baseballDate(new Date(now).toISOString()),year=Number(today.slice(0,4)),m=Number(today.slice(5,7));
 const next=m>=11,first=next?2:Math.max(2,m),season=year+Number(next);
 return Array.from({length:11-first+1},(_,i)=>season+'-'+String(i+first).padStart(2,'0'))
}
// Source coverage is not official schedule coverage. Organizer dates are US dates,
// never fabricated Taipei game times or match records.
export const MLB_2027_NOTICE=Object.freeze({
 spring:'https://www.mlb.com/press-release/press-release-mlb-announces-2027-spring-training-schedule',
 regular:'https://www.mlb.com/news/mlb-2027-schedule-released'
});
export function mlbPublishedMonth(month){
 if(!validMonth(month)||!month.startsWith('2027-'))return null;
 const m=Number(month.slice(5));
 if(m===2)return {label:'MLB 官方已公布 2027 春訓（美國日期 2/19 起）',url:MLB_2027_NOTICE.spring};
 if(m===3)return {label:'MLB 官方已公布 2027 例行賽（美國日期 3/24～9/26）',url:MLB_2027_NOTICE.regular};
 if(m>=4&&m<=9)return {label:'MLB 官方已公布 2027 例行賽賽程',url:MLB_2027_NOTICE.regular};
 return null;
}
export function mlbMonthStatus(packet,month){
 const published=mlbPublishedMonth(month);
 if(!packet)return published?'官方公告已發布，免費來源逐場資料尚待匯入':'尚未取得來源月份資料';
 if(packet.scanning)return '分批匯入中';
 if(!packet.coverage?.complete)return '部分來源資料待補查';
 if(published&&!packet.games.length)return '官方已公告，免費來源尚未回傳逐場賽程';
 return '來源已完成查詢（'+packet.games.length+' 場，不代表官方完整賽程）';
}
export function assertMlbMonthPacket(packet,month,now=Date.now()){
 const range=mlbMonthRange(month);
 check(packet?.schema==='arena-pulse-mlb-month-v1'&&packet.month===month&&instant(packet.observedAt)&&Date.parse(packet.observedAt)<=now+120000&&Array.isArray(packet.games)&&packet.games.length<=700,'Invalid MLB month packet');
 marker(packet.coverage,'month');check(packet.coverage===null||packet.coverage.from===range.from&&packet.coverage.to===range.to&&Date.parse(packet.coverage.observedAt)<=Date.parse(packet.observedAt),'Invalid month coverage');
 check(typeof packet.scanning==='boolean','Invalid month scan state');
 assertBaseballPacket({schema:'arena-baseball-source-v1',source:MLB_SOURCE,observedAt:packet.observedAt,games:packet.games});
 check(packet.games.every(g=>g.date>=range.from&&g.date<=range.to),'Wrong month');
 return packet
}
export function makeMlbURL(range,cursor=null){
 check(validDate(range?.from)&&validDate(range?.to)&&range.from<=range.to,'Invalid query range');
 const count=Math.round((Date.parse(range.to)-Date.parse(range.from))/86400000)+1;check(count<=45,'Too many dates');
 const url=new URL('https://api.balldontlie.io/mlb/v1/games');
 // Padding handles upstream UTC/local date boundaries; publish only Taipei dates.
 for(let i=-1;i<=count;i++)url.searchParams.append('dates[]',shiftMlbDate(range.from,i));
 url.searchParams.set('per_page','100');
 if(cursor!==null){check(Number.isSafeInteger(cursor)&&cursor>0,'Invalid cursor');url.searchParams.set('cursor',String(cursor))}
 return url;
}
// The same documented free Games endpoint supports a second query dimension.
export function makeMlbSeasonURL(year,cursor=null){
 check(Number.isSafeInteger(year)&&year>=2000&&year<=2099,'Invalid MLB season');
 const url=new URL('https://api.balldontlie.io/mlb/v1/games');
 url.searchParams.append('seasons[]',String(year));url.searchParams.set('per_page','100');
 if(cursor!==null){check(Number.isSafeInteger(cursor)&&cursor>0,'Invalid cursor');url.searchParams.set('cursor',String(cursor))}
 return url;
}
export function normalizeMlbSeasonPage(body,year,observedAt,cursor=null){
 check(Number.isSafeInteger(year)&&year>=2000&&year<=2099,'Invalid MLB season');
 const p=normalizeMlbPage(body,{from:year+'-01-01',to:year+'-12-31'},observedAt,cursor);
 const rows=p.rows.filter(g=>g.season===year);
 return {...p,rows,rejected:p.rejected+p.rows.length-rows.length};
}
export function normalizeMlbPage(body,range,observedAt,cursor=null){
 check(Array.isArray(body?.data)&&body.data.length<=100&&body.meta&&typeof body.meta==='object','Invalid MLB page');
 const next=body.meta.next_cursor??null;check(next===null||Number.isSafeInteger(next)&&next>0&&next!==cursor,'Invalid MLB next cursor');
 const rows=[],seen=new Set();let rejected=0;
 for(const raw of body.data){
  try{
   // Ignore legitimate padded rows only after parsing their explicit timestamp.
   const game=normalizeMlbGame(raw,observedAt);
   if(game.date<range.from||game.date>range.to)continue;
   if(seen.has(game.id)){rejected++;continue}
   seen.add(game.id);rows.push(game)
  }catch{rejected++}
 }
 return {rows,next,rejected};
}
const liveStates=new Set(['in_progress','delayed','suspended']);
export function mergeMlbObservation(previous,next){
 if(!previous)return next;
 // An unclassified response or a regressed in-play snapshot cannot delete valid scores.
 if(previous.status==='final')return mergeBaseballScore(previous,next);
 if(previous.id!==next.id||previous.homeId!==next.homeId||previous.awayId!==next.awayId||previous.season!==next.season)throw Error('Conflicting MLB identity');
 if(Date.parse(next.observedAt)<=Date.parse(previous.observedAt))return previous;
 if(next.status==='unknown'&&previous.status!=='unknown')return previous;
 if(liveStates.has(previous.status)&&next.status==='scheduled')return previous;
 if(liveStates.has(next.status)&&(next.homeScore===null||next.awayScore===null)&&previous.homeScore!==null&&previous.awayScore!==null)return previous;
 return mergeBaseballScore(previous,next);
}
export function mergeMlbRows(previous,incoming){const out=new Map(previous.map(g=>[g.id,g]));let conflicts=0;for(const g of incoming){try{out.set(g.id,mergeMlbObservation(out.get(g.id),g))}catch{conflicts++}}return {rows:[...out.values()].sort((a,b)=>a.startAt.localeCompare(b.startAt)),conflicts}}
export function hasActiveMlb(rows,now){return rows.some(g=>{const delta=now-Date.parse(g.startAt);return (liveStates.has(g.status)&&delta>=-5400000&&delta<=12*3600000)||(['scheduled','unknown'].includes(g.status)&&delta>=-5400000&&delta<8*3600000)})}
const marker=(v,kind)=>{
 if(v===null)return;
 check(v&&validDate(v.from)&&validDate(v.to)&&v.from<=v.to&&instant(v.observedAt)&&Number.isSafeInteger(v.rejected)&&v.rejected>=0&&typeof v.complete==='boolean','Invalid '+kind+' coverage');
 check(v.complete===(v.rejected===0),'Inconsistent coverage')
};
export function assertMlbFeed(feed,now=Date.now()){
 check(feed?.schema===MLB_FEED_SCHEMA&&instant(feed.observedAt)&&Date.parse(feed.observedAt)<=now+120000&&['ok','partial','upstream_backoff','starting'].includes(feed.state)&&Array.isArray(feed.games)&&feed.games.length<=1000,'Invalid live feed');
 assertBaseballPacket({schema:'arena-baseball-source-v1',source:MLB_SOURCE,observedAt:feed.observedAt,games:feed.games});
 marker(feed.window,'window');marker(feed.live,'live');
 for(const m of [feed.window,feed.live])if(m)check(Date.parse(m.observedAt)<=Date.parse(feed.observedAt),'Coverage observation after feed');
 check(feed.lastAttemptAt===null||instant(feed.lastAttemptAt),'Invalid attempt time');
 if(feed.seasonIndex!=null){
  const x=feed.seasonIndex;check(Number.isSafeInteger(x.year)&&x.year>=2000&&x.year<=2099&&instant(x.observedAt)&&Date.parse(x.observedAt)<=now+120000&&typeof x.complete==='boolean'&&[x.received,x.rejected,x.pages].every(v=>Number.isSafeInteger(v)&&v>=0)&&x.pages<=40&&x.complete===(x.rejected===0),'Invalid season index observation');
 }
 return feed;
}
export function assertMlbDayPacket(packet,date){
 check(validDate(date)&&packet?.schema==='arena-pulse-mlb-day-v1'&&packet.date===date&&instant(packet.observedAt)&&Array.isArray(packet.games)&&packet.games.length<=100,'Invalid date archive');
 assertBaseballPacket({schema:'arena-baseball-source-v1',source:MLB_SOURCE,observedAt:packet.observedAt,games:packet.games});
 check(packet.games.every(g=>g.status==='final'&&g.date===date),'Invalid stored final');return packet;
}
export function coveredMlbDate(feed,date,now=Date.now()){
 return !!feed&&[feed.live,feed.window].some(s=>s?.complete&&date>=s.from&&date<=s.to&&now-Date.parse(s.observedAt)>=-120000&&now-Date.parse(s.observedAt)<(s===feed.live?2:12)*3600000);
}
export function mlbSourceAge(g,now=Date.now()){return g.status==='in_progress'&&now-Date.parse(g.observedAt)>MLB_POLL_MS*3?'來源延遲／保留上次比分':null}

export async function readMlbFeed(fetcher=fetch){const r=await fetcher(MLB_FEED_URL,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});return assertMlbFeed(await boundedJson(r,1400000))}
export async function readMlbDay(date,fetcher=fetch){check(validDate(date),'Invalid archive date');const r=await fetcher(MLB_DAY_URL+date+'.json',{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});return r.status===404?null:assertMlbDayPacket(await boundedJson(r,100000),date)}

export async function readMlbMonth(month,fetcher=fetch){check(validMonth(month),'Invalid month');const r=await fetcher(MLB_MONTH_URL+month+'.json',{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});return r.status===404?null:assertMlbMonthPacket(await boundedJson(r,1400000),month)}
