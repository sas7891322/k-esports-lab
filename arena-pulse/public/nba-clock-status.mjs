// Read-only aggregate statistics from the existing isolated NBA Worker.
// No source values or credentials, no extra call to the provider.
import {NBA_RAPID_FEED_URL} from './nba-live-config.mjs';
import {boundedJson} from './nba-feed-core.mjs';
import {validRapidUrl,RAPID_STALE_MS,IDLE_STALE_MS} from './nba-rapid-feed.mjs?v=nba-status-1';
export const CLOCK_STATUS_URL=NBA_RAPID_FEED_URL.replace(/nba-scores\.json$/,'nba-clock-status.json');
const kinds=['colon','periodClock','decimalSeconds','duration','missing','blank','invalidFormat','outOfRange','invalidPeriod','halftime'];
const shapes=['numericValue','otherType','integerString','periodOnly','explicitClockText','colonLike','durationLike','sentinel','otherString'];
const validCount=n=>Number.isInteger(n)&&n>=0&&n<=100;
function counts(o,keys){
 if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).length!==keys.length||keys.some(k=>!Object.hasOwn(o,k)||!validCount(o[k])))throw Error('INVALID_CLOCK_HEALTH');
 return Object.fromEntries(keys.map(k=>[k,o[k]]));
}
export function checkClockHealth(d,now=Date.now()){
 if(d?.schema!=='arena-pulse-nba-clock-health-v1'||d.source!=='BALLDONTLIE Games'||typeof d.observedAt!=='string'||!Number.isFinite(Date.parse(d.observedAt))||new Date(d.observedAt).toISOString()!==d.observedAt||Date.parse(d.observedAt)>now+120000||!validCount(d.live)||!validCount(d.withClock)||d.withClock>d.live)throw Error('INVALID_CLOCK_HEALTH');
 const c=counts(d.counts,kinds),s=counts(d.invalidShapes,shapes);
 if(Object.values(c).reduce((a,b)=>a+b,0)!==d.live||c.colon+c.periodClock+c.decimalSeconds+c.duration!==d.withClock||Object.values(s).reduce((a,b)=>a+b,0)!==c.invalidFormat)throw Error('INVALID_CLOCK_HEALTH');
 return {observedAt:d.observedAt,live:d.live,withClock:d.withClock,halftime:c.halftime,missing:d.live-d.withClock-c.halftime};
}
export function clockStatusSummary(h,now=Date.now()){
 const stale=now-Date.parse(h.observedAt)>=(h.live?RAPID_STALE_MS:IDLE_STALE_MS);
 return stale?'來源取樣已逾時 · 以下為上次觀測':!h.live?'目前取樣無進行中賽事 · 非賽中一般為低頻同步':h.missing?'部分比賽時間未提供 · 不推算倒數':h.withClock?'本次取樣有來源剩餘時間':'目前進行中賽事均為中場休息';
}
export async function readClockHealth({now=Date.now(),fetcher=globalThis.fetch}={}){
 if(!validRapidUrl(NBA_RAPID_FEED_URL))throw Error('RAPID_DISABLED');
 const r=await fetcher(CLOCK_STATUS_URL,{method:'GET',mode:'cors',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
 return checkClockHealth(await boundedJson(r,16384),now);
}
