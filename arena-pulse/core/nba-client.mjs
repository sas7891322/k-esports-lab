// Manual, server-only client. Only the documented free NBA games endpoint is enabled.
import {adaptNbaPage} from './nba-adapter.mjs';
import {dedupeEvents,validateDate} from '../public/contract.mjs';
const API='https://api.balldontlie.io/v1/games';
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export const freeRequestBudget=Object.freeze({maxRequests:4,minIntervalMs:15000});
function checkedClock(clock){const now=clock();if(!Number.isFinite(now)||now<0)throw Error('INVALID_CLOCK');return now}
export function providerDays(date){
 validateDate(date);
 return [-1,0,1].map(n=>{const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)});
}
export async function collectNbaDay({date,key,confirmedFree=false,fetcher=globalThis.fetch,clock=()=>Date.now(),sleep=pause}={}){
 validateDate(date);
 if(confirmedFree!==true||typeof key!=='string'||!key.trim())throw new Error('FREE_PLAN_AND_KEY_REQUIRED');
 const days=providerDays(date),cursors=new Set(),rows=[];
 let cursor=null,requests=0,lastStart=null,observedAt=new Date(checkedClock(clock)).toISOString();
 do{
  if(requests>=freeRequestBudget.maxRequests)throw new Error('PAGE_BUDGET_EXCEEDED');
  if(cursor!==null){if(cursors.has(cursor))throw new Error('CURSOR_LOOP');cursors.add(cursor)}
  if(lastStart!==null){const now=checkedClock(clock);if(now<lastStart)throw Error('CLOCK_ROLLBACK');const wait=Math.max(0,freeRequestBudget.minIntervalMs-(now-lastStart));if(wait)await sleep(wait);if(checkedClock(clock)-lastStart<freeRequestBudget.minIntervalMs)throw Error('FREE_INTERVAL_NOT_MET')}
  const url=new URL(API);url.searchParams.set('per_page','100');for(const d of days)url.searchParams.append('dates[]',d);
  if(cursor!==null)url.searchParams.set('cursor',String(cursor));
  lastStart=checkedClock(clock);requests++;
  let response;try{response=await fetcher(url,{headers:{Authorization:key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)})}catch{throw new Error('NETWORK_ERROR')}
  if(!response.ok){if(response.status===429)throw new Error('RATE_LIMIT');if([401,403].includes(response.status))throw new Error('AUTH_OR_PLAN_DENIED');throw new Error('UPSTREAM_HTTP_ERROR')}
  let payload;try{payload=await response.json()}catch{throw new Error('INVALID_JSON')}
  // Providers may omit next_cursor on the terminal page. Require valid metadata
  // and fewer rows than the reported page size before accepting an omitted cursor.
  const meta=payload?.meta;
  if(!meta||typeof meta!=='object'||Array.isArray(meta)||!Array.isArray(payload.data))throw new Error('INCOMPLETE_PAGINATION');
  if(!Object.hasOwn(meta,'next_cursor')&&(!Number.isSafeInteger(meta.per_page)||meta.per_page<1||meta.per_page>100||payload.data.length>=meta.per_page))throw new Error('INCOMPLETE_PAGINATION');
  const page=adaptNbaPage(payload,{observedAt,mode:'offline-test'});
  rows.push(...page.events);
  cursor=page.nextCursor;
 }while(cursor!==null);
 // Offline adapter remains demo-only, promotion occurs exclusively after actual authenticated complete pull.
 const events=dedupeEvents(rows.filter(e=>e.date===date).map(e=>({...e,demo:false})));
 return {schemaVersion:1,source:'bdl-nba',date,syncedAt:new Date(checkedClock(clock)).toISOString(),events,requests};
}
