// Beta 46 bounded, read-only probe. No writes, no paid API endpoints, no client-side key.
import {validatePreview} from '../public/nba-live-view-core.mjs';
import {gamePeriod,gameHalftime,readGameClock,invalidClockShape} from './nba-clock.mjs';
import {adaptNbaPage} from './nba-adapter.mjs';
import {providerDays} from './nba-client.mjs';
import {taipeiDate,validateDate} from '../public/contract.mjs';
export const liveProbeBudget=Object.freeze({requests:2,minIntervalMs:30000,timeoutMs:12000});
const API='https://api.balldontlie.io/v1/games',fail=c=>{throw Error(c)};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const validClock=clock=>{const t=clock();if(!Number.isSafeInteger(t)||t<0)fail('INVALID_CLOCK');return t};
export function readLivePage(payload,date,observedAt){
 validateDate(date);
 const meta=payload?.meta;
 if(!meta||typeof meta!=='object'||Array.isArray(meta)||!Array.isArray(payload.data)||payload.data.length>100)fail('INCOMPLETE_PAGE');
 // A complete single page is essential to keep the global two-request budget.
 if(Object.hasOwn(meta,'next_cursor')?meta.next_cursor!==null:!Number.isSafeInteger(meta.per_page)||meta.per_page<1||meta.per_page>100||payload.data.length>=meta.per_page)fail('INCOMPLETE_PAGE');
 const {events}=adaptNbaPage(payload,{observedAt,mode:'offline-test'}),ids=new Set(),rows=[];
 for(let i=0;i<events.length;i++){
  const e=events[i],g=payload.data[i];
  if(ids.has(e.id))fail('DUPLICATE_EVENT');ids.add(e.id);
  if(e.date!==date)continue;
  // Never infer running clock from local time. Presence and valid values only.
  const period=gamePeriod(g.period),clock=readGameClock(g,e.status);
  rows.push({id:e.id,home:e.home,away:e.away,homeId:e.homeId,awayId:e.awayId,startAt:e.startAt,status:e.status,homeScore:e.homeScore,awayScore:e.awayScore,period,remaining:clock.remaining,clockValue:clock.seconds,clockKind:clock.kind,clockShape:clock.kind==='invalidFormat'?invalidClockShape(g.time):null,halftime:e.status==='live'&&gameHalftime(g)});
 }
 return rows;
}
function summarize(rows,observedAt){
 const counts={scheduled:0,live:0,final:0,pending:0};
 for(const r of rows){counts[Object.hasOwn(counts,r.status)?r.status:'pending']++}
 const active=rows.filter(r=>r.status==='live');
 return {observedAt,games:rows.length,...counts,scoredGames:rows.filter(r=>r.homeScore!==null&&r.awayScore!==null).length,periodFields:rows.filter(r=>r.period!==null).length,liveWithScores:active.filter(r=>r.homeScore!==null&&r.awayScore!==null).length,liveWithPeriod:active.filter(r=>r.period!==null&&r.period>0).length,liveWithClock:active.filter(r=>r.remaining!==null).length,liveHalftime:active.filter(r=>r.halftime).length};
}
export function compareLiveSamples(a,b){
 const old=new Map(a.map(r=>[r.id,r])),next=new Map(b.map(r=>[r.id,r]));
 let comparedLive=0,scoreChanges=0,periodChanges=0,clockChanges=0,transitions=0,conflicts=0,liveProgress=0;
 for(const [id,r] of old){
  const n=next.get(id);if(!n){conflicts++;continue}
  if(r.homeId!==n.homeId||r.awayId!==n.awayId||r.startAt!==n.startAt){conflicts++;continue}
  if(r.status!==n.status)transitions++;
  if(r.status==='final'&&(n.status!=='final'||r.homeScore!==n.homeScore||r.awayScore!==n.awayScore)){conflicts++;continue}
  if(r.status!=='live'||n.status!=='live')continue;
  comparedLive++;
  const scores=[r.homeScore,r.awayScore,n.homeScore,n.awayScore];
  if(scores.some(v=>v===null)){continue}
  if(n.homeScore<r.homeScore||n.awayScore<r.awayScore||r.period!==null&&n.period!==null&&n.period<r.period){conflicts++;continue}
  const sc=n.homeScore!==r.homeScore||n.awayScore!==r.awayScore,pc=r.period!==null&&n.period!==null&&r.period!==n.period,cc=r.period!==null&&r.period===n.period&&r.clockValue!==null&&n.clockValue!==null&&r.clockValue!==n.clockValue;
  if(sc)scoreChanges++;if(pc)periodChanges++;if(cc)clockChanges++;
  if(sc||pc||cc)liveProgress++;
 }
 for(const id of next.keys())if(!old.has(id))conflicts++;
 return {comparedLive,scoreChanges,periodChanges,clockChanges,transitions,conflicts,liveProgress};
}
export async function probeNbaLive({date,key,confirmedFree=false,fetcher=globalThis.fetch,clock=()=>Date.now(),sleep=pause,includePreview=false}={}){
 if(confirmedFree!==true||typeof key!=='string'||!key.trim())fail('FREE_PLAN_AND_KEY_REQUIRED');
 const first=validClock(clock),day=date??taipeiDate(new Date(first));validateDate(day);
 if(day!==taipeiDate(new Date(first)))fail('CURRENT_TAIPEI_DATE_REQUIRED');
 const url=new URL(API);url.searchParams.set('per_page','100');for(const d of providerDays(day))url.searchParams.append('dates[]',d);
 let requests=0,previous=null;
 const samples=[],rows=[],starts=[];
 for(let i=0;i<liveProbeBudget.requests;i++){
  if(previous!==null){const t=validClock(clock);if(t<previous)fail('CLOCK_ROLLBACK');const wait=Math.max(0,liveProbeBudget.minIntervalMs-(t-previous));if(wait)await sleep(wait)}
  const start=validClock(clock);
  if(previous!==null&&start-previous<liveProbeBudget.minIntervalMs)fail('FREE_INTERVAL_NOT_MET');
  if(taipeiDate(new Date(start))!==day)fail('TAIPEI_DAY_CHANGED');
  previous=start;requests++;starts.push(new Date(start).toISOString());
  let response;try{response=await fetcher(new URL(url),{headers:{Authorization:key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(liveProbeBudget.timeoutMs)})}catch{fail('NETWORK_ERROR')}
  if(!response.ok){if(response.status===429)fail('RATE_LIMIT');if([401,403].includes(response.status))fail('AUTH_OR_PLAN_DENIED');fail('UPSTREAM_HTTP_ERROR')}
  let payload;try{payload=await response.json()}catch{fail('INVALID_JSON')}
  const end=validClock(clock);if(end<start)fail('CLOCK_ROLLBACK');if(taipeiDate(new Date(end))!==day)fail('TAIPEI_DAY_CHANGED');
  const observedAt=new Date(end).toISOString(),sample=readLivePage(payload,day,observedAt);
  rows.push(sample);samples.push(summarize(sample,observedAt));
 }
 const comparison=compareLiveSamples(rows[0],rows[1]);
 const status=comparison.conflicts?'review-required':comparison.liveProgress?'live-change-observed':samples.some(s=>s.live)?'live-no-change-observed':'no-live-game-observed';
 const preview=includePreview&&!comparison.conflicts?validatePreview({schema:'nba-live-preview-v1',kind:'provider-candidate',date:day,frames:samples.map((s,i)=>({requestedAt:starts[i],observedAt:s.observedAt,rows:rows[i].map(({clockValue,clockKind,clockShape,...r})=>({...r,remaining:r.halftime?null:r.remaining}))}))},{now:validClock(clock)}):null;
 return {...(includePreview?{preview}:{}),status,date:day,requests,minIntervalMs:liveProbeBudget.minIntervalMs,source:'BALLDONTLIE NBA Games',samples,comparison,publishable:false,settlementAllowed:false,continuousSyncEnabled:false,latencyGuaranteed:false};
}
