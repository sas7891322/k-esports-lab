import test from 'node:test';
import assert from 'node:assert/strict';
import {officialWindows,calendarFor,leagueCoverage,regionNotices} from '../public/lol-calendar.mjs';
import {verifySeriesMaps} from '../public/lol-series-map-core.mjs';
import {lolSeriesSnapshot as p} from '../public/lol-series-data.mjs';
import {lolHistorySnapshot as h} from '../public/lol-source-data.mjs';
test('official date windows are separately counted, sourced, and never team fixtures',()=>{
 assert.equal(officialWindows.length,57);
 assert.equal(new Set(officialWindows.map(x=>x.league+'|'+x.label+'|'+x.from)).size,57);
 for(const x of officialWindows){
  assert.match(x.source,/^https:\/\/lolesports\.com\//);assert.ok(x.from<=x.to);
  for(const field of ['a','b','startUtc','time','aScore','bScore','status'])assert.equal(x[field],undefined);
 }
 assert.equal(calendarFor({today:'2026-12-27',league:'LCS'}).length,8);
 assert.equal(calendarFor({today:'2026-12-27',league:'LEC'}).length,2);
 assert.equal(calendarFor({today:'2026-12-27',league:'CBLOL'}).length,10);
 assert.equal(calendarFor({today:'2026-12-27',league:'VCS',day:'2027-01-24'}).length,1);
 assert.equal(calendarFor({today:'2026-12-27',league:'LJL',day:'2027-01-01'}).length,0);
 assert.equal(calendarFor({today:'2026-12-27',league:'LCP',day:'2027-02-20'})[0].label,'第一季賽｜LCP');
 assert.equal(calendarFor({today:'2026-12-27',league:'all',period:'archive'}).length,0);
 assert.equal(leagueCoverage([], 'PCS','2026-12-27').future,0);
 assert.equal(leagueCoverage([], 'PCS','2026-12-27').notice,regionNotices.PCS);
});
test('real records reconcile when both teams, date, game numbers and winner totals match',()=>{
 const actual=verifySeriesMaps(p.matches,h.games);
 for(const [id,result] of actual){
  const g=p.matches.find(x=>x.id===id);
  assert.equal(g.status,'final');assert.equal(result.maps.length,g.aScore+g.bScore);
  assert.equal(result.maps.filter(x=>x.winner==='a').length,g.aScore);
  assert.equal(result.maps.filter(x=>x.winner==='b').length,g.bScore);
  assert.deepEqual(result.maps.map(x=>x.number),Array.from({length:result.maps.length},(_,i)=>i+1));
 }
 // Verify the seven historical series when this actual source window is retained.
 if(p.matches.some(g=>g.id==='trix:900269')&&h.games.some(g=>g.id==='chaincc:2026:LOLTMNT02_487408')){
  const final=actual.get('trix:900269');assert.deepEqual(final.maps.map(x=>x.winner),['a','b','b','b']);
 }
});
test('bad source evidence cannot produce a game sequence or a live score',()=>{
 const final={id:'S',league:'LCK',status:'final',sourceDate:'2027-01-01',a:'T1',b:'Gen.G Esports',aScore:2,bScore:1};
 const maps=[{id:'g1',league:'LCK',date:'2027-01-02',a:'T1',b:'Gen.G',winner:'a',number:1},
 {id:'g2',league:'LCK',date:'2027-01-02',a:'Gen.G',b:'T1',winner:'a',number:2},
 {id:'g3',league:'LCK',date:'2027-01-02',a:'Gen.G',b:'T1',winner:'b',number:3}];
 assert.deepEqual(verifySeriesMaps([final],maps).get('S').maps.map(x=>x.winner),['a','b','a']);
 for(const bad of [maps.slice(0,2),[...maps,{...maps[0],id:'g4'}],maps.map((g,i)=>i===2?{...g,number:2}:g),maps.map((g,i)=>i===2?{...g,winner:'a'}:g),maps.map((g,i)=>i===2?{...g,date:'2027-01-03'}:g)]){
  assert.equal(verifySeriesMaps([final],bad).size,0);
 }
 assert.equal(verifySeriesMaps([final,{...final,id:'other'}],maps).size,0);
 assert.equal(verifySeriesMaps([{...final,status:'live'}],maps).size,0);
});

test('real seven verified historical series can be found by independently corroborated Taiwan game dates, without guessed start time',async()=>{
 const {seriesFilter,seriesBrowseDate}=await import('../public/lol-series-core.mjs');
 const {lolBoardRows,visibleRows}=await import('../public/scoreboard-core.mjs');
 const {lolMatchDetail,lolMatchListHref}=await import('../public/lol-match-detail-core.mjs');
 const all=[...p.matches,...p.archivedFinals],maps=[...h.games,...h.archivedGames],verified=verifySeriesMaps(all,maps);
 const known=all.filter(g=>g.status==='final'&&g.id!=='trix:900269'&&verified.has(g.id)&&!g.date);
 assert.ok(known.length>0);
 for(const g of known){
  const date=verified.get(g.id).mapDate;
  assert.deepEqual(seriesBrowseDate(g,verified),{date,basis:'maps'});
  const opts={period:'today',day:date,today:'2026-12-27',league:g.league,verifiedMaps:verified};
  assert.ok(seriesFilter(p,opts).some(x=>x.id===g.id));
  assert.ok(!seriesFilter(p,{...opts,verifiedMaps:null}).some(x=>x.id===g.id));
  const d=lolMatchDetail(p,g.id,Date.now(),verified);
  assert.equal(d.date,date);assert.equal(d.dateBasis,'maps');assert.equal(d.time,null);assert.equal(d.sourceDate,g.sourceDate);
  assert.match(lolMatchListHref(d,{date}),new RegExp('date='+date));
  const visible=visibleRows(lolBoardRows(p,Date.now(),maps),{sport:'lol',date,league:g.league,status:'all'});
  const row=visible.find(x=>x.id===g.id);
  assert.ok(row);assert.equal(row.time,null);assert.match(row.when,/單局資料核對日期/);
 }
 const g=known[0],old={...p,matches:[],archivedFinals:[g]},date=verified.get(g.id).mapDate;
 assert.equal(seriesFilter(old,{period:'today',today:'2026-12-27',day:date,league:'all',verifiedMaps:verified})[0].id,g.id);
});
