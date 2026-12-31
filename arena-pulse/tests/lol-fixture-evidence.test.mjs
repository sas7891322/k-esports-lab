import test from 'node:test';
import assert from 'node:assert/strict';
import {fixtureEvidence,fixtureTimePresentation,CBLOL_SCHEDULE_NOTICE} from '../public/lol-fixture-evidence.mjs';
import {lolSeriesSnapshot as p} from '../public/lol-series-data.mjs';
import {lolHistorySnapshot as h} from '../public/lol-source-data.mjs';
import {verifySeriesMaps,orderedHistoryGames} from '../public/lol-series-map-core.mjs';
import {lolBoardRows} from '../public/scoreboard-core.mjs';
test('actual 28 Copa CBLOL fixtures match checked date, team pairing and order; only six daily first games fixed time',()=>{
 const rows=p.matches.filter(g=>g.status==='scheduled'&&g.league==='CBLOL'&&fixtureEvidence(g));
 assert.equal(rows.length,28);
 const first=rows.filter(g=>fixtureEvidence(g).slot===1),later=rows.filter(g=>fixtureEvidence(g).slot>1);
 assert.equal(first.length,6);assert.equal(later.length,22);
 for(const g of first){const t=fixtureTimePresentation(g);assert.equal(t.label,'00:00');assert.match(t.when,/官方核對/);assert.equal(t.source,CBLOL_SCHEDULE_NOTICE)}
 for(const g of later){
  const t=fixtureTimePresentation(g);assert.match(t.label,/接續開打/);assert.match(t.detail,/未公布固定時刻/);assert.equal(t.estimate,g.time);
  const b=lolBoardRows({matches:[g],archivedFinals:[]},Date.parse(g.startUtc)-60000)[0];
  assert.equal(b.clock,'接續開打');assert.match(b.when,/接續順序/);assert.notEqual(b.clock,g.time);
 }
});
test('changed source fixture never inherits an old checked schedule label; no fake live time',()=>{
 const g=p.matches.find(g=>g.id==='trix:910015');assert.ok(fixtureEvidence(g));
 assert.ok(fixtureEvidence({...g,a:g.b,b:g.a}));
 for(const bad of [{...g,a:'Unknown'},{...g,league:'LCK'},{...g,bestOf:3},{...g,time:'02:00'},{...g,date:'2027-01-25'},{...g,startUtc:'2027-01-24T17:00:00Z'}]){
  assert.equal(fixtureEvidence(bad),null);assert.equal(fixtureTimePresentation(bad).source,null);assert.doesNotMatch(fixtureTimePresentation(bad).when,/官方核對/);
 }
});
test('real historical maps are grouped, oriented consistently, ordered by game number and original data remains intact',()=>{
 const series=[...p.matches,...p.archivedFinals],games=[...h.games,...h.archivedGames],copy=JSON.stringify(games),verified=verifySeriesMaps(series,games);
 const ordered=orderedHistoryGames(games,series,verified);
 assert.equal(ordered.length,games.length);assert.equal(new Set(ordered.map(g=>g.id)).size,games.length);
 assert.equal(JSON.stringify(games),copy);
 const g=series.find(g=>g.id==='trix:900263'),maps=ordered.filter(x=>x.seriesId===g.id);
 assert.deepEqual(maps.map(x=>x.number),[1,2,3,4]);assert.deepEqual(maps.map(x=>x.winner),['a','b','a','a']);assert.ok(maps.every(x=>x.a===g.a&&x.b===g.b));
 const unverified=orderedHistoryGames(games,series,new Map());
 assert.ok(unverified.every(x=>!x.seriesId));
});
