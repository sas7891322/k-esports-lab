import test from 'node:test';import assert from 'node:assert/strict';
import {nbaSnapshot} from '../public/nba-data.mjs';import {validateSnapshot} from '../public/snapshot.mjs';
import {selectMatches,matchById,nbaDataState,nbaSnapshotDates,fixtures} from '../public/model.mjs';
const date='2026-12-24';
test('verified snapshot: 15 games, 30 distinct teams, exact observation date and final scores',()=>{
 const snap=validateSnapshot(nbaSnapshot);
 assert.equal(snap.date,date);assert.equal(snap.syncedAt,'2026-12-24T13:11:40.251Z');assert.equal(snap.events.length,15);
 assert.equal(new Set(snap.events.flatMap(g=>[g.homeId,g.awayId])).size,30);
 assert.deepEqual(snap.events.map(g=>[g.externalId,g.homeScore,g.awayScore]),[[21718335,129,102],[21718336,114,129],[21718337,112,125],[21718338,107,104],[21718339,90,94],[21718340,110,143],[21718341,114,127],[21718342,97,124],[21718343,141,104],[21718344,96,104],[21718345,98,108],[21718346,82,111],[21718347,110,132],[21718348,111,117],[21718349,114,109]].map(([id,h,a])=>[String(id),h,a]));
 assert.ok(snap.events.every(g=>g.status==='final'&&!g.demo&&g.date===date));
});
test('NBA never displays fixtures or treats unsynced day as zero-game result',()=>{
 assert.ok(fixtures.every(m=>m.sport!=='basketball'));assert.ok(nbaSnapshotDates.includes(date));
 assert.equal(selectMatches({sport:'basketball',date,status:'final'}).length,15);
 assert.equal(selectMatches({sport:'basketball',date,status:'live'}).length,0);
 assert.equal(selectMatches({sport:'basketball',date:'2099-01-01'}).length,0);
 assert.equal(nbaDataState('2099-01-01').kind,'unavailable');
 assert.match(nbaDataState(date).label,/非即時/);
 assert.equal(matchById('bdl-nba:21718335').home,'亞特蘭大老鷹');
 assert.equal(matchById('demo-1')?.sport==='basketball',false);
});
test('rendered NBA page, dated jump, status filters, fixture separation and detail',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''};
 globalThis.document={querySelector:s=>s==='#app'?app:nav};
 globalThis.location={hash:'#basketball'};
 const listeners={};globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){}};
 try{
  await import('../public/app.mjs');
  const click=dataset=>app.handlers.click({target:{closest:()=>({dataset})}});
  app.handlers.change({target:{id:'date',value:date}});
  assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,15);
  assert.match(app.innerHTML,/BALLDONTLIE 快照/);assert.doesNotMatch(app.innerHTML,/虛構測試資料/);
  click({filter:'live'});assert.doesNotMatch(app.innerHTML,/class="match"/);
  app.handlers.change({target:{id:'date',value:'2099-01-01'}});assert.match(app.innerHTML,/尚無該日期同步資料/);assert.match(app.innerHTML,/已驗證快照/);
  app.handlers.change({target:{id:'nba-archive',value:date}});assert.match(app.innerHTML,/已同步日期/);assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,15);
  globalThis.location.hash='#match/bdl-nba:21718335';listeners.hashchange();assert.match(app.innerHTML,/class="detail-score score-winner">129<\/strong>[\s\S]*class="detail-score">102<\/strong>/);assert.match(app.innerHTML,/非即時快照/);
  globalThis.location.hash='#home';listeners.hashchange();assert.match(app.innerHTML,/賽事總覽/);assert.doesNotMatch(app.innerHTML,/虛構測試資料/);
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
