// Read the already-deployed public snapshots; no provider keys, writes or new jobs.
import {selectMatches,nbaDataState,nbaSeasonForDate} from './model.mjs';
import {acceptNbaFeed,acceptNbaSeason} from './model.mjs';
import {readBoardFeed,BOARD_POLL_MS,applyNbaBoardRead} from './nba-rapid-feed.mjs';
import {readSeasonSource,combineSeasonViews,activeSeason,SEASON_REFRESH_MS} from './nba-season-core.mjs';
import {footballBoardGames,readFootballBoard,validFootballDate,FOOTBALL_WORKER_PERIOD,acceptFootballBoard} from './football-worker-feed.mjs';
import {baseballSourcePacket} from './baseball-source-data.mjs';
import {cpblSourcePacket} from './baseball-cpbl-source-data.mjs';
import {withCpblAnnouncements} from './cpbl-announced.mjs';
import {withMlbAnnouncements} from './mlb-announced.mjs';
import {assertBaseballPacket} from './baseball-source.mjs';
import {assertCpblPacket} from './baseball-cpbl-source.mjs';
import {readMlbFeed,readMlbDay,readMlbMonth,mergeMlbRows,mlbFutureMonths,MLB_BROWSER_MS,MLB_MONTH_REFRESH_MS,mlbMonthStatus} from './baseball-live-core.mjs';
import {lolSeriesSnapshot} from './lol-series-data.mjs';
import {withLolSecondary} from './lol-secondary-core.mjs';
import {withLolFinalResults} from './lol-secondary-results-core.mjs';
import {lolHistorySnapshot} from './lol-source-data.mjs';
const lolMaps=[...lolHistorySnapshot.games,...(lolHistorySnapshot.archivedGames||[])];
import {readLolNative,LOL_NATIVE_POLL_MS} from './lol-native-feed.mjs';
import {taipeiDate} from './contract.mjs';
import {dateShift,nbaBoardRow,footballBoardRow,baseballBoardRow,lolBoardRows} from './scoreboard-core.mjs';
const stamp=t=>Number.isFinite(Date.parse(t))?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(new Date(t)):'未提供';
export function createScoreboardData({observations=new Map(),secondary=new Map(),holds=new Map(),liga=new Map(),saveNba=()=>{},saveFootball=()=>{}}={}){
 let mlb=[],cpbl=[],lastFallback=-Infinity,lolPacket=lolSeriesSnapshot;
 try{mlb=assertBaseballPacket(baseballSourcePacket).games}catch{}
 try{cpbl=assertCpblPacket(cpblSourcePacket).games}catch{}
 const attempts=new Map(),pending=new Set(),messages=new Map(),seasonCache=new Map(),listeners=new Set();
 const tell=()=>{for(const cb of listeners)cb()};
 function job(key,ms,work){const now=Date.now();if(pending.has(key)||now-(attempts.get(key)??-Infinity)<ms)return;attempts.set(key,now);pending.add(key);
  Promise.resolve().then(work).catch(()=>messages.set(key,'同步暫未取得・保留上次有效資料')).finally(()=>{pending.delete(key);tell()});
 }
 const mergeMlb=rows=>{mlb=mergeMlbRows(mlb,rows).rows};
 function refresh(s){
  const today=taipeiDate(),chosen=x=>s.sport==='all'||s.sport===x;
  if(chosen('lol')&&!globalThis.document?.hidden)job('lol',LOL_NATIVE_POLL_MS,async()=>{lolPacket=await readLolNative(lolPacket);messages.set('lol',(Object.values(lolPacket.nativePublicationState||{}).includes('older')?'來源快照較舊，保留較新資料':!lolPacket.nativeAvailable.upcoming||!lolPacket.nativeAvailable.results||lolPacket.nativeQuarantined?'部分來源待更新／異常資料已隔離':'原生來源已讀取')+' · '+stamp(lolPacket.nativeCheckedAt)+'（台灣）；比分來源發布 '+stamp(lolPacket.sourceResultsModified)+'（台灣，通常每日，非即時）')});
  if(chosen('basketball')){
   job('nba',BOARD_POLL_MS,async()=>{const r=await readBoardFeed({lastFallback,onFallback:t=>lastFallback=t});const merged=applyNbaBoardRead(r,acceptNbaFeed);if(!merged.accepted)throw Error('NO_VALID_PACKET');
    if(merged.changed)saveNba();messages.set('nba',(merged.usedBackup?'快速來源待更新／有效備援':r.mode==='rapid'?'快速比分取樣':r.mode==='rapid-idle'?'非賽中取樣':r.mode==='archive'?'公開備援檔':r.mode==='fallback'?'快速來源待更新／有效備援':'快速來源逾時／保留有效資料')+' · '+stamp(merged.accepted.observedAt)+'（台灣）'+(r.partialFallback?(merged.recoveredRows?' · '+merged.recoveredRows+' 場透過公開備援補正':' · 單場待更新，已嘗試公開備援'):'') )});
   const season=nbaSeasonForDate(s.date);
   if(season>=1946&&season<=activeSeason())job('nba-'+season,SEASON_REFRESH_MS,async()=>{const prior=seasonCache.get(season);
    const [full,upcoming]=await Promise.all([readSeasonSource(season,{previous:prior?.full}),season===activeSeason()?readSeasonSource(season,{upcoming:true,previous:prior?.upcoming}):null]);
    const a=combineSeasonViews(full?.archive,upcoming?.archive);if(!a)throw Error('NO_ARCHIVE');acceptNbaSeason(a);seasonCache.set(season,{full,upcoming});const retained=[full,upcoming].some(x=>x&&['retained','missing','unavailable'].includes(x.source));messages.set('nba-'+season,(retained?'部分賽季來源待更新／保留有效資料 ':'賽季資料 ')+stamp(a.updatedAt)+'（可能未完整）')});
  }
  if(chosen('football')&&validFootballDate(s.date))job('football-'+s.date,FOOTBALL_WORKER_PERIOD,async()=>{const p=await readFootballBoard(s.date);
   const merged=acceptFootballBoard(p,observations,secondary,holds,liga);saveFootball();
   messages.set('football-'+s.date,(merged.conflicts?'完賽異動待核對 · ':'')+(p.state==='ok'||p.state==='idle'?'同步服務已讀取':'部分來源待更新')+' · '+stamp(p.lastPollAt)+'（台灣）')});
  if(chosen('baseball')&&s.league!=='CPBL'){
   job('mlb',MLB_BROWSER_MS,async()=>{const p=await readMlbFeed();mergeMlb(p.games);messages.set('mlb',(p.state==='partial'||p.state==='upstream_backoff'?'部分來源待更新':'同步服務已讀取')+' · '+stamp(p.observedAt)+'（台灣）')});
   if(s.date<dateShift(today,-14)&&s.date>='2000-01-01')job('mlb-day-'+s.date,SEASON_REFRESH_MS,async()=>{const p=await readMlbDay(s.date);if(!p)throw Error('NO_DAY');mergeMlb(p.games);messages.set('mlb-day-'+s.date,'已讀取所選日保存資料')});
   const month=s.date.slice(0,7);if(s.date>dateShift(today,30)&&mlbFutureMonths().includes(month))job('mlb-month-'+month,MLB_MONTH_REFRESH_MS,async()=>{const p=await readMlbMonth(month);if(!p)throw Error('NO_MONTH');mergeMlb(p.games);messages.set('mlb-month-'+month,mlbMonthStatus(p,month))});
  }
 }
 function rows(s,now=Date.now()){
  return [...selectMatches({sport:'basketball',date:s.date}).map(m=>nbaBoardRow(m,now)),
   ...footballBoardGames(observations,{from:s.date,to:s.date},secondary,holds,liga).map(m=>footballBoardRow(m,now)),
   ...[...withMlbAnnouncements(mlb,now),...withCpblAnnouncements(cpbl,taipeiDate(new Date(now)))].filter(g=>g.date===s.date).map(g=>baseballBoardRow(g,now)),
   ...lolBoardRows(withLolFinalResults(withLolSecondary(lolPacket,undefined,now),undefined,now),now,lolMaps).filter(g=>g.date===s.date)].filter(Boolean);
 }
 const msg=(key,otherwise)=>pending.has(key)?'讀取中・保留既有資料':messages.get(key)??otherwise;
 function status(s){return {
  basketball:msg('nba',nbaDataState(s.date).label??'保留既有 NBA 紀錄')+' · '+msg('nba-'+nbaSeasonForDate(s.date),'賽季資料依已收錄紀錄'),
  football:msg('football-'+s.date,'OpenFootball 2026/27 快照；所選日同步範圍可能未涵蓋')+' · 分鐘以來源為準',
  baseball:msg('mlb','MLB 歷史快照及開幕週公告')+' · '+(messages.get('mlb-day-'+s.date)||messages.get('mlb-month-'+s.date.slice(0,7))||'依已收錄資料')+'；CPBL 初版公告賽程及歷史賽果；即時來源未確認',
  lol:msg('lol','每日來源快照 '+stamp(lolPacket.checkedAt)+'（台灣）')+'；站內每 15 分鐘檢查發布資料（非即時）'
 }}
 return {rows,refresh,status,lolMatches:()=>lolPacket.matches,subscribe(cb){listeners.add(cb);return()=>listeners.delete(cb)}};
}

