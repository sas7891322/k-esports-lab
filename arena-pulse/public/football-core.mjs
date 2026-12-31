// Beta 23: offline fictional football fixtures, not a provider feed.
import {normalizeEvent,leagueScope,validateDate} from './contract.mjs';
import {assertSourceAllowed} from './sources.mjs';
import {boardDate,boardFilters,boardRoute,routeState} from './nba-view-core.mjs';
export const footballLeagues=leagueScope.football;
const score=v=>Number.isSafeInteger(v)&&v>=0;
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const pair=v=>v===null||exact(v,['home','away'])&&score(v.home)&&score(v.away);
const noScore=['scheduled','postponed','cancelled','delayed','unknown'];
const phases=['first','half','second'];
export function normalizeFootballGame(row){
 if(!row||row.sport!=='football'||row.source!=='demo'||row.demo!==true)throw Error('FOOTBALL_SOURCE_NOT_APPROVED');
 assertSourceAllowed(row.source,'demo');
 if(!Number.isSafeInteger(row.round)||row.round<1||row.round>(['德甲','法甲'].includes(row.league)?34:38))throw Error('INVALID_ROUND');
 if(!pair(row.halfTime))throw Error('INVALID_HALF_TIME');
 if((row.homeScore===null)!==(row.awayScore===null))throw Error('INCOMPLETE_SCORE');
 if(row.homeScore!==null&&(!score(row.homeScore)||!score(row.awayScore)))throw Error('INVALID_SCORE');
 const p=row.progress;
 if(p!==null){
  if(!exact(p,['phase','minute','added'])||!phases.includes(p.phase)||!Number.isSafeInteger(p.minute)||p.minute<1||p.minute>(p.phase==='second'?90:45)||p.phase==='second'&&p.minute<46||p.phase==='half'&&p.minute!==45||!Number.isSafeInteger(p.added)||p.added<0||p.added>30||p.added>0&&!(p.phase==='first'&&p.minute===45||p.phase==='second'&&p.minute===90))throw Error('INVALID_PROGRESS');
  if(p.phase==='first'&&row.halfTime!==null)throw Error('EARLY_HALF_TIME');
  if(p.phase==='half'&&(!row.halfTime||row.halfTime.home!==row.homeScore||row.halfTime.away!==row.awayScore))throw Error('HALF_TIME_MISMATCH');
 }
 if(noScore.includes(row.status)&&(row.homeScore!==null||row.awayScore!==null||p!==null||row.halfTime!==null))throw Error('UNPLAYED_HAS_SCORE');
 if(row.status==='live'&&(p===null||row.homeScore===null))throw Error('LIVE_PROGRESS_REQUIRED');
 if(p!==null&&(!['live','suspended','abandoned'].includes(row.status)||row.homeScore===null))throw Error('PROGRESS_STATUS_MISMATCH');
 if(row.status==='final'&&(p!==null||row.homeScore===null))throw Error('FINAL_SCORE_REQUIRED');
 if(row.halfTime&&(row.homeScore===null||row.halfTime.home>row.homeScore||row.halfTime.away>row.awayScore))throw Error('HALF_TIME_EXCEEDS_SCORE');
 const game=normalizeEvent({...row,stage:'第 '+row.round+' 輪'});
 return Object.freeze({...game,round:row.round,halfTime:row.halfTime===null?null:Object.freeze({...row.halfTime}),progress:p===null?null:Object.freeze({...p}),scoreUnit:'goals'});
}
export function footballProgress(m){
 if(m.status==='final')return '全場完賽';
 if(!m.progress)return null;
 const {phase,minute,added}=m.progress;
 return phase==='half'?'中場休息':(phase==='first'?'上半場':'下半場')+' '+minute+(added?'+'+added:'')+' 分';
}
export function footballDemoGames(date){
 validateDate(date);
 const rows=[
 ['英超','20:30','北橋城','白石聯隊','scheduled',null,null,15,null,null],
 ['西甲','22:00','銀河競技','海岸皇家','final',1,1,16,null,{home:1,away:0}],
 ['德甲','22:30','森林聯盟','河谷競技','live',2,1,14,{phase:'second',minute:90,added:3},{home:1,away:1}],
 ['義甲','23:00','紅城競技','山城聯隊','postponed',null,null,15,null,null],
 ['法甲','23:30','藍港隊','晨光隊','live',0,0,15,{phase:'half',minute:45,added:0},{home:0,away:0}],
 ['英超','18:00','松橋聯隊','石灣競技','final',3,0,15,null,{home:2,away:0}],
 ['德甲','19:00','青丘聯隊','海風競技','live',1,0,14,{phase:'first',minute:32,added:0},null],
 ['義甲','21:00','星原競技','雲山聯隊','abandoned',1,2,15,{phase:'second',minute:71,added:0},{home:0,away:1}],
 ['法甲','21:30','湖畔聯隊','白河競技','cancelled',null,null,15,null,null]
 ];
 return rows.map(([league,time,home,away,status,homeScore,awayScore,round,progress,halfTime],i)=>normalizeFootballGame({sport:'football',source:'demo',demo:true,externalId:'football-'+(i+1),league,home,away,homeId:'football-'+i+'-home',awayId:'football-'+i+'-away',startAt:date+'T'+time+':00+08:00',updatedAt:date+'T23:59:00+08:00',status,homeScore,awayScore,round,progress,halfTime}));
}
export function selectFootballLeague(matches,league='all'){
 if(league!=='all'&&!footballLeagues.includes(league))throw Error('INVALID_FOOTBALL_LEAGUE');
 return matches.filter(m=>m.sport==='football'&&(league==='all'||m.league===league));
}
export function footballRoute(date,status='all',league='all',tab='schedule'){
 if(!['schedule','analysis','performance'].includes(tab)||!boardDate(date)||!boardFilters.includes(status)||!['all',...footballLeagues].includes(league))throw Error('INVALID_FOOTBALL_ROUTE');
 return boardRoute('football',date,status).replace('#football?',tab==='schedule'?'#football?':'#football-'+tab+'?')+(league==='all'?'':'&league='+encodeURIComponent(league));
}
export function footballRouteLeague(hash){
 const [route,q='']=String(hash).replace(/^#/,'').split('?',2),league=new URLSearchParams(q).get('league');
 return (['football','football-analysis','football-performance'].includes(route)||(route.startsWith('match/demo-football-')||route.startsWith('match/of-2026-27-')))&&footballLeagues.includes(league)?league:'all';
}
export function footballReturnRoute(hash,date){return footballRoute(date,routeState(hash,date).status,footballRouteLeague(hash));}

