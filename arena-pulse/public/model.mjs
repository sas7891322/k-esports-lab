import {archiveDate,archiveTime,teamLabel,checkSeasonArchive,activeSeason,canAdvanceSeason} from './nba-season-core.mjs';
import {describeLiveRow} from './nba-live-view-core.mjs';
import {mergeFeed,finalOnlyFeed} from './nba-feed-core.mjs';
import {nbaAutoHistory} from './nba-auto-data.mjs';
import {displayHistory} from './nba-auto-core.mjs';
import {nbaHistory as rawNbaHistory} from './nba-archive-data.mjs';
import {validateHistory} from './nba-archive.mjs';
import {publishedArticles,settlementAudit,settlementReviewLog} from './analysis-data.mjs';
import {eligibleAnalyses,visibleArticles} from './article-core.mjs';
import {resultFacts} from './nba-settlement.mjs';
import {reviewedPerformance} from './settlement-review-core.mjs';
import {describeSnapshot} from './snapshot.mjs';
import {footballGamesForDate,footballDisplayById,footballSnapshotState} from './football-snapshot.mjs';
import {baseballDemoGames} from './baseball-core.mjs';
import {lolDemoSeries} from './lol-core.mjs';
import {leagueScope,taipeiDate} from './contract.mjs';
export {taipeiDate};
export const sports = [
 {id:'basketball',name:'籃球',en:'BASKETBALL',symbol:'B',leagues:leagueScope.basketball,tone:'orange'},
 {id:'baseball',name:'棒球',en:'BASEBALL',symbol:'B',leagues:leagueScope.baseball,tone:'green'},
 {id:'football',name:'足球',en:'FOOTBALL',symbol:'F',leagues:leagueScope.football,tone:'blue'},
 {id:'lol',name:'英雄聯盟',en:'LEAGUE OF LEGENDS',symbol:'L',leagues:leagueScope.lol,tone:'purple'}
];
export const shiftDate=(date,delta)=>{const d=new Date(date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10)};
export const statuses={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
export function statusLabel(m,now=Date.now()){
 if(m.source==='openfootball')return footballSnapshotState(m,now).label;
 if(m.demo)return statuses[m.status];
 if(m.status==='live')return '同步時進行中';
 if(m.status==='scheduled'&&now>=Date.parse(m.startAt))return '待更新（同步時未開賽）';
 return statuses[m.status];
}
const today=taipeiDate();
export const fixtures=[...baseballDemoGames(today),...lolDemoSeries(today)];
let nbaHistory=[],nbaArchiveInvalid=false;
try{nbaHistory=validateHistory(rawNbaHistory)}catch{nbaArchiveInvalid=true;/* Invalid archive fails closed. */}
export const nbaSnapshotDates=Object.freeze(nbaHistory.map(s=>s.date));
export const nbaSnapshotDate=nbaSnapshotDates[0]??null;
let autoHistory=nbaAutoHistory,boardHistory=displayHistory(nbaHistory,autoHistory);
export let nbaBoardDates=Object.freeze(boardHistory.map(s=>s.date));
export function acceptNbaFeed(packet,now=Date.now()){
 if(nbaArchiveInvalid)throw Error('INVALID_ARCHIVE');
 const next=mergeFeed(autoHistory,packet,nbaHistory,{now});
 const changed=JSON.stringify(next)!==JSON.stringify(autoHistory);
 if(changed){autoHistory=next;boardHistory=displayHistory(nbaHistory,autoHistory);nbaBoardDates=Object.freeze(boardHistory.map(s=>s.date))}
 return changed;
}
export const nbaFinalCache=()=>finalOnlyFeed(autoHistory);
export const nbaBoardSummaries=()=>boardHistory.map(s=>byDate(s.date)).map(s=>({date:s.date,count:s.events.length,final:s.events.filter(m=>m.status==='final').length,syncedAt:s.syncedAt,autoDisplay:s.autoDisplay===true}));
// Full-season/30-day fallback for dates outside the rolling scoreboard.
const seasonBoards=new Map();
export const nbaSeasonForDate=date=>activeSeason(new Date(date+'T12:00:00+08:00'));
export function acceptNbaSeason(archive,now=Date.now()){
 const a=checkSeasonArchive(archive,{now}),prior=seasonBoards.get(a.season);
 if(prior&&!canAdvanceSeason(prior.archive,a,{now}))return false;
 const events=a.games.map(r=>{
  const home=teamLabel(r.home),away=teamLabel(r.away),live=r.status==='live'?describeLiveRow({status:r.status,period:r.period,remaining:r.clock}):null;
  return Object.freeze({id:'bdl-nba:'+r.id,externalId:String(r.id),source:'bdl-nba',sport:'basketball',league:'NBA',home:home.name,away:away.name,homeId:home.known?'nba-team-'+home.abbreviation:'history-team-'+r.home.id,awayId:away.known?'nba-team-'+away.abbreviation:'history-team-'+r.away.id,startAt:r.startAt,date:archiveDate(r),time:archiveTime(r),status:r.status,homeScore:r.homeScore,awayScore:r.awayScore,stage:live?[live.label,live.clock].filter(x=>x&&x!=='—').join(' · '):r.stage,updatedAt:r.observedAt,demo:false,autoDisplay:true,settlementAllowed:false,seasonDisplay:true});
 });
 const changed=JSON.stringify(prior?.events)!==JSON.stringify(events);
 seasonBoards.set(a.season,{updatedAt:a.updatedAt,events,archive:a});
 return changed;
}
const byDate=date=>{
 const recent=boardHistory.find(s=>s.date===date);
 const archive=seasonBoards.get(nbaSeasonForDate(date));if(!archive)return recent??null;
 // A durable source final can fill a stale rolling scoreboard, never override
 // reviewed or already-retained final results, or change team/fixture identity.
 if(recent){
  const events=new Map(recent.events.map(g=>[g.id,g]));
  for(const g of archive.events.filter(g=>g.date===date&&g.status==='final')){
   const old=events.get(g.id);
   if(!old&&boardHistory.some(s=>s.date!==date&&s.events.some(e=>e.id===g.id)))continue;
   if(!old||old.autoDisplay===true&&old.status!=='final'&&old.homeId===g.homeId&&old.awayId===g.awayId&&old.startAt===g.startAt&&old.updatedAt<=g.updatedAt&&(old.homeScore===null||old.homeScore<=g.homeScore)&&(old.awayScore===null||old.awayScore<=g.awayScore))events.set(g.id,g);
  }
  return {...recent,events:[...events.values()]};
 }
 // Never claim zero games from a partial batch; scoreboard remains authoritative for covered days.
 const known=new Set(boardHistory.flatMap(s=>s.events).map(e=>e.id));
 const events=archive.events.filter(e=>e.date===date&&!known.has(e.id));
 return events.length?{date,syncedAt:archive.updatedAt,events,autoDisplay:true,seasonDisplay:true}:null;
};
// A recent date has a rolling-board count; dates found only in a partial season
// archive are explicitly marked as observed, not a full-day completeness claim.
export function nbaScheduleDays(start=taipeiDate(),length=7){
 if(!Number.isInteger(length)||length<1||length>30)throw Error('INVALID_DAY_WINDOW');
 return Array.from({length},(_,i)=>{
  const date=shiftDate(start,i),recent=boardHistory.find(s=>s.date===date),snapshot=byDate(date);
  return {date,count:snapshot?.events.length??null,kind:recent?'board':snapshot?'archive':'unknown',final:snapshot?.events.filter(e=>e.status==='final').length??null};
 });
}
export const nbaDataState=(date,now)=>{if(nbaArchiveInvalid)return {kind:'invalid',label:'NBA 快照待核對',syncedAt:null};const s=byDate(date);return s?.autoDisplay?{...describeSnapshot(s,date,now),label:s.seasonDisplay?'NBA 賽季資料（可能尚未完整匯入；非即時）':'NBA 來源快照（待官方核對，非即時）'}:describeSnapshot(s,date,now)};
export const nbaDaySummaries=()=>nbaHistory.map(s=>({date:s.date,count:s.events.length,final:s.events.filter(m=>nbaResultFacts(m)).length,syncedAt:s.syncedAt}));
export function matchesForDate(date){return [...fixtures.filter(m=>m.date===date),...footballGamesForDate(date),...(byDate(date)?.events??[])]}
export function selectMatches({sport='all',date=today,status='all'}={}){return matchesForDate(date).filter(m=>(sport==='all'||m.sport===sport)&&m.date===date&&(status==='all'||m.status===status)).sort((a,b)=>(a.time??'99:99').localeCompare(b.time??'99:99')||a.id.localeCompare(b.id));}
export function groupMatches(list){const groups=new Map();for(const s of sports)for(const l of s.leagues){const ms=list.filter(m=>m.sport===s.id&&m.league===l);if(ms.length)groups.set(s.id+'|'+l,{sport:s,league:l,matches:ms});}return [...groups.values()]}
export function matchById(id){return boardHistory.flatMap(s=>byDate(s.date).events).find(m=>m.id===id)??[...seasonBoards.values()].flatMap(a=>a.events).find(m=>m.id===id)??footballDisplayById(id)??fixtures.find(m=>m.id===id)}

export function nbaResultFacts(m){try{return m.autoDisplay?null:resultFacts(m)}catch{return null}}
export function nbaPerformance(){const events=nbaHistory.flatMap(s=>s.events);const ready=events.filter(m=>nbaResultFacts(m)).length;const base={matches:events.length,ready,waiting:events.length-ready};try{if(nbaArchiveInvalid)throw Error('INVALID_ARCHIVE');const p=reviewedPerformance(publishedArticles,events,settlementAudit,settlementReviewLog);return {...base,approved:p.approved,settled:p.current.length,held:p.held.length,summary:p.summary,byMarket:p.byMarket,byCategory:p.byCategory,auditCount:p.auditCount,reviewCount:p.reviewCount,error:false}}catch{return {...base,approved:0,settled:0,held:0,summary:null,error:true}}}

export function listArticles(matchId=null,now=new Date().toISOString()){try{return visibleArticles(publishedArticles,nbaHistory.flatMap(s=>s.events),now).filter(a=>!matchId||a.matchId===matchId)}catch{return []}}
export const articleById=id=>listArticles().find(a=>a.id===id);
