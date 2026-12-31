// Best-effort backup. The Worker is authoritative for its source observations;
// this job makes ZERO provider requests and uses the existing public repo token.
import {boundedJson,checkFeed,MAX_FEED_BYTES} from '../public/nba-feed-core.mjs';
import {activeSeason,checkSeasonArchive,canAdvanceSeason,MAX_SEASON_BYTES} from '../public/nba-season-core.mjs';
import {NBA_RAPID_FEED_URL} from '../public/nba-live-config.mjs';
import {publishWorkerFeed} from './nba-feed-publisher.mjs';
import {seasonStore} from './nba-season-store.mjs';
const ROOT=NBA_RAPID_FEED_URL.replace(/nba-scores\.json$/,'');
async function read(path,limit,fetcher){
 const res=await fetcher(ROOT+path,{method:'GET',credentials:'omit',redirect:'error',cache:'no-cache',signal:AbortSignal.timeout(10000)});
 if(res.status===404)return null;
 return boundedJson(res,limit);
}
export function validateMirrorSeason(old,incoming,now){
 const a=checkSeasonArchive(incoming,{now});
 if(!old)return a;
 const prior=checkSeasonArchive(old,{now});
 if(prior.season!==a.season)throw Error('ARCHIVE_SEASON_MISMATCH');
 if(prior.updatedAt===a.updatedAt&&JSON.stringify(prior)!==JSON.stringify(a))throw Error('MIRROR_ARCHIVE_SAME_TIME_CONFLICT');
 if(prior.updatedAt>=a.updatedAt)return null;
 if(!canAdvanceSeason(prior,a,{now}))throw Error('MIRROR_ARCHIVE_REGRESSION');
 const byId=new Map(a.games.map(g=>[g.id,g]));
 for(const g of prior.games){
  const next=byId.get(g.id);
  if(!next||next.home.id!==g.home.id||next.away.id!==g.away.id||next.observedAt<g.observedAt||g.status==='final'&&(next.status!=='final'||g.homeScore!==next.homeScore||g.awayScore!==next.awayScore||g.startAt!==next.startAt))throw Error('MIRROR_ARCHIVE_REGRESSION');
 }
 return a;
}
export async function mirrorWorker({token,baseline,reviewed,fetcher=globalThis.fetch,now=Date.now()}){
 if(typeof token!=='string'||!token.trim())throw Error('FEED_WRITE_TOKEN_REQUIRED');
 const raw=await read('nba-scores.json',MAX_FEED_BYTES,fetcher);
 if(!raw)throw Error('WORKER_FEED_UNAVAILABLE');
 const feed=checkFeed(raw,{now});
 // A stale Worker remains available for source finals. Do not turn an older
 // snapshot into a new observation. Mirroring must never call BDL.
 let board;
 try{board=await publishWorkerFeed({feed,token,baseline,reviewed,fetcher,now})}catch(e){board={state:'held',reason:e?.message==='STALE_SNAPSHOT'?'STALE_SNAPSHOT':'MIRROR_WRITE_OR_VALIDATION'};}
 const current=activeSeason(new Date(now)),paths=[current+'.json','upcoming-'+current+'.json'];
 const store=seasonStore(token,fetcher),archives=[],processed=new Map();
 async function mirrorOne(path){
  if(processed.has(path))return processed.get(path);
  let receipt,complete=false;
  try{
   const incoming=await read('seasons/'+path,MAX_SEASON_BYTES,fetcher);
   if(!incoming)receipt={path,state:'not-seeded'};
   else{
    if(incoming.season!==Number(path.match(/\d{4}/)?.[0]))throw Error('ARCHIVE_SEASON_MISMATCH');
    const previous=await store.read(path),data=validateMirrorSeason(previous.data,incoming,now);
    if(data){
     await store.write(path,data,previous.sha);
     complete=data.complete;
     receipt={path,state:'mirrored',games:data.games.length,cursor:data.cursor,complete:data.complete};
    }else{
     // A skipped write proves a complete backup only after checking that the
     // existing file contains every validated record in the complete source.
     complete=incoming.complete&&previous.data.complete&&canAdvanceSeason(incoming,previous.data,{now});
     receipt={path,state:'unchanged-or-older'};
    }
   }
  }catch{receipt={path,state:'held'}}
  archives.push(receipt);
  processed.set(path,complete);
  return complete;
 }
 for(const path of paths)await mirrorOne(path);
 // Preserve already saved historical files; stop walking the old historical
 // pointer. Only the current season's existing final ledger and rolling window.
 return {board,archives,historyBackup:{state:'paused-by-scope'}};
}
