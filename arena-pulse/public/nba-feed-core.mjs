import {checkedAutoHistory,reconcileAutoHistory} from './nba-auto-core.mjs';
export const NBA_FEED_URL='https://raw.githubusercontent.com/sas7891322/arena-pulse-nba-feed/main/nba-scores.json';
export const MAX_FEED_BYTES=262144,FEED_POLL_MS=300000;
const timestamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const snapshotKeys=['schemaVersion','source','date','syncedAt','events'];
const eventKeys=['id','source','externalId','sport','league','home','away','homeId','awayId','startAt','date','time','status','homeScore','awayScore','stage','updatedAt','demo'];
export function createFeed(history){
 const snapshots=checkedAutoHistory(history);
 if(!snapshots.length)throw Error('EMPTY_FEED');
 const observedAt=snapshots.map(s=>s.syncedAt).sort().at(-1);
 // Canonicalization yields only the public event contract (no raw upstream payload).
 return {schema:'arena-pulse-nba-feed-v1',source:'BALLDONTLIE',observedAt,snapshots};
}
export function checkFeed(packet,{now=Date.now()}={}){
 if(!exact(packet,['schema','source','observedAt','snapshots'])||packet.schema!=='arena-pulse-nba-feed-v1'||packet.source!=='BALLDONTLIE'||!timestamp(packet.observedAt)||Date.parse(packet.observedAt)>now+120000||!Array.isArray(packet.snapshots)||!packet.snapshots.length||packet.snapshots.length>14)throw Error('INVALID_FEED');
 for(const s of packet.snapshots){
  if(!exact(s,snapshotKeys)||!timestamp(s.syncedAt)||!Array.isArray(s.events)||s.events.length>100)throw Error('INVALID_FEED_SNAPSHOT');
  for(const e of s.events){
   if(!exact(e,eventKeys)||e.demo!==false||e.source!=='bdl-nba'||e.sport!=='basketball'||e.league!=='NBA'||!timestamp(e.startAt)||!timestamp(e.updatedAt)||!/^bdl-nba:[1-9]\d{0,14}$/.test(e.id)||e.id!=='bdl-nba:'+e.externalId)throw Error('INVALID_FEED_EVENT');
   // Source fields are limited to ordinary basketball metadata, never arbitrary provider strings.
   if(!/^(?:例行賽|季後賽|進行中 · 節次待確認|中場休息|第 [1-4] 節|延長賽 [1-9][0-9]?)(?: · (?:[0-9]{1,2}:[0-5][0-9](?:\.[0-9]{1,2})?|時間未提供))?$/.test(e.stage))throw Error('INVALID_FEED_STAGE');
  }
 }
 const canonical=createFeed(packet.snapshots);
 if(canonical.observedAt!==packet.observedAt)throw Error('INVALID_FEED_TIME');
 // Reject an input whose claimed IDs, team identities, dates, times or scores differ from canonical normalized values.
 const a=new Map(canonical.snapshots.flatMap(s=>s.events).map(e=>[e.id,e]));
 for(const s of packet.snapshots)for(const e of s.events){const n=a.get(e.id);if(!n||eventKeys.some(k=>e[k]!==n[k]))throw Error('NONCANONICAL_FEED_EVENT')}
 return canonical;
}
export function mergeFeed(previous,packet,reviewed,options){
 const checked=checkFeed(packet,options);
 return reconcileAutoHistory(previous,checked.snapshots,reviewed).history;
}
export async function boundedJson(response,max=MAX_FEED_BYTES){
 if(!response.ok)throw Error('FEED_HTTP_ERROR');
 const declared=Number(response.headers?.get('content-length')??0);
 if(declared>max)throw Error('FEED_TOO_LARGE');
 if(!response.body?.getReader)throw Error('FEED_BODY_UNAVAILABLE');
 const reader=response.body.getReader();let size=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('FEED_TOO_LARGE');chunks.push(value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
 try{return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw Error('FEED_INVALID_JSON')}
}
export async function fetchFeed({fetcher=globalThis.fetch,now=Date.now()}={}){
 const response=await fetcher(NBA_FEED_URL,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',cache:'no-cache',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
 return checkFeed(await boundedJson(response),{now});
}

// Retain only validated source finals locally; no live clocks, fabricated results
// or reviewed-settlement authority. Bounded by the normal 14-day feed contract.
export function finalOnlyFeed(history){
 const snapshots=checkedAutoHistory(history).map(s=>({...s,events:s.events.filter(e=>e.status==='final')})).filter(s=>s.events.length).map(s=>({...s,syncedAt:s.events.map(e=>e.updatedAt).sort().at(-1)}));
 return snapshots.length?createFeed(snapshots):null;
}
