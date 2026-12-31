import test from 'node:test';
import assert from 'node:assert/strict';
import {footballSnapshotGames,footballSnapshotById,footballDisplayById,footballDisplayOverride,footballSnapshotState} from '../public/football-snapshot.mjs';
import {previewEvents,beta42Review,beta48Review,activeReview} from '../public/openfootball-preview-core.mjs';
import {directSettlement} from '../public/analyst-direct-settlement.mjs';
import {automaticFootball} from '../server/analyst-source-stability.mjs';
import {integrityDisplay} from '../public/football-integrity.mjs';

const now='2026-12-30T12:00:00.000Z';
const ids=['of-2026-27-en-HUL-LEE','of-2026-27-en-TOT-BHA','of-2026-27-en-EVE-MCI'];
test('officially reviewed five-league next two weeks: all 99 scheduled matches have exact Taiwan kickoff',()=>{
 const upcoming=footballSnapshotGames.filter(g=>g.date>='2026-12-31'&&g.date<'2027-01-14');
 assert.equal(upcoming.length,99);
 assert.deepEqual(Object.fromEntries(['英超','西甲','德甲','義甲','法甲'].map(l=>[l,upcoming.filter(g=>g.league===l).length])),{'英超':27,'西甲':20,'德甲':13,'義甲':30,'法甲':9});
 assert(upcoming.every(g=>g.kickoffChecked&&g.status==='scheduled'&&g.startAt&&g.settlementAllowed===false));
 assert.equal(beta42Review.summary.checks,59);
 assert.equal(beta48Review.summary.checks,141);
 assert.equal(activeReview.summary.checks,161);
 assert.equal(previewEvents.length,1752);
 assert.equal(footballSnapshotById('of-2026-27-it-INT-JUV').date,'2027-01-11');
 assert.equal(footballSnapshotById('of-2026-27-it-INT-JUV').time,'03:45');
});
test('three real official finals preserve final identity in display and correctly grade synthetic pregame directions',()=>{
 const scores=[[0,5],[1,1],[0,0]],directions=['away','draw','home'];
 for(let i=0;i<ids.length;i++){
  const g=footballSnapshotById(ids[i]),display=footballDisplayById(g.id);
  assert.equal(g.status,'final');assert(g.scoreChecked);assert.deepEqual([g.homeScore,g.awayScore],scores[i]);
  assert.equal(display,g);
  const stale=[g.id,g.league,g.round,g.sourceDate,g.sourceTime,g.date,g.time,g.homeId,g.awayId,null,null,'pending'];
  assert.equal(footballDisplayOverride(g,stale),g);
  stale[9]=[99,0];assert.equal(footballDisplayOverride(g,stale),g);
  assert.equal(footballSnapshotState({...g,sportscore:{status:'scheduled'}},Date.parse(now)).kind,'final');
  const snapshot={id:g.id,league:g.league,home:g.home,away:g.away,date:g.date,startAt:new Date(g.startAt).toISOString(),status:'scheduled'};
  const p={sport:'football',author:'editorial-desk',draft:{id:'offline-fixture-'+i,matchId:g.id,direction:directions[i]},snapshot,publishedAt:'2026-12-29T10:00:00.000Z',now,group:{events:[g]}};
  const result=directSettlement(p);assert.equal(result.settlement.source,'football-official-review');assert.deepEqual(result.states,[i===2?'miss':'hit']);assert.deepEqual(result.finalScore,scores[i]);
  assert.equal(directSettlement({...p,publishedAt:snapshot.startAt}).settlement.state,'review');
 }
});
test('stale score or moved raw-source start cannot overwrite a checked kickoff; held conflicts are visible',()=>{
 const g=footballSnapshotById('of-2026-27-es-RAY-ATM');
 const r=[g.id,g.league,g.round,'2027-01-03',null,'2027-01-03',null,g.homeId,g.awayId,[3,1],null,'source-result'];
 assert.equal(footballDisplayOverride(g,r),g);
 const final=footballSnapshotById(ids[0]);
 const conflicting={id:final.id,status:'final',date:final.date,startAt:final.startAt,homeScore:2,awayScore:1,observedAt:now};
 const d=integrityDisplay(final,conflicting);
 assert.equal(d.homeScore,0);assert.equal(d.awayScore,5);
 assert.match(footballSnapshotState(d,Date.parse(now)).label,/不一致/);
});
test('two agreed final feeds never settle over a newer abnormal or still-live display observation',()=>{
 const g=footballSnapshotById('of-2026-27-es-RAY-ATM'),startAt=new Date(g.startAt).toISOString(),observedAt=new Date(Date.parse(startAt)+7200000).toISOString(),later=new Date(Date.parse(observedAt)+60000).toISOString();
 const x={id:g.id,league:g.league,homeId:g.homeId,awayId:g.awayId,startAt,homeScore:2,awayScore:1,observedAt,status:'final'};
 const data={football:{events:[g]}},packet={secondary:[x],openliga:[x]};
 assert.equal(automaticFootball(data,[packet],null,later).confirmed,1);
 for(const status of ['live','postponed','cancelled','suspended','abandoned']){
  const result=automaticFootball(data,[{...packet,records:[{...x,status,observedAt:later}]}],null,later);
  assert.equal(result.confirmed,0);assert.equal(result.held,1);
 }
 assert.equal(automaticFootball(data,[{...packet,records:[{...x,status:'live',observedAt:startAt}]}],null,later).confirmed,1);
});
