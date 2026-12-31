import test from 'node:test';import assert from 'node:assert/strict';
import {boardDate,boardRoute,routeState,presentationState,boardSummary,filterBoard,emptyBoardMessage} from '../public/nba-view-core.mjs';
import {editorialSchedule} from './fixtures/editorial-schedule.mjs';
import {nbaSnapshot} from '../public/nba-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {validateHistory} from '../public/nba-archive.mjs';
import {nbaDaySummaries,nbaPerformance} from '../public/model.mjs';
const m=editorialSchedule[0],final=validateHistory([nbaSnapshot])[0].events[0],start=Date.parse(m.startAt);
test('valid dated navigation supports direct links, invalid date/filter falls back safely',()=>{
 assert.equal(boardDate('2026-02-30'),null);assert.equal(boardDate('1999-12-31'),null);
 const href=boardRoute('basketball','2026-12-26','pending');assert.deepEqual(routeState(href,'2026-12-25'),{route:'basketball',date:'2026-12-26',status:'pending',explicit:true});
 assert.deepEqual(routeState('#basketball?date=bad&status=invalid','2026-12-25'),{route:'basketball',date:'2026-12-25',status:'all',explicit:true});
 assert.throws(()=>boardRoute('not-sport','2026-12-26'));
});
test('scheduled and live stale snapshots leave active filters and must not appear as real-time',()=>{
 assert.equal(presentationState(m,start-1).kind,'scheduled');
 assert.equal(presentationState(m,start).kind,'pending');
 const live={...m,status:'live',updatedAt:new Date(start+1000).toISOString()};
 assert.equal(presentationState(live,start+1000).kind,'live');
 assert.equal(presentationState(live,start+901000).kind,'pending');
 assert.equal(presentationState(live,start).kind,'pending');
 assert.match(presentationState(live,start+901000).label,/待更新/);
});
test('exceptions and invalid finals are pending, genuine finals are preserved',()=>{
 for(const status of ['cancelled','postponed','delayed','unknown','abandoned','suspended'])assert.equal(presentationState({...m,status},start).kind,'pending');
 assert.equal(presentationState({...final,awayScore:final.homeScore},start).kind,'pending');
 assert.equal(presentationState(final,start).kind,'final');
 const rows=[m,final,{...m,status:'cancelled'}],summary=boardSummary(rows,start);assert.deepEqual(summary,{all:3,scheduled:0,live:0,final:1,pending:2});assert.equal(filterBoard(rows,'pending',start).length,2);
});
test('missing, invalid, verified empty, and filtered states use different messages',()=>{
 assert.match(emptyBoardMessage({kind:'unavailable'},0,'all').title,/尚無/);
 assert.match(emptyBoardMessage({kind:'invalid'},0,'all').title,/待核對/);
 assert.match(emptyBoardMessage({kind:'snapshot'},0,'all').title,/0 場/);
 assert.match(emptyBoardMessage({kind:'snapshot'},5,'pending').title,/符合條件/);
});
test('snapshot day counts and performance reconcile to actual validated archive',()=>{
 const h=validateHistory(nbaHistory),rows=nbaDaySummaries(),p=nbaPerformance();
 assert.equal(rows.length,h.length);assert.equal(rows.reduce((s,r)=>s+r.count,0),p.matches);assert.equal(rows.reduce((s,r)=>s+r.final,0),p.ready);assert.equal(p.error,false);
});
test('direct dated route, filters, detail return and review-only performance UI end to end',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:'#basketball?date=2026-12-24&status=final'};
 globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(_a,_b,hash){location.hash=hash}}};
 try{
  await import('../public/app.mjs');
  assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,15);assert.match(app.innerHTML,/NBA 分析/);
  globalThis.location.hash='#match/bdl-nba:21718335';listeners.hashchange();assert.match(app.innerHTML,/返回 2026-12-24 賽程/);assert.match(app.innerHTML,/資料觀測時間/);assert.match(app.innerHTML,/class="detail-score score-winner">129<\/strong>[\s\S]*class="detail-score">102<\/strong>/);
  globalThis.location.hash='#basketball?date=2026-12-24&status=all';listeners.hashchange();assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,15);
  app.handlers.click({target:{closest:()=>({dataset:{filter:'pending'}})}});assert.match(location.hash,/status=pending/);assert.doesNotMatch(app.innerHTML,/class="match"/);
  globalThis.location.hash='#performance';listeners.hashchange();assert.match(app.innerHTML,/依分析類型/);assert.match(app.innerHTML,/依文章分類/);assert.match(app.innerHTML,/已審核結算/);
  globalThis.location.hash='#analysis';listeners.hashchange();assert.match(app.innerHTML,/賽事分析/);
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
