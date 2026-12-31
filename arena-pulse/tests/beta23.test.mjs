import test from 'node:test';import assert from 'node:assert/strict';
import {footballDemoGames,normalizeFootballGame,footballProgress,footballRoute,footballRouteLeague,footballReturnRoute,selectFootballLeague,footballLeagues} from '../public/football-core.mjs';
import {nbaPerformance,selectMatches,taipeiDate,listArticles,groupMatches} from '../public/model.mjs';
import {filterBoard,boardSummary} from '../public/nba-view-core.mjs';
import {assertSourceAllowed,getSource} from '../public/sources.mjs';
const date='2026-12-26',games=footballDemoGames(date),[scheduled,draw,live,postponed,half,final,first,abandoned,cancelled]=games;
test('five-league scope, unique fixture IDs, all leagues together and Taipei date rollover',()=>{
 assert.deepEqual(footballLeagues,['英超','西甲','德甲','義甲','法甲']);assert.equal(games.length,9);assert.equal(new Set(games.map(g=>g.id)).size,9);
 assert.equal(groupMatches(games).length,5);assert.equal(selectFootballLeague(games,'英超').length,2);assert.throws(()=>selectFootballLeague(games,'MLS'));
 const x=normalizeFootballGame({...scheduled,startAt:'2026-12-25T16:05:00Z'});assert.equal(x.date,date);assert.equal(x.time,'00:05');
});
test('regular-time goal scores, half time, draw, stoppage time and abandoned fixture',()=>{
 assert.equal(draw.homeScore,draw.awayScore);assert.equal(draw.scoreUnit,'goals');assert.equal(footballProgress(draw),'全場完賽');assert.equal(footballProgress(live),'下半場 90+3 分');assert.equal(footballProgress(half),'中場休息');assert.equal(footballProgress(first),'上半場 32 分');assert.equal(abandoned.status,'abandoned');assert.equal(footballProgress(abandoned),'下半場 71 分');assert.equal(postponed.homeScore,null);assert.equal(cancelled.awayScore,null);assert.equal(final.halfTime.home,2);
});
test('reject inconsistent score, phase, malformed minute, out-of-scope or premature half-time',()=>{
 for(const change of [{awayScore:null},{homeScore:-1},{halfTime:{home:3,away:1}},{halfTime:{home:1,away:1,extra:true}},{progress:null},{progress:{phase:'second',minute:91,added:0}},{progress:{phase:'first',minute:44,added:1}},{progress:{phase:'second',minute:24,added:0}},{progress:{phase:'extra',minute:105,added:0}},{league:'MLS'},{round:35},{sport:'baseball'}])assert.throws(()=>normalizeFootballGame({...live,...change}));
 assert.throws(()=>normalizeFootballGame({...half,halfTime:{home:1,away:0}}));assert.throws(()=>normalizeFootballGame({...first,halfTime:{home:0,away:0}}));assert.throws(()=>normalizeFootballGame({...draw,progress:live.progress}));
});
test('unplayed games cannot display goals or progress; pending status never counted as final',()=>{
 for(const g of [scheduled,postponed,cancelled]){assert.throws(()=>normalizeFootballGame({...g,homeScore:0,awayScore:0}));assert.throws(()=>normalizeFootballGame({...g,progress:first.progress}));}
 assert.deepEqual(boardSummary(games),{all:9,scheduled:1,live:3,final:2,pending:3});
 assert.deepEqual(filterBoard(games,'pending').map(g=>g.status),['postponed','abandoned','cancelled']);
 assert.deepEqual(filterBoard(games,'final').map(g=>g.id),[draw.id,final.id]);
});
test('all source candidates disabled and football remains isolated from NBA and published articles',()=>{
 for(const s of ['football-data','openfootball','api-football']){assert.equal(getSource(s).access,'disabled');assert.throws(()=>normalizeFootballGame({...draw,source:s,demo:false}));for(const mode of ['demo','offline-test','live','production'])assert.throws(()=>assertSourceAllowed(s,mode));}
 const before=nbaPerformance();assert.ok(selectMatches({sport:'football',date}).every(x=>x.source==='openfootball'&&!x.settlementAllowed));assert.ok(listArticles().every(a=>!a.matchId.includes('football')));assert.deepEqual(nbaPerformance(),before);
});
test('league routes and return links preserve encoded Chinese league, date, status; bad scope rejected',()=>{
 const url=footballRoute(date,'pending','義甲','performance');assert.equal(footballRouteLeague(url),'義甲');assert.equal(footballRouteLeague('#football?league=MLS'),'all');assert.equal(footballRouteLeague('#lol?league=義甲'),'all');assert.throws(()=>footballRoute(date,'all','MLS'));assert.equal(footballReturnRoute('#match/of-2026-27-it-VEN-MON?status=pending&league='+encodeURIComponent('義甲'),date),footballRoute(date,'pending','義甲'));
});
test('UI grouped schedules, filter, half time, abandoned details, independent inactive pages',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};const d='2026-12-26';
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:footballRoute(d)};
 globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(_a,_b,hash){location.hash=hash}}};
 try{await import('../public/app.mjs');assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,selectMatches({sport:'football',date:d}).length);assert.match(app.innerHTML,/英超 · 西甲 · 德甲 · 義甲 · 法甲/);assert.match(app.innerHTML,/OpenFootball/);
 app.handlers.change({target:{id:'football-league',value:'義甲'}});assert.equal(footballRouteLeague(location.hash),'義甲');assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,selectMatches({sport:'football',date:d}).filter(x=>x.league==='義甲').length);
 location.hash='#match/of-2026-27-it-VEN-MON?status=pending&league='+encodeURIComponent('義甲');listeners.hashchange();assert.match(app.innerHTML,/開球時間未核對/);assert.match(app.innerHTML,/半場比分/);assert.match(app.innerHTML,/status=pending&league=/);assert.match(app.innerHTML,/未完賽或異常狀態不結算/);
 location.hash=footballRoute(d,'pending','義甲','analysis');listeners.hashchange();assert.match(app.innerHTML,/目前尚無已審核發布的足球文章/);assert.match(nav.innerHTML,/href="#home\?sport=football[^"]*" aria-current="page"/);
 location.hash=footballRoute(d,'pending','義甲','performance');listeners.hashchange();assert.match(app.innerHTML,/有效樣本<strong>0/);assert.doesNotMatch(app.innerHTML,/NBA 結算資料準備狀態/);
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
