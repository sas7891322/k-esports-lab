import test from 'node:test';import assert from 'node:assert/strict';
import {footballSnapshotGames as games,footballSnapshotById as get,footballSnapshotState as state,footballTimeLabel,footballSnapshotVisual} from '../public/football-snapshot.mjs';
import {previewEvents,reviewedPreviewEvents} from '../public/openfootball-preview-core.mjs';
import {selectMatches,matchById,nbaPerformance,listArticles} from '../public/model.mjs';
import {boardSummary,filterBoard} from '../public/nba-view-core.mjs';
import {teamVisual} from '../public/team-visual.mjs';
import {footballReturnRoute} from '../public/football-core.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
import {resultFacts} from '../public/nba-settlement.mjs';
test('all 1752 source records, five leagues, 96 exact club IDs; no demo in football board',()=>{
 assert.equal(games.length,1752);assert.equal(new Set(games.map(m=>m.id)).size,1752);assert.equal(new Set(games.flatMap(m=>[m.homeId,m.awayId])).size,96);
 assert.equal(new Set(games.map(m=>m.league)).size,5);
 for(const date of new Set(games.map(m=>m.date)))assert.ok(selectMatches({sport:'football',date}).every(m=>m.source==='openfootball'&&m.demo===false));
 assert.equal(matchById('demo-football-1'),undefined);
});
test('calibration is field-scoped; known scores vs source only, date-only never invents kickoff',()=>{
 assert.equal(games.filter(m=>m.review).length,161);assert.equal(games.filter(m=>m.scoreChecked).length,53);
 const c=get('of-2026-27-en-CHE-AVL');assert.equal(c.date,'2026-12-22');assert.equal(c.time,'04:00');assert.equal(c.homeScore,0);assert.equal(c.awayScore,2);assert.equal(state(c).kind,'final');assert.equal(c.halfTime,null);
 const v=get('of-2026-27-it-VEN-MON');assert.equal(v.startAt,null);assert.equal(v.taipeiDate,null);assert.match(footballTimeLabel(v),/當地日期/);assert.equal(state(v).kind,'final');
 const raw=games.find(m=>m.homeScore!==null&&!m.scoreChecked);assert.equal(state(raw).kind,'pending');assert.equal(raw.status,'unknown');
 const future=get('of-2026-27-es-RMA-GET');assert.equal(state(future,Date.parse('2027-01-01')).kind,'scheduled');assert.equal(state(future,Date.parse('2027-01-05')).kind,'pending');
 assert.equal(games.filter(m=>m.status==='live').length,0);
});
test('all records preserve reference identity, exact logo, clone and fake rejected; date filters and return route',()=>{
 for(const m of games){assert.equal(matchById(m.id),m);for(const side of ['home','away']){assert.ok(teamVisual(m,side).src);assert.equal(footballSnapshotVisual({...m},side),null);assert.equal(teamVisual({...m,demo:true},side).src,null);}}
 const m=get('of-2026-27-es-RMA-GET');assert.equal(footballReturnRoute('#match/'+m.id+'?status=pending&league='+encodeURIComponent('西甲'),m.date),'#football?date=2027-01-03&status=pending&league='+encodeURIComponent('西甲'));
 for(const date of new Set(games.map(m=>m.date))){const list=selectMatches({sport:'football',date});const counts=boardSummary(list);assert.equal(counts.all,counts.scheduled+counts.live+counts.final+counts.pending);assert.equal(filterBoard(list,'final').length,counts.final);assert.equal(counts.live,0);}
});
test('snapshot is display-only, no upstream mutation, no new source authorization or analysis settlement',()=>{
 assert.equal(previewEvents.length,reviewedPreviewEvents.length);assert.equal(previewEvents.find(m=>m.id==='of-2026-27-en-CHE-AVL').ft,null);
 for(const m of games){assert.equal(m.settlementAllowed,false);assert.equal(m.provisional,true);assert.throws(()=>resultFacts(m));}
 for(const mode of ['offline-test','production','live'])assert.throws(()=>assertSourceAllowed('openfootball',mode));
 assert.equal(nbaPerformance().settled,0);assert.equal(listArticles().length,0);
});
