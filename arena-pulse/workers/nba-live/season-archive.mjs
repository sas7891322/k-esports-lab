// Existing SQLite Durable Object only. No new namespace, credentials, API
// or public-triggered writes. Import the public GitHub baseline once per key.
import {boundedJson} from '../../public/nba-feed-core.mjs';
import {MAX_SEASON_BYTES,SEASON_ROOT,checkSeason,checkSeasonArchive} from '../../public/nba-season-core.mjs';
const KEY='archive-v1:';
const pathPattern=/^(?:upcoming-)?(19[4-9]\d|20\d\d)\.json$/;
function validate(path,data,now){
 if(path==='progress.json'){
  if(data?.schema!=='arena-pulse-nba-season-progress-v1'||Object.keys(data).length!==2)throw Error('INVALID_ARCHIVE_PROGRESS');
  checkSeason(data.nextHistorical);return data;
 }
 const match=path.match(pathPattern);if(!match)throw Error('INVALID_ARCHIVE_PATH');
 if(checkSeason(Number(match[1]))!==checkSeasonArchive(data,{now}).season)throw Error('ARCHIVE_SEASON_MISMATCH');
 return data;
}
export const archivePath=path=>{
 const match=/^\/seasons\/((?:upcoming-)?(?:19[4-9]\d|20\d\d)\.json)$/.exec(path);
 if(!match)return null;
 try{checkSeason(Number(match[1].match(pathPattern)[1]));return match[1]}catch{return null}
};
const checkPath=p=>{if(p!=='progress.json'&&!pathPattern.test(p))throw Error('INVALID_ARCHIVE_PATH');return p};
const checkSize=data=>{if(new TextEncoder().encode(JSON.stringify(data)).byteLength>MAX_SEASON_BYTES)throw Error('ARCHIVE_TOO_LARGE');return data};
export function durableSeasonStore(storage,{fetcher=globalThis.fetch,clock=Date.now}={}){
 return {
  async read(path){
   checkPath(path);
   const old=await storage.get(KEY+path);
   if(old)return {sha:old.rev,data:validate(path,old.data,clock())};
   const res=await fetcher(SEASON_ROOT+path,{method:'GET',credentials:'omit',redirect:'error',cache:'no-cache',signal:AbortSignal.timeout(10000)});
   if(res.status===404)return {sha:null,data:null};
   const data=checkSize(validate(path,await boundedJson(res,MAX_SEASON_BYTES),clock()));
   const entry={rev:'seed-v1',data};await storage.put(KEY+path,entry);
   return {sha:entry.rev,data:entry.data};
  },
  async write(path,data,sha){
   checkPath(path);checkSize(validate(path,data,clock()));
   const current=await storage.get(KEY+path);
   if((current?.rev??null)!==sha)throw Error('ARCHIVE_CHECKPOINT_CHANGED');
   const rev=crypto.randomUUID();await storage.put(KEY+path,{rev,data});return rev;
  }
 };
}
// Public GET: stored validated data only. Never fetch GitHub/provider on demand.
export async function readStoredSeason(storage,path,clock=Date.now){
 const entry=await storage.get(KEY+checkPath(path));
 return entry?checkSize(validate(path,entry.data,clock())):null;
}
