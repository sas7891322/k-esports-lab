// Source archive, intentionally separate from the independently reviewed settlement ledger.
import {taipeiDate,taipeiTime,validateDate,eventStatuses} from './contract.mjs';
import {nbaTeams,nbaTeamName} from './nba-teams.mjs';
import {boundedJson} from './nba-feed-core.mjs';
import {NBA_RAPID_FEED_URL} from './nba-live-config.mjs';
export const FIRST_SEASON=1946, MAX_SEASON_BYTES=900000;
export const SEASON_ROOT='https://raw.githubusercontent.com/sas7891322/arena-pulse-nba-feed/main/seasons/';
export const activeSeason=(now=new Date())=>{const d=taipeiDate(now);return Number(d.slice(0,4))-(Number(d.slice(5,7))<9?1:0)};
const stamp=s=>typeof s==='string'&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const safeInt=n=>Number.isSafeInteger(n)&&n>0;
const score=n=>n===null||(Number.isSafeInteger(n)&&n>=0&&n<=500);
const keys=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const safeName=n=>typeof n==='string'&&n.trim()===n&&n.length>0&&n.length<=120&&!/[<>\u0000-\u001f]/.test(n);
export function checkSeason(season){if(!Number.isInteger(season)||season<FIRST_SEASON||season>2099)throw Error('INVALID_SEASON');return season}
export function seasonUrl(season,upcoming=false){return SEASON_ROOT+(upcoming?'upcoming-':'')+checkSeason(season)+'.json'}
export const NBA_ARCHIVE_SCOPE='recent-14-future-30-v1',NBA_HISTORY_DAYS=14,NBA_FUTURE_DAYS=30;
export function rollingDateRange(today=taipeiDate()){
 validateDate(today);
 const shift=n=>{const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
 return {startDate:shift(-NBA_HISTORY_DAYS),endDate:shift(NBA_FUTURE_DAYS)};
}
export function upcomingWindow(scanStartedAt){
 if(!stamp(scanStartedAt))throw Error('INVALID_WINDOW');
 const range=rollingDateRange(taipeiDate(new Date(scanStartedAt)));
 // Provider calendar may be a day behind Taiwan. Fetch one boundary day,
 // then restrict normalized observations to the requested Taiwan dates.
 const d=new Date(range.startDate+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-1);
 return {startDate:d.toISOString().slice(0,10),endDate:range.endDate};
}
export function teamLabel(team){
 const name=nbaTeamName(team.name),known=nbaTeams.find(t=>t.zhTW===name);
 return {name,known:!!known,abbreviation:known?.abbreviation??null};
}
export function archiveDate(row){return row.startAt?taipeiDate(new Date(row.startAt)):row.sourceDate}
export function archiveTime(row){return row.startAt?taipeiTime(new Date(row.startAt)):null}
const teamOk=t=>keys(t,['id','name'])&&safeInt(t.id)&&safeName(t.name);
export function checkGame(r,season,now=Date.now()){
 if(!keys(r,['id','season','sourceDate','startAt','home','away','status','homeScore','awayScore','stage','period','clock','observedAt'])||
 !safeInt(r.id)||r.season!==season||!teamOk(r.home)||!teamOk(r.away)||r.home.id===r.away.id||
 !eventStatuses.includes(r.status)||!score(r.homeScore)||!score(r.awayScore)||!['例行賽','季後賽','附加賽','NBA 盃','季前賽','賽事類型未確認'].includes(r.stage)||
 !(r.period===null||(Number.isInteger(r.period)&&r.period>=0&&r.period<=20))||
 !(r.clock===null||(r.status==='live'&&r.period>0&&/^\d{1,2}:[0-5]\d(?:\.\d{1,2})?$/.test(r.clock)&&r.clock.split(':').reduce((n,v)=>n*60+Number(v),0)<=(r.period>4?300:720)))||
 !stamp(r.observedAt)||Date.parse(r.observedAt)>now+120000||
 !(r.startAt===null||stamp(r.startAt)))throw Error('INVALID_SEASON_GAME');
 validateDate(r.sourceDate);
 if(Number(r.sourceDate.slice(0,4))<season||Number(r.sourceDate.slice(0,4))>season+1)throw Error('GAME_OUTSIDE_SEASON');
 if(r.startAt&&Math.abs(Date.parse(r.startAt)-Date.parse(r.sourceDate+'T00:00:00Z'))>2*86400000)throw Error('INVALID_GAME_DATE');
 if(r.status==='scheduled'&&(r.homeScore!==null||r.awayScore!==null))throw Error('SCHEDULED_SCORE');
 if(r.status==='final'&&(r.homeScore===null||r.awayScore===null||r.homeScore===r.awayScore||r.startAt&&r.startAt>r.observedAt))throw Error('INVALID_FINAL');
 return r;
}
export function emptySeason(season,observedAt){return {schema:'arena-pulse-nba-season-v1',source:'BALLDONTLIE',season:checkSeason(season),scanStartedAt:observedAt,updatedAt:observedAt,cursor:null,seenCursors:[],complete:false,games:[],conflicts:[]}}
export function checkSeasonArchive(a,{now=Date.now()}={}){
 if(!keys(a,['schema','source','season','scanStartedAt','updatedAt','cursor','seenCursors','complete','games','conflicts'])||a.schema!=='arena-pulse-nba-season-v1'||a.source!=='BALLDONTLIE'||!stamp(a.scanStartedAt)||!stamp(a.updatedAt)||a.scanStartedAt>a.updatedAt||Date.parse(a.updatedAt)>now+120000||typeof a.complete!=='boolean'||!(a.cursor===null||safeInt(a.cursor))||a.complete&&a.cursor!==null||
 !Array.isArray(a.seenCursors)||a.seenCursors.length>100||a.seenCursors.some(x=>!safeInt(x))||new Set(a.seenCursors).size!==a.seenCursors.length||a.cursor!==null&&a.seenCursors.includes(a.cursor)||!Array.isArray(a.games)||a.games.length>5000||!Array.isArray(a.conflicts)||a.conflicts.length>5000)throw Error('INVALID_SEASON_ARCHIVE');
 checkSeason(a.season);const ids=new Set();
 for(const g of a.games){checkGame(g,a.season,now);if(ids.has(g.id)||g.observedAt>a.updatedAt)throw Error('DUPLICATE_OR_FUTURE_GAME');ids.add(g.id)}
 const conflicts=new Set();for(const g of a.conflicts){checkGame(g,a.season,now);if(!ids.has(g.id)||conflicts.has(g.id)||g.observedAt>a.updatedAt)throw Error('INVALID_CONFLICT');conflicts.add(g.id)}
 return a;
}
const identity=(a,b)=>a.home.id===b.home.id&&a.away.id===b.away.id;
const result=(a,b)=>a.status===b.status&&a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
const regresses=(old,g)=>!identity(old,g)||old.status==='final'&&(!result(old,g)||old.startAt!==g.startAt)||old.status==='live'&&(['scheduled','unknown'].includes(g.status)||['live','final'].includes(g.status)&&((old.homeScore!==null&&g.homeScore!==null&&g.homeScore<old.homeScore)||(old.awayScore!==null&&g.awayScore!==null&&g.awayScore<old.awayScore)||(g.status==='live'&&old.period!==null&&g.period!==null&&g.period<old.period)));
// Merge observations without moving the independent season scan cursor.
export function mergeSeasonObservations(archive,games,observedAt,{now=Date.now()}={}){
 const a=checkSeasonArchive(archive,{now});
 if(!stamp(observedAt)||observedAt<a.updatedAt||!Array.isArray(games)||games.length>100)throw Error('INVALID_SEASON_OBSERVATION');
 const map=new Map(a.games.map(g=>[g.id,g])), conflicts=new Map(a.conflicts.map(g=>[g.id,g])), pageIds=new Set();
 for(const incoming of games){
  const g=checkGame(incoming,a.season,now);if(g.observedAt!==observedAt||pageIds.has(g.id))throw Error('INVALID_PAGE_GAME');pageIds.add(g.id);
  const old=map.get(g.id);
  if(old&&regresses(old,g)){
   conflicts.set(g.id,g);continue; // retain candidate for correction review
  }
  if(old&&old.observedAt>g.observedAt)continue;
  map.set(g.id,g);
 }
 return checkSeasonArchive({...a,updatedAt:observedAt,games:[...map.values()].sort((x,y)=>archiveDate(x).localeCompare(archiveDate(y))||x.id-y.id),conflicts:[...conflicts.values()]},{now});
}
export function applySeasonPage(archive,page,{now=Date.now()}={}){
 const a=checkSeasonArchive(archive,{now});
 if(a.complete||page.cursor!==a.cursor||!(page.nextCursor===null||safeInt(page.nextCursor))||page.nextCursor!==null&&(page.nextCursor===a.cursor||a.seenCursors.includes(page.nextCursor)))throw Error('INVALID_SEASON_PAGE');
 const merged=mergeSeasonObservations(a,page.games,page.observedAt,{now});
 return checkSeasonArchive({...merged,cursor:page.nextCursor,seenCursors:[...a.seenCursors,...(a.cursor===null?[]:[a.cursor])],complete:page.nextCursor===null},{now});
}
export function restartSeason(a,now){checkSeasonArchive(a,{now:Date.parse(now)});if(!a.complete)throw Error('SCAN_INCOMPLETE');return {...a,scanStartedAt:now,updatedAt:now,cursor:null,seenCursors:[],complete:false}}
export function filterSeason(a,{date='',mode='all',today=taipeiDate(),team='',status='all'}={}){
 if(date)validateDate(date);if(!['all','past','recent','future'].includes(mode)||!['all',...eventStatuses].includes(status)||team!==''&&!/^\d{1,15}$/.test(String(team)))throw Error('INVALID_FILTER');
 const recentStart=rollingDateRange(today).startDate;
 return a.games.filter(r=>(!date||archiveDate(r)===date)&&(mode==='all'||(mode==='past'?archiveDate(r)<today:mode==='recent'?archiveDate(r)>=recentStart&&archiveDate(r)<today:archiveDate(r)>=today))&&(status==='all'||r.status===status)&&(!team||String(r.home.id)===String(team)||String(r.away.id)===String(team))).sort((a,b)=>mode==='past'?archiveDate(b).localeCompare(archiveDate(a))||a.id-b.id:archiveDate(a).localeCompare(archiveDate(b))||a.id-b.id);
}

export async function fetchSeason(season,{fetcher=globalThis.fetch,now=Date.now(),upcoming=false}={}){
 const res=await fetcher(seasonUrl(season,upcoming),{credentials:'omit',mode:'cors',cache:'no-cache',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
 if(res.status===404)return null;
 const a=checkSeasonArchive(await boundedJson(res,MAX_SEASON_BYTES),{now});if(a.season!==season)throw Error('SEASON_MISMATCH');return a;
}

// Read-only view; the full-season cursor and rolling-window cursor are separate.
export function combineSeasonViews(full,upcoming){
 if(!full&&!upcoming)return null;
 if(full&&upcoming&&full.season!==upcoming.season)throw Error('SEASON_MISMATCH');
 const base=full??emptySeason(upcoming.season,upcoming.updatedAt);
 if(!upcoming)return base;
 const map=new Map(base.games.map(g=>[g.id,g])),conflicts=new Map([...base.conflicts,...upcoming.conflicts].map(g=>[g.id,g]));
 for(const g of upcoming.games){const old=map.get(g.id);if(old&&old.observedAt>g.observedAt)continue;if(old&&regresses(old,g)){conflicts.set(g.id,g);continue}if(!old||old.observedAt<g.observedAt)map.set(g.id,g)}
 return {...base,updatedAt:[base.updatedAt,upcoming.updatedAt].sort().at(-1),games:[...map.values()],conflicts:[...conflicts.values()]};
}

// A validated archive can only advance. Keep prior records (especially finals)
// if a newer-looking source is incomplete or regresses individual observations.
export function canAdvanceSeason(prior,incoming,{now=Date.now()}={}){
 const a=checkSeasonArchive(incoming,{now});
 if(!prior)return true;
 const p=checkSeasonArchive(prior,{now});
 if(p.season!==a.season||p.updatedAt>a.updatedAt)return false;
 const ids=new Map(a.games.map(g=>[g.id,g]));
 return p.games.every(g=>{const n=ids.get(g.id);return !!n&&n.observedAt>=g.observedAt&&!regresses(g,n)});
}
const failure=e=>e?.name==='AbortError'||e?.name==='TimeoutError'?'連線逾時':e?.name==='TypeError'?'連線失敗':e?.message==='FEED_TOO_LARGE'?'資料超出限制':'資料格式或讀取待核對';
const workerRoot=NBA_RAPID_FEED_URL.replace(/nba-scores\.json$/,'seasons/');
export const SEASON_REFRESH_MS=300000;
export function seasonWorkerUrl(season,upcoming=false){
 const y=checkSeason(season);
 if(!/^https:\/\/arena-pulse-nba-live\.[a-z0-9][a-z0-9-]*\.workers\.dev\/seasons\/$/.test(workerRoot))throw Error('ARCHIVE_WORKER_DISABLED');
 return workerRoot+(upcoming?'upcoming-':'')+y+'.json';
}
// Public JSON only: exactly the same CORS and cache options as the proven
// scoreboard reader. Explicit provenance and bounded diagnostics, no secrets.
export async function readSeasonSource(season,{fetcher=globalThis.fetch,now=Date.now(),upcoming=false,previous=null}={}){
 seasonUrl(season,upcoming);
 let primaryIssue=null,backupIssue=null,primaryAbsent=false,backupAbsent=false;
 const tryRead=async url=>{
  const res=await fetcher(url,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
  if(res.status===404)return null;
  const a=checkSeasonArchive(await boundedJson(res,MAX_SEASON_BYTES),{now});
  if(a.season!==season)throw Error('SEASON_MISMATCH');
  return a;
 };
 try{
  const archive=await tryRead(seasonWorkerUrl(season,upcoming));
  if(archive){if(canAdvanceSeason(previous?.archive,archive,{now}))return {archive,source:'worker',primaryIssue:null};primaryIssue='來源較舊或缺少已保存紀錄'}
  else{primaryAbsent=true;primaryIssue='尚未匯入此資料檔'}
 }catch(e){primaryIssue=failure(e)}
 try{
  const archive=await tryRead(seasonUrl(season,upcoming));
  if(archive){if(canAdvanceSeason(previous?.archive,archive,{now}))return {archive,source:'github',primaryIssue};backupIssue='備援資料較舊或不完整'}
  else{backupAbsent=true;backupIssue='尚無備援檔'}
 }catch(e){backupIssue=failure(e)}
 if(previous?.archive)return {...previous,source:'retained',primaryIssue,backupIssue};
 return {archive:null,source:primaryAbsent&&backupAbsent?'missing':'unavailable',primaryIssue,backupIssue};
}
export async function fetchSeasonView(season,options={}){
 const result=await readSeasonSource(season,options);
 if(result.source==='unavailable')throw Error('SEASON_READ_UNAVAILABLE');
 return result.archive;
}
export function seasonSourceLabel(read){
 if(!read)return '尚未讀取';
 if(read.source==='worker')return 'Cloudflare 資料庫';
 if(read.source==='github')return 'GitHub 備援（主要來源：'+(read.primaryIssue??'待更新')+'）';
 if(read.source==='retained')return '保留上次有效資料（'+(read.primaryIssue??'來源待更新')+'）';
 if(read.source==='missing')return '尚未匯入';
 return '資料暫時無法讀取';
}

// Public operational receipt only; no scheduled job is started by reading it.
export const ARCHIVE_HEALTH_URL=NBA_RAPID_FEED_URL.replace(/nba-scores\.json$/,'nba-archive-status.json');
export async function readArchiveHealth({fetcher=globalThis.fetch,now=Date.now()}={}){
 try{
  seasonWorkerUrl(FIRST_SEASON);
  const r=await fetcher(ARCHIVE_HEALTH_URL,{method:'GET',mode:'cors',credentials:'omit',redirect:'error',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
  const d=await boundedJson(r,16384);
  const isStamp=v=>v===null||stamp(v)&&Date.parse(v)<=now+120000;
  if(d?.schema!=='arena-pulse-nba-archive-status-v1'||d.enabled!==true||!Number.isInteger(d.attempts)||d.attempts<0||d.attempts>36||!isStamp(d.lastAttemptAt)||!isStamp(d.lastFinalSavedAt))return null;
  const g=d.lastResult;
  let lastResult=null;
  if(g&&['checkpoint','scan-complete','archive-up-to-date','stopped'].includes(g.state)&&isStamp(g.observedAt)){
   const season=Number.isInteger(g.season)&&g.season>=FIRST_SEASON&&g.season<=2099?g.season:null;
   const validDay=d=>{try{return validateDate(d)===d}catch{return false}};
   lastResult={state:g.state,season,windowGames:Number.isInteger(g.windowGames)&&g.windowGames>=0&&g.windowGames<=5000?g.windowGames:null,windowStart:validDay(g.windowStart)?g.windowStart:null,windowEnd:validDay(g.windowEnd)?g.windowEnd:null,games:Number.isInteger(g.games)&&g.games>=0&&g.games<=5000?g.games:null,kind:['recent-14-future-30','upcoming-30d','full-season'].includes(g.kind)?g.kind:null,observedAt:g.observedAt};
  }
  return {scope:d.scope===NBA_ARCHIVE_SCOPE?NBA_ARCHIVE_SCOPE:null,attempts:d.attempts,lastAttemptAt:d.lastAttemptAt,lastResult,lastFinalSavedAt:d.lastFinalSavedAt,finalSavePending:d.finalSaveError!==null,nextEligibleAt:stamp(d.nextEligibleAt)?d.nextEligibleAt:null};
 }catch{return null}
}
