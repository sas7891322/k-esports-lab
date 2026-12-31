import test from 'node:test';
import assert from 'node:assert/strict';
import {lolSeriesSnapshot as snap} from '../public/lol-series-data.mjs';
import {seriesFilter,seriesDisplayState,seriesProgress,seriesStatusLabel,savedSeries} from '../public/lol-series-core.mjs';
const opts={period:'published',today:'2026-12-27',league:'all',day:'',now:Date.parse('2026-12-27T12:45:00Z')};
test('real factual fixture/result snapshot is licensed, deduplicated, UTC conversion explicit and actual schedule is not scored',()=>{
 assert.equal(snap.license,'CC BY-SA 3.0');assert.equal(new Set(snap.matches.map(g=>g.id)).size,snap.matches.length);
 for(const g of snap.matches){assert.match(g.sourceUrl,/^https:\/\/trixcity\.lol\/(event|match)\//);
  if(g.status==='scheduled'){assert.ok(g.startUtc.endsWith('Z'));assert.equal(g.aScore,null);assert.equal(g.bScore,null);assert.equal(g.currentGame,null);assert.ok([1,3,5,7].includes(g.bestOf));assert.match(g.date,/^\d{4}-\d{2}-\d{2}$/)}
  if(g.status==='final'){assert.ok(Number.isInteger(g.aScore)&&Number.isInteger(g.bScore));assert.notEqual(g.aScore,g.bScore)}
 }
});
test('full published season and future 30 Taiwan days independently filtered; source-date-only finals archive only',()=>{
 const all=seriesFilter(snap,opts);assert.ok(all.length>0);
 assert.ok(seriesFilter(snap,{...opts,period:'future'}).every(g=>g.date>'2026-12-27'&&g.date<='2027-01-26'));
 assert.ok(seriesFilter(snap,{...opts,league:'LEC'}).every(g=>g.league==='LEC'));
 assert.ok(seriesFilter(snap,{...opts,period:'archive'}).every(g=>g.status==='final'));
 const undated={matches:[{status:'final',sourceDate:'2026-12-27',date:null,league:'Worlds'}]};
 assert.equal(seriesFilter(undated,{...opts,period:'today'}).length,0);assert.equal(seriesFilter(undated,{...opts,period:'archive'}).length,1);
});
test('time passed does not mean live; current game not inferred from wins; only explicit feed flag can show live',()=>{
 const g={status:'scheduled',startUtc:'2027-01-15T16:00:00Z',bestOf:3,aScore:null,bScore:null};
 assert.equal(seriesDisplayState(g,Date.parse('2027-01-16T12:00:00Z')),'unknown');
 assert.match(seriesStatusLabel(g,Date.parse('2027-01-16T12:00:00Z')),/待來源更新/);
 const live={...g,status:'live',aScore:1,bScore:0};assert.match(seriesProgress(live),/已完成 1 局 · 第 2 局待確認/);
 assert.match(seriesProgress({...live,currentGame:2}),/第 2 局/);
 for(const currentGame of [0,-1,4,NaN])assert.match(seriesProgress({...live,currentGame}),/已完成 1 局 · 第 2 局待確認/);
});

test('saved series retain older finals outside recent display and do not reclassify unknown/past fixtures',()=>{
 const past={id:'older',league:'LCS',status:'final',date:null,sourceDate:'2026-11-01',aScore:2,bScore:1};
 const current={id:'recent',league:'LEC',status:'final',date:'2026-12-26',aScore:2,bScore:1};
 const example={matches:[current,{id:'unknown',league:'LEC',status:'unknown',date:'2026-12-26'}],archivedFinals:[past]};
 assert.deepEqual(savedSeries(example).map(x=>x.id),['older','recent']);
 assert.deepEqual(seriesFilter(example,{...opts,period:'archive'}).map(x=>x.id),['recent']);
 assert.deepEqual(seriesFilter(example,{...opts,period:'saved'}).map(x=>x.id),['older','recent']);
 assert.deepEqual(seriesFilter(example,{...opts,period:'saved',day:'2026-11-01'}),[]);
 assert.ok(snap.archivedFinals.every(g=>g.status==='final'));
 assert.equal(new Set([...snap.matches,...snap.archivedFinals].map(g=>g.id)).size,snap.matches.length+snap.archivedFinals.length);
 assert.ok(snap.sourceCatalog.every(x=>x.sourceUrl.startsWith('https://trixcity.lol/event/')));
 assert.equal(typeof snap.feedsAvailable.upcoming,'boolean');assert.equal(typeof snap.feedsAvailable.results,'boolean');
});
