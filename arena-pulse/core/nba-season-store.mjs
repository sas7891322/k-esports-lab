import {boundedJson} from '../public/nba-feed-core.mjs';
import {MAX_SEASON_BYTES,checkSeason,checkSeasonArchive,emptySeason,restartSeason,activeSeason,mergeSeasonObservations,rollingDateRange,archiveDate} from '../public/nba-season-core.mjs';
import {taipeiDate} from '../public/contract.mjs';
import {collectSeasonPage} from './nba-season-client.mjs';
const ROOT='https://api.github.com/repos/sas7891322/arena-pulse-nba-feed/contents/seasons/';
const sleepDefault=ms=>new Promise(r=>setTimeout(r,ms));
export function seasonStore(token,fetcher=globalThis.fetch){
 if(typeof token!=='string'||!token.trim())throw Error('FEED_WRITE_TOKEN_REQUIRED');
 const req=(path,method='GET',body)=>fetcher(ROOT+path+(method==='GET'?'?ref=main':''),{method,headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},redirect:'error',signal:AbortSignal.timeout(10000),...(body?{body:JSON.stringify(body)}:{})});
 const checkPath=path=>{if(!['progress.json','mirror-progress.json'].includes(path)&&!/^(?:upcoming-)?(19[4-9]\d|20\d\d)\.json$/.test(path))throw Error('INVALID_ARCHIVE_PATH');return path};
 return {
  async read(path){const res=await req(checkPath(path));if(res.status===404)return {sha:null,data:null};const payload=await boundedJson(res,MAX_SEASON_BYTES*2);
   if(payload?.type!=='file'||payload.path!=='seasons/'+path||payload.encoding!=='base64'||!/^[a-f0-9]{40}$/.test(payload.sha??'')||typeof payload.content!=='string')throw Error('ARCHIVE_FILE_INVALID');
   const raw=Buffer.from(payload.content,'base64');if(raw.length>MAX_SEASON_BYTES)throw Error('ARCHIVE_TOO_LARGE');
   return {sha:payload.sha,data:JSON.parse(raw.toString('utf8'))};
  },
  async write(path,data,sha){checkPath(path);const bytes=Buffer.from(JSON.stringify(data)+'\n');if(bytes.length>MAX_SEASON_BYTES)throw Error('ARCHIVE_TOO_LARGE');
   const res=await req(path,'PUT',{message:'Update NBA season archive '+path,content:bytes.toString('base64'),...(sha?{sha}:{}),branch:'main'});
   if(!res.ok)throw Error('ARCHIVE_WRITE_FAILED');
   const p=await boundedJson(res,MAX_SEASON_BYTES*2);if(p?.content?.path!=='seasons/'+path||!/^[a-f0-9]{40}$/.test(p.commit?.sha??''))throw Error('ARCHIVE_RECEIPT_INVALID');return p.commit.sha;
  }
 };
}
// Only the recent 14 Taiwan dates, today, and the next 30 days are
// auto-imported. Preserve all existing files, results, and prior scan records.
// A migration reset changes the scan cursor only; it never deletes a game.
export async function syncSeasonArchive({key,confirmedFree=false,store,clock=Date.now,sleep=sleepDefault,fetcher=globalThis.fetch,pages=2,onCheckpoint=()=>{},previousRequestAt=null,resetWindow=false}={}){
 if(confirmedFree!==true||typeof key!=='string'||!key.trim())throw Error('FREE_PLAN_AND_KEY_REQUIRED');
 if(![1,2].includes(pages))throw Error('INVALID_PAGE_BUDGET');
 const began=clock(),season=activeSeason(new Date(began)),now=()=>new Date(clock()).toISOString(),path='upcoming-'+season+'.json';
 let entry=await store.read(path),archive=entry.data?checkSeasonArchive(entry.data,{now:clock()}):emptySeason(season,now());
 if(archive.season!==season)throw Error('ARCHIVE_SEASON_MISMATCH');
 const kind='recent-14-future-30';
 const windowReceipt=()=>{
  const {startDate,endDate}=rollingDateRange(taipeiDate(new Date(archive.scanStartedAt)));
  return {windowStart:startDate,windowEnd:endDate,windowGames:archive.games.filter(g=>archiveDate(g)>=startDate&&archiveDate(g)<=endDate).length,nextScanAt:archive.complete?new Date(Date.parse(archive.scanStartedAt)+24*3600000).toISOString():null};
 };
 if(resetWindow&&entry.data)archive=restartSeason({...archive,cursor:null,seenCursors:[],complete:true},now());
 else if(archive.complete){
  if(clock()-Date.parse(archive.scanStartedAt)<24*3600000)return {state:'archive-up-to-date',season,kind,requests:0,games:archive.games.length,conflicts:archive.conflicts.length,cursor:archive.cursor,complete:true,...windowReceipt()};
  archive=restartSeason(archive,now());
 }
 if(previousRequestAt!==null&&(!Number.isSafeInteger(previousRequestAt)||previousRequestAt>began||previousRequestAt<0))throw Error('INVALID_PREVIOUS_REQUEST');
 let requests=0,lastStart=previousRequestAt??began,commit=null;
 while(!archive.complete&&requests<pages){
  const wait=Math.max(0,15000-(clock()-lastStart));if(wait)await sleep(wait);
  if(clock()-lastStart<15000)throw Error('FREE_INTERVAL_NOT_MET');
  lastStart=clock();requests++;
  archive=await collectSeasonPage({archive,key,confirmedFree,clock,fetcher,upcoming:true});
  commit=await store.write(path,archive,entry.sha);
  onCheckpoint({season,kind,requests,games:archive.games.length,conflicts:archive.conflicts.length,cursor:archive.cursor,complete:archive.complete,observedAt:archive.updatedAt,commit});
  if(!archive.complete&&requests<pages){
   entry=await store.read(path);
   if(!entry.sha||!entry.data)throw Error('ARCHIVE_CHECKPOINT_UNAVAILABLE');
   const saved=checkSeasonArchive(entry.data,{now:clock()});
   if(JSON.stringify(saved)!==JSON.stringify(archive))throw Error('ARCHIVE_CHECKPOINT_CHANGED');
  }
 }
 return {state:archive.complete?'scan-complete':'checkpoint',season,kind,requests,games:archive.games.length,conflicts:archive.conflicts.length,cursor:archive.cursor,complete:archive.complete,commit,...windowReceipt()};
}

// Persist the same daily Games response, no extra provider request or cursor change.
export async function persistDailySeasonRows({store,rows,observedAt,now=Date.now()}){
 const groups=new Map();
 for(const g of rows){checkSeason(g.season);if(!groups.has(g.season))groups.set(g.season,[]);groups.get(g.season).push(g)}
 const receipts=[];
 for(const [season,games] of groups){
  const path=season+'.json',entry=await store.read(path);
  const a=entry.data?checkSeasonArchive(entry.data,{now}):emptySeason(season,observedAt);
  if(a.season!==season)throw Error('ARCHIVE_SEASON_MISMATCH');
  if(a.updatedAt>observedAt)throw Error('STALE_SEASON_OBSERVATION');
  const next=mergeSeasonObservations(a,games,observedAt,{now});
  const commit=await store.write(path,next,entry.sha);
  receipts.push({season,observations:games.length,final:games.filter(g=>g.status==='final').length,games:next.games.length,conflicts:next.conflicts.length,cursor:next.cursor,commit});
 }
 return receipts;
}
