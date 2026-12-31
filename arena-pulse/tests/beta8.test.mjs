import test from 'node:test';import assert from 'node:assert/strict';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {mergeHistory,validateHistory} from '../public/nba-archive.mjs';
import {selectMatches,statusLabel} from '../public/model.mjs';
import {collectNbaDay,freeRequestBudget} from '../core/nba-client.mjs';
import {readFileSync} from 'node:fs';
import {describeSnapshot} from '../public/snapshot.mjs';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
const date='2026-12-26',published=validateHistory(nbaHistory),upcoming=JSON.parse(readFileSync(new URL('./fixtures/beta8-nba-schedule.json',import.meta.url),'utf8')),archive=validateHistory([...published.filter(s=>s.date!==date),upcoming]);
const observation='2026-12-26T08:00:00.000Z';
function patch(s,fields,at){return {...s,syncedAt:at,events:s.events.map((e,i)=>({...e,updatedAt:at,...(i===0?fields:{})}))}}
test('five genuine Christmas games with correct Taipei dates, start times and no fake scores',()=>{
 assert.deepEqual(upcoming.events.map(e=>[e.externalId,e.time,e.home,e.away]),[
 ['21717864','01:00','紐約尼克','聖安東尼奧馬刺'],
 ['21717865','03:30','波士頓塞爾提克','邁阿密熱火'],
 ['21717866','06:00','洛杉磯湖人','費城76人'],
 ['21717867','09:00','明尼蘇達灰狼','奧克拉荷馬雷霆'],
 ['21717868','11:30','金州勇士','丹佛金塊']
 ]);
 assert.equal(published.find(s=>s.date===date).events.length,5);
 assert.equal(selectMatches({sport:'basketball',date,status:'scheduled'}).length,published.find(s=>s.date===date).events.filter(e=>e.status==='scheduled').length);
 assert.ok(upcoming.events.every(e=>e.status==='scheduled'&&e.homeScore===null&&e.awayScore===null&&!e.demo));
 assert.equal(archive.find(s=>s.date==='2026-12-23').events.length,3);assert.equal(archive.find(s=>s.date==='2026-12-24').events.length,15);
});
test('offline status lifecycle scheduled to live to final keeps other dates, rejects live or final rollback',()=>{
 const live=patch(upcoming,{status:'live',homeScore:55,awayScore:50},'2026-12-26T02:00:00.000Z');
 const h1=mergeHistory(archive,live);
 const liveDay=h1.find(s=>s.date===date);
 assert.equal(liveDay.events[0].status,'live');
 assert.throws(()=>mergeHistory(h1,patch(liveDay,{status:'scheduled'},observation)),/LIVE_STATUS_REGRESSION/);
 const final=patch(liveDay,{status:'final',homeScore:110,awayScore:105},observation);
 const h2=mergeHistory(h1,final);
 assert.equal(h2.find(s=>s.date===date).events[0].status,'final');
 assert.throws(()=>mergeHistory(h2,patch(final,{status:'live'},'2026-12-26T09:00:00.000Z')),/FINAL_STATUS_REGRESSION/);
 assert.deepEqual(h2.filter(s=>s.date!==date),archive.filter(s=>s.date!==date));
 assert.equal(upcoming.events[0].status,'scheduled'); // simulated scores never persist
});
test('old snapshots never present a post-start scheduled game or live score as current',()=>{
 const g=upcoming.events[0];
 assert.equal(statusLabel(g,Date.parse(g.startAt)-1),'未開賽');
 assert.match(statusLabel(g,Date.parse(g.startAt)),/待更新/);
 assert.equal(statusLabel({...g,status:'live'}),'同步時進行中');
 assert.match(describeSnapshot(upcoming,date,Date.parse(observation)).label,/待更新.*非即時/);
});
const base={date,key:'offline-test',confirmedFree:true};
const page=cursor=>({ok:true,json:async()=>({data:[],meta:{next_cursor:cursor}})});
test('free budget leaves one request margin, rejects early wake or clock rollback before another call',async()=>{
 assert.deepEqual(freeRequestBudget,{maxRequests:4,minIntervalMs:15000});let calls=0,now=Date.parse(observation);
 await assert.rejects(collectNbaDay({...base,clock:()=>now,sleep:async()=>{},fetcher:async()=>{calls++;return page(2)}}),/FREE_INTERVAL_NOT_MET/);assert.equal(calls,1);
 calls=0;await assert.rejects(collectNbaDay({...base,clock:()=>now,sleep:async()=>{},fetcher:async()=>{calls++;now-=1000;return page(2)}}),/CLOCK_ROLLBACK/);assert.equal(calls,1);
});
test('429 midway stops without partial snapshot or automatic retry',async()=>{
 let calls=0,now=Date.parse(observation);
 await assert.rejects(collectNbaDay({...base,clock:()=>now,sleep:async ms=>{now+=ms},fetcher:async()=>++calls===1?page(2):{ok:false,status:429}}),/RATE_LIMIT/);
 assert.equal(calls,2);
});
test('invalid cooldown ledger fails closed and preserves previously stored candidate',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-b8-'));try{
  await writeFile(join(dir,'.nba-last-request'),'not-a-timestamp');await writeFile(join(dir,'.nba-candidate.json'),'previous');
  const r=spawnSync(process.execPath,[resolve('scripts/sync-nba.mjs'),date],{cwd:dir,env:{...process.env,NBA_FREE_PLAN_CONFIRMED:'yes',BALLDONTLIE_API_KEY:'offline-test'},encoding:'utf8',timeout:3000});
  assert.notEqual(r.status,0);assert.match(r.stderr,/INVALID_COOLDOWN_LEDGER/);
  assert.equal(await readFile(join(dir,'.nba-candidate.json'),'utf8'),'previous');
 }finally{await rm(dir,{force:true,recursive:true})}
});
