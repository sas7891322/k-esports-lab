// Beta 19: demo-only baseball run/inning contract; no network or result settlement.
import {normalizeEvent,leagueScope,validateDate} from './contract.mjs';
import {assertSourceAllowed} from './sources.mjs';
import {boardDate,boardFilters,boardRoute,routeState} from './nba-view-core.mjs';
export const baseballLeagues=leagueScope.baseball;
const count=v=>Number.isSafeInteger(v)&&v>=0;
export function normalizeBaseballGame(row){
 if(!row||row.sport!=='baseball'||row.source!=='demo'||row.demo!==true)throw Error('BASEBALL_SOURCE_NOT_APPROVED');
 assertSourceAllowed(row.source,'demo');
 if(row.regulationInnings!==9||!Number.isSafeInteger(row.gameNumber)||row.gameNumber<1||row.gameNumber>9)throw Error('INVALID_GAME_FORMAT');
 if(!Array.isArray(row.innings)||row.innings.length>50)throw Error('INVALID_INNINGS');
 const innings=row.innings.map((i,n)=>{
  if(!i||i.inning!==n+1||!count(i.awayRuns)||(i.homeRuns!==null&&!count(i.homeRuns)))throw Error('INVALID_INNING');
  if(i.homeRuns===null&&n!==row.innings.length-1)throw Error('MISSING_HOME_HALF');
  return Object.freeze({inning:i.inning,awayRuns:i.awayRuns,homeRuns:i.homeRuns});
 });
 const game=normalizeEvent({...row,stage:'第 '+row.gameNumber+' 場'});
 if((game.homeScore===null)!==(game.awayScore===null))throw Error('INCOMPLETE_SCORE');
 const progress=row.progress;
 if(progress!==null&&(!progress||!Number.isSafeInteger(progress.inning)||progress.inning<1||progress.inning>50||!['top','bottom','middle','end'].includes(progress.half)))throw Error('INVALID_PROGRESS');
 if(game.status==='scheduled'&&(row.homeScore!==null||row.awayScore!==null||innings.length||progress!==null))throw Error('SCHEDULED_HAS_SCORE');
 if(game.status==='live'&&(!progress||game.homeScore===null))throw Error('LIVE_PROGRESS_REQUIRED');
 if(['postponed','cancelled','unknown'].includes(game.status)&&(innings.length||progress!==null||game.homeScore!==null))throw Error('UNPLAYED_HAS_SCORE');
 if(innings.length&&(game.homeScore!==innings.reduce((s,i)=>s+(i.homeRuns??0),0)||game.awayScore!==innings.reduce((s,i)=>s+i.awayRuns,0)))throw Error('RUN_TOTAL_MISMATCH');
 if(progress&&innings.length&&![innings.length,innings.length+1].includes(progress.inning))throw Error('INNING_PROGRESS_MISMATCH');
 if(game.status==='final'&&(progress!==null||!innings.length))throw Error('FINAL_LINE_REQUIRED');
 // Tie, shortened game, resumed game require league-specific official confirmation later.
 return Object.freeze({...game,gameNumber:row.gameNumber,regulationInnings:9,innings:Object.freeze(innings),progress:progress===null?null:Object.freeze({inning:progress.inning,half:progress.half}),scoreUnit:'runs'});
}
const line=(away,home)=>away.map((a,i)=>({inning:i+1,awayRuns:a,homeRuns:home[i]}));
export function baseballDemoGames(date){
 validateDate(date);
 const rows=[
 ['MLB','08:10','太平洋巨砲','河灣勇士','final',5,3,1,null,line([0,1,0,0,2,0,0,0,0],[1,0,0,2,0,0,2,0,null])],
 ['MLB','12:10','太平洋巨砲','河灣勇士','scheduled',null,null,2,null,[]],
 ['MLB','10:10','松林隊','海港隊','live',2,1,1,{inning:4,half:'top'},line([0,1,0,0],[1,1,0,null])],
 ['CPBL','17:05','南灣獵鷹','東港海浪','postponed',null,null,1,null,[]],
 ['CPBL','18:35','青山隊','白浪隊','scheduled',null,null,1,null,[]],
 ['CPBL','19:05','星原隊','紅石隊','suspended',2,2,1,{inning:5,half:'bottom'},line([0,0,1,1,0],[0,1,0,1,0])]
 ];
 return rows.map(([league,time,home,away,status,homeScore,awayScore,gameNumber,progress,innings],i)=>normalizeBaseballGame({sport:'baseball',source:'demo',demo:true,externalId:'baseball-'+(i+1),league,home,away,homeId:'baseball-'+(i===1?0:i)+'-home',awayId:'baseball-'+(i===1?0:i)+'-away',startAt:date+'T'+time+':00+08:00',updatedAt:date+'T23:59:00+08:00',status,homeScore,awayScore,gameNumber,regulationInnings:9,progress,innings}));
}
export function baseballProgress(m){
 if(m.progress){const {inning,half}=m.progress;return inning+' 局'+({top:'上',bottom:'下',middle:'中場換邊',end:'結束'})[half];}
 if(m.status==='final')return m.innings.length+' 局完賽';
 return null;
}
export function selectBaseballLeague(matches,league='all'){
 if(league!=='all'&&!baseballLeagues.includes(league))throw Error('INVALID_BASEBALL_LEAGUE');
 return matches.filter(m=>m.sport==='baseball'&&(league==='all'||m.league===league));
}
export function baseballRoute(date,status='all',league='all',tab='schedule'){
 if(!['schedule','analysis','performance'].includes(tab)||!boardDate(date)||!boardFilters.includes(status)||!['all',...baseballLeagues].includes(league))throw Error('INVALID_BASEBALL_ROUTE');
 return boardRoute('baseball',date,status).replace('#baseball?',tab==='schedule'?'#baseball?':'#baseball-'+tab+'?')+(league==='all'?'':'&league='+league);
}
export function baseballRouteLeague(hash){
 const [route,q='']=String(hash).replace(/^#/,'').split('?',2),league=new URLSearchParams(q).get('league');
 return (['baseball','baseball-analysis','baseball-performance'].includes(route)||route.startsWith('match/demo-baseball-'))&&baseballLeagues.includes(league)?league:'all';
}
export function baseballReturnRoute(hash,date){return baseballRoute(date,routeState(hash,date).status,baseballRouteLeague(hash));}
