// Direct read-only publication refresh; factual data adapted from Trixcity/Liquipedia (CC BY-SA 3.0).
// Source normally publishes daily. Browser checks respect its 15-minute HTTP cache.
import {boundedJson} from './nba-feed-core.mjs';
export const LOL_NATIVE_POLL_MS=900000;
export const LOL_NATIVE_URLS=Object.freeze({upcoming:'https://trixcity.lol/api/matches/upcoming.json',results:'https://trixcity.lol/api/matches/results.json'});
const LEAGUES=new Map([...['LCK','LPL','LEC','LCS','CBLOL','LCP','PCS','VCS','LJL','MSI','EWC'].map(x=>[x,x]),['WORLDS','Worlds'],['WORLD CHAMPIONSHIP','Worlds'],['FIRST STAND','First Stand'],['FST','First Stand'],['DCUP','德瑪西亞盃'],['KESPA CUP','KeSPA Cup']]);
const fields={upcoming:'sourceUpcomingModified',results:'sourceResultsModified'};
const norm=s=>s.toLowerCase();
const validTeam=s=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=120&&!/[\x00-\x1f]/.test(s);
const dateValid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const localStamp=t=>new Date(t+8*3600000).toISOString();
function identity(row,kind){
 const pattern=kind==='upcoming'?/^https:\/\/trixcity\.lol\/event\/[a-z0-9-]+#m(\d{1,12})$/:/^https:\/\/trixcity\.lol\/match\/(\d{1,12})-[a-z0-9.-]+-(\d{4}-\d{2}-\d{2})$/;
 return typeof row?.url==='string'?row.url.match(pattern):null;
}
function parse(row,kind,old,now,modified){
 const match=identity(row,kind),league=LEAGUES.get(String(row.league).toUpperCase());
 if(!match||!league||!validTeam(row.team_a)||!validTeam(row.team_b))return null;
 let a=row.team_a.trim(),b=row.team_b.trim(),id='trix:'+match[1],reversed=false;
 if(norm(a)===norm(b))return null;
 if(old){
  if(old.league!==league||![norm(old.a),norm(old.b)].includes(norm(a))||![norm(old.a),norm(old.b)].includes(norm(b)))return null;
  reversed=norm(a)!==norm(old.a);a=old.a;b=old.b;
 }
 const base={id,league,a,b,sourceUrl:row.url,sourcePublishedAt:modified};
 if(kind==='upcoming'){
  if(typeof row.datetime_utc!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/.test(row.datetime_utc)||!dateValid(row.datetime_utc.slice(0,10))||!Number.isFinite(Date.parse(row.datetime_utc))||![1,3,5,7].includes(row.best_of))return null;
  const t=Date.parse(row.datetime_utc),startUtc=new Date(t).toISOString().replace('.000Z','Z'),local=localStamp(t);
  // A schedule feed cannot restart a series with any prior live observation.
  // A verified result publication alone can establish its current state.
  if(old?.status==='final'||old?.status==='live'||old?.lastLiveObservedAt||Array.isArray(old?.lastLiveScore))return old;
  return {...base,startUtc,date:local.slice(0,10),time:local.slice(11,16),sourceDate:null,bestOf:row.best_of,status:t>now?'scheduled':'unknown',aScore:null,bScore:null,currentGame:null,...(old?.startUtc&&old.startUtc!==startUtc?{previousStartUtc:old.startUtc}:old?.previousStartUtc?{previousStartUtc:old.previousStartUtc}:{}),...(old?.lastLiveScore?{lastLiveScore:old.lastLiveScore,lastLiveObservedAt:old.lastLiveObservedAt}:{})};
 }
 if(!dateValid(match[2])||typeof row.live!=='boolean')return null;
 const score=typeof row.score==='string'&&row.score.match(/^([0-4])\s*-\s*([0-4])$/);
 let x=score?Number(score[1]):null,y=score?Number(score[2]):null;
 if(reversed)[x,y]=[y,x];
 const bestOf=old?.bestOf??null,win=bestOf?Math.floor(bestOf/2)+1:null;
 if(!row.live&&(x===null||x===y||(win&&Math.max(x,y)!==win)))return null;
 if(row.live&&x!==null&&win&&Math.max(x,y)>=win)return null;
 // A final revision goes through the permanent, audited import; this browser overlay never regresses a final.
 if(old?.status==='final')return !row.live&&x===old.aScore&&y===old.bScore?old:null;
 // Missing results can turn a live series into unconfirmed. Retain its last
 // published wins as a floor for subsequent live AND final results.
 const floor=old?.status==='live'&&[old.aScore,old.bScore].every(Number.isInteger)?[old.aScore,old.bScore]:old?.lastLiveScore;
 if(Array.isArray(floor)&&floor.length===2&&floor.every(Number.isInteger)&&(x===null||y===null||x<floor[0]||y<floor[1]))return null;
 const status=row.live?'live':'final',checked=new Date(now).toISOString();
 return {...base,startUtc:old?.startUtc??null,date:old?.date??null,time:old?.time??null,sourceDate:match[2],bestOf,status,aScore:x,bScore:y,currentGame:null,
 ...(old?.previousStartUtc?{previousStartUtc:old.previousStartUtc}:{}),
 ...(status==='live'?{liveObservedAt:old?.status==='live'&&old.aScore===x&&old.bScore===y?old.liveObservedAt??checked:checked}:{firstFinalObservedAt:checked})};
}
export function mergeLolNative(packet,feeds,{now=Date.now()}={}){
 const archive=new Set((packet.archivedFinals||[]).map(g=>g.id));
 const records=new Map([...(packet.archivedFinals||[]),...packet.matches].map(g=>[g.id,
  g.status==='live'&&!g.sourcePublishedAt&&packet.sourceResultsModified?{...g,sourcePublishedAt:packet.sourceResultsModified}:g]));
 const out={...packet},quarantineByKind={...(packet.nativeQuarantineByKind||{})};let quarantined=0;
 const supportedByKind=new Map();
 const priorRecords=new Map(records),badIds=new Set(),staged=new Map(),seenByKind=new Map();
 for(const kind of ['upcoming','results']){
  const f=feeds[kind],field=fields[kind],t=Date.parse(f?.modified);
  if(!f||!Number.isFinite(t)||t>now+60000||t<=(Date.parse(packet[field])||-Infinity)||!Array.isArray(f.rows)||!f.rows.length)continue;
  const seen=new Set();seenByKind.set(kind,seen);let supported=0;const before=quarantined;
  for(const row of f.rows){
   const match=identity(row,kind);if(!match){quarantined++;continue}
   const id='trix:'+match[1];
   if(seen.has(id)){badIds.add(id);quarantined++;continue}
   seen.add(id);const old=staged.get(id)??records.get(id);
   if(!LEAGUES.has(String(row.league).toUpperCase())&&!old)continue;
   const next=parse(row,kind,old,now,f.modified);
   if(!next){badIds.add(id);quarantined++;continue}
   supported++;
   if(!old&&kind==='results'&&(next.sourceDate<(packet.collectionStart||localStamp(now-13*86400000).slice(0,10))))continue;
   if(next!==old){staged.set(id,next)}
  }
  supportedByKind.set(kind,supported);quarantineByKind[kind]=quarantined-before;out[field]=f.modified;
 }
 for(const id of badIds)staged.delete(id);
 for(const [id,next] of staged)records.set(id,next);
 // A previously live row missing from a newer result publication is not confirmed finished.
 // Preserve its last score, but remove the active claim. Never infer a final.
 const seenResults=seenByKind.get('results');
 if(seenResults&&!quarantined&&supportedByKind.get('results')>0)for(const [id,old] of priorRecords){
  if(old.status!=='live'||seenResults.has(id)||staged.has(id))continue;
  const next={...old,status:'unconfirmed',aScore:null,bScore:null,currentGame:null,lastLiveScore:[old.aScore,old.bScore],lastLiveObservedAt:old.liveObservedAt??packet.checkedAt};
  delete next.liveObservedAt;records.set(id,next);
 }
 // If BOTH full match feeds are newer and internally clean, a missing
 // upcoming ID is no longer a confirmed fixture. Keep its original date,
 // never assume cancellation, never touch finals, and wait on partial failures.
 const seenUpcoming=seenByKind.get('upcoming');
 if(seenUpcoming&&seenResults&&!quarantined&&supportedByKind.get('upcoming')>0&&supportedByKind.get('results')>0){
  for(const [id,old] of priorRecords){
   if(!['scheduled','unknown'].includes(old.status)||!old.startUtc||seenUpcoming.has(id)||seenResults.has(id)||staged.has(id))continue;
   records.set(id,{...old,status:'unconfirmed',aScore:null,bScore:null,currentGame:null});
  }
 }
 out.matches=[...records.values()].filter(g=>!archive.has(g.id));
 out.archivedFinals=[...records.values()].filter(g=>archive.has(g.id));
 out.nativeUpdated=staged.size;out.nativeQuarantinedIds=[...badIds];out.nativeQuarantineByKind=quarantineByKind;out.nativeQuarantined=Object.values(quarantineByKind).reduce((a,b)=>a+b,0);
 return out;
}
async function readOne(kind,fetcher,now){
 const r=await fetcher(LOL_NATIVE_URLS[kind],{method:'GET',mode:'cors',credentials:'omit',redirect:'error',cache:'default',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
 const t=Date.parse(r.headers.get('last-modified'));
 if(!Number.isFinite(t)||t>now+60000)throw Error('LOL_SOURCE_TIME_INVALID');
 const body=await boundedJson(r,4000000);
 if(!Array.isArray(body?.matches)||!body.matches.length||body.matches.length>2500||body.matches.some(x=>!x||typeof x!=='object'||Array.isArray(x)))throw Error('LOL_SOURCE_INVALID');
 return {rows:body.matches,modified:new Date(t).toISOString().replace('.000Z','Z')};
}
export async function readLolNative(packet,{fetcher=globalThis.fetch,now=Date.now()}={}){
 const kinds=['upcoming','results'],settled=await Promise.allSettled(kinds.map(k=>readOne(k,fetcher,now))),feeds={},availability={};
 kinds.forEach((k,i)=>{availability[k]=settled[i].status==='fulfilled';if(availability[k])feeds[k]=settled[i].value});
 if(!availability.upcoming&&!availability.results)throw Error('LOL_NATIVE_UNAVAILABLE');
 const publicationState={};
 for(const k of kinds){
  const incoming=Date.parse(feeds[k]?.modified),previous=Date.parse(packet[fields[k]]);
  publicationState[k]=!availability[k]?'unavailable':Number.isFinite(previous)&&incoming<previous?'older':incoming===previous?'unchanged':'newer';
  if(publicationState[k]==='older')availability[k]=false;
 }
 if(!availability.upcoming&&!availability.results&&Object.values(publicationState).every(s=>s==='unavailable'))throw Error('LOL_NATIVE_UNAVAILABLE');
 const next=mergeLolNative(packet,feeds,{now});
 // Report publication time separately from the time the browser read it.
 // Preparation uses current, directly observed fixture rows, never persisted rows just because the source is reachable.
 const nativeUpcomingEvidence=[],nativeQuarantinedIds=new Set(next.nativeQuarantinedIds??[]),rowCounts=new Map();
 if(availability.upcoming&&feeds.upcoming){
  for(const row of feeds.upcoming.rows){const m=identity(row,'upcoming');if(m){const id='trix:'+m[1];rowCounts.set(id,(rowCounts.get(id)??0)+1);}}
  const index=new Map(next.matches.map(g=>[g.id,g]));
  for(const row of feeds.upcoming.rows){
   const m=identity(row,'upcoming');if(!m)continue;const id='trix:'+m[1],g=index.get(id);
   if(rowCounts.get(id)!==1){nativeQuarantinedIds.add(id);continue;}
   const observed=parse(row,'upcoming',null,now,feeds.upcoming.modified);
   if(!observed||!g||g.status!=='scheduled'||g.league!==observed.league||g.sourceUrl!==observed.sourceUrl||g.startUtc!==observed.startUtc||g.bestOf!==observed.bestOf||!([norm(g.a),norm(g.b)].includes(norm(observed.a))&&[norm(g.a),norm(g.b)].includes(norm(observed.b)))){nativeQuarantinedIds.add(id);continue;}
   nativeUpcomingEvidence.push({...observed,a:g.a,b:g.b});
  }
 }
 return {...next,nativeCheckedAt:new Date(now).toISOString(),nativeAvailable:availability,nativePublicationState:publicationState,nativePublication:{upcoming:feeds.upcoming?.modified??null,results:feeds.results?.modified??null},nativeUpcomingEvidence,nativeQuarantinedIds:[...nativeQuarantinedIds]};
}

