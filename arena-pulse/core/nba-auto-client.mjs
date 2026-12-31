// One bounded server-only request per run. No retry, no paid endpoint.
import {adaptNbaPage} from './nba-adapter.mjs';
import {providerDays} from './nba-client.mjs';
import {readLivePage} from './nba-live-probe.mjs';
import {summarizeClockRows} from './nba-clock.mjs';
import {taipeiDate} from '../public/contract.mjs';
import {checkedAutoHistory} from '../public/nba-auto-core.mjs';
import {normalizeGame} from './nba-season-client.mjs';
import {checkSeason,archiveDate} from '../public/nba-season-core.mjs';
import {describeLiveRow} from '../public/nba-live-view-core.mjs';
export async function collectAuto({key,confirmedFree=false,fetcher=globalThis.fetch,clock=()=>Date.now(),includeSeasonRows=false}={}){
 if(confirmedFree!==true||typeof key!=='string'||!key.trim())throw Error('FREE_PLAN_AND_KEY_REQUIRED');
 const start=clock();if(!Number.isSafeInteger(start))throw Error('INVALID_CLOCK');
 const today=taipeiDate(new Date(start));
 const dates=[-1,0,1].map(n=>{const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)});
 const url=new URL('https://api.balldontlie.io/v1/games');url.searchParams.set('per_page','100');
 for(const d of new Set(dates.flatMap(providerDays)))url.searchParams.append('dates[]',d);
 let response;try{response=await fetcher(url,{headers:{Authorization:key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)})}catch{throw Error('NETWORK_ERROR')}
 if(!response.ok)throw Error(response.status===429?'RATE_LIMIT':[401,403].includes(response.status)?'AUTH_OR_PLAN_DENIED':'UPSTREAM_HTTP_ERROR');
 let payload;try{payload=await response.json()}catch{throw Error('INVALID_JSON')}
 const end=clock();if(!Number.isSafeInteger(end)||end<start||end-start>12000||taipeiDate(new Date(end))!==today)throw Error('INVALID_OBSERVATION_TIME');
 const observedAt=new Date(end).toISOString();
 // A row without an exact start timestamp belongs in the season archive, not
 // a fabricated Taipei calendar slot. Still preserve the other dated rows.
 const seasonRows=[],rejected=[];let undatedRows=0;
 let boardPayload=payload;
 if(includeSeasonRows&&Array.isArray(payload?.data)){
  const dated=[];
  for(const g of payload.data){
   try{
    const r=normalizeGame(g,checkSeason(g.season),observedAt);
    if(!r.startAt){undatedRows++;seasonRows.push(r);continue}
    if(dates.includes(archiveDate(r)))seasonRows.push(r);
   }catch{rejected.push(Number.isSafeInteger(g?.id)?g.id:null)}
   dated.push(g);
  }
  boardPayload={...payload,data:dated};
 }
 // Validate provider pagination BEFORE filtering any undated rows.
 if(!payload?.meta||!Array.isArray(payload.data)||payload.data.length>100||
  (Object.hasOwn(payload.meta,'next_cursor')?payload.meta.next_cursor!==null:!Number.isSafeInteger(payload.meta.per_page)||payload.meta.per_page<1||payload.meta.per_page>100||payload.data.length>=payload.meta.per_page))throw Error('INCOMPLETE_PAGE');
 const {events}=adaptNbaPage(boardPayload,{observedAt});
 const clockRows=[];
 const snapshots=dates.map(date=>{
  const rows=readLivePage(boardPayload,date,observedAt);clockRows.push(...rows);
  const live=new Map(rows.map(r=>[r.id,r]));
  return {schemaVersion:1,source:'bdl-nba',date,syncedAt:observedAt,events:events.filter(e=>e.date===date).map(e=>{
   const r=live.get(e.id),p=r.status==='live'?describeLiveRow(r):null;
   return {...e,demo:false,stage:p?[p.label,p.clock==='—'?'':p.clock].filter(Boolean).join(' · '):e.stage};
  })};
 });
 const packet={schema:'nba-auto-provider-v1',observedAt,requests:1,snapshots:checkedAutoHistory(snapshots)};
 if(!includeSeasonRows)return packet;
 return {...packet,seasonRows,rejectedSeasonRows:rejected.length,undatedRows,clockHealth:summarizeClockRows(clockRows,observedAt)};
}
