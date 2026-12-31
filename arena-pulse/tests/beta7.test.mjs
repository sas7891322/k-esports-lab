import test from 'node:test';import assert from 'node:assert/strict';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {validateHistory} from '../public/nba-archive.mjs';
import {nbaSnapshot} from '../public/nba-data.mjs';
import {selectMatches,matchById,nbaDataState,nbaSnapshotDates} from '../public/model.mjs';
test('reviewed two-date archive retains exact Beta 5 baseline and new independently checked finals',()=>{
 const h=validateHistory(nbaHistory),first=h.find(s=>s.date==='2026-12-24'),second=h.find(s=>s.date==='2026-12-23');
 assert.deepEqual(first,validateHistory([nbaSnapshot])[0]);
 assert.deepEqual(second.events.map(e=>[e.externalId,e.home,e.away,e.homeScore,e.awayScore,e.status]),[
 ['21718332','華盛頓巫師','多倫多暴龍',109,102,'final'],
 ['21718333','奧克拉荷馬雷霆','底特律活塞',117,127,'final'],
 ['21718334','金州勇士','達拉斯獨行俠',118,128,'final']
 ]);
 assert.equal(second.syncedAt,'2026-12-24T17:09:35.238Z');
 assert.equal(new Set([...first.events,...second.events].map(e=>e.id)).size,18);
});
test('selected Taiwan date exposes genuine results only; archive detail links resolve',()=>{
 assert.ok(nbaSnapshotDates.includes('2026-12-23'));assert.ok(nbaSnapshotDates.includes('2026-12-24'));
 for(const [date,count] of [['2026-12-23',3],['2026-12-24',15]]){
  const games=selectMatches({sport:'basketball',date,status:'final'});
  assert.equal(games.length,count);assert.ok(games.every(g=>!g.demo&&g.date===date&&matchById(g.id)===g));
  assert.match(nbaDataState(date).label,/非即時/);
 }
 assert.equal(nbaDataState('2099-01-01').kind,'unavailable');
});
