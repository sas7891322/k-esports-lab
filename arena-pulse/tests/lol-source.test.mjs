import test from 'node:test';
import assert from 'node:assert/strict';
import {lolHistorySnapshot as data} from '../public/lol-source-data.mjs';
import {lolSourceTeam,sourceGames,sourceSeries} from '../public/lol-schedule-core.mjs';
test('LoL real game records: unique source ids, accepted outcome, explicit league and rolling window',()=>{
 assert.equal(data.license,'CC BY 4.0');assert.ok(data.games.length>0);
 assert.equal(new Set(data.games.map(g=>g.id)).size,data.games.length);
 const start=new Date(data.windowStart+'T00:00:00Z'),end=new Date(data.latest+'T00:00:00Z');assert.equal((end-start)/86400000,13);
 for(const g of data.games){assert.match(g.id,/^chaincc:\d{4}:/);assert.ok(g.date>=data.windowStart&&g.date<=data.latest);assert.ok(['a','b'].includes(g.winner));assert.notEqual(g.a,g.b);assert.ok(g.number>=1&&g.number<=5);assert.equal(g.format,undefined)}
});
test('history filter does not generate schedule or fabricate a series final',()=>{
 const opts={period:'archive',today:'2026-12-27',league:'all',day:''};
 assert.equal(sourceGames(data,opts).length,data.games.length);
 assert.deepEqual(sourceGames(data,{...opts,period:'future'}),[]);
 assert.deepEqual(sourceGames(data,{...opts,league:'nonexistent'}),[]);
 const match=sourceSeries(opts).find(x=>x.id==='worlds-2026-final');assert.deepEqual([match.aScore,match.bScore],[3,1]);assert.ok(match.source.startsWith('https://dotesports.com/'));assert.ok(match.scheduleSource);
});
test('exact team matches and vetted aliases; unknown teams never acquire logos',()=>{
 assert.equal(lolSourceTeam('Gen.G','Worlds').abbreviation,'GEN');assert.equal(lolSourceTeam('Bilibili Gaming','Worlds').abbreviation,'BLG');assert.equal(lolSourceTeam('not-real','Worlds'),null);
});

test('preserved maps are accessible in saved archive or exact selected Taiwan date',()=>{
 const old={id:'chaincc:2026:old',league:'LCK',date:'2026-10-15',winner:'a'};
 const latest={id:'chaincc:2026:new',league:'LCK',date:'2026-11-10',winner:'b'};
 const example={games:[latest],archivedGames:[old]},opts={period:'archive',today:'2026-12-27',league:'all',day:''};
 assert.deepEqual(sourceGames(example,opts),[latest]);
 assert.deepEqual(sourceGames(example,{...opts,period:'saved'}),[latest,old]);
 assert.deepEqual(sourceGames(example,{...opts,period:'saved',day:'2026-10-15'}),[old]);
 assert.deepEqual(sourceGames(example,{...opts,period:'today',day:'2026-10-15'}),[old]);
 assert.equal(new Set([...data.games,...data.archivedGames].map(x=>x.id)).size,data.games.length+data.archivedGames.length);
});
