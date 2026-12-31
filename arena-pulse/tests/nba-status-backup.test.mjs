import test from 'node:test';
import assert from 'node:assert/strict';
import {boardFreshness,readBoardFeed,IDLE_STALE_MS,RAPID_STALE_MS} from '../public/nba-rapid-feed.mjs';
import {checkClockHealth,clockStatusSummary,readClockHealth,CLOCK_STATUS_URL} from '../public/nba-clock-status.mjs';
import {summarizeClockRows} from '../core/nba-clock.mjs';
import {mirrorWorker,validateMirrorSeason} from '../core/nba-worker-mirror.mjs';
import {emptySeason,applySeasonPage} from '../public/nba-season-core.mjs';
import {createFeed} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
const now=Date.parse('2026-12-27T07:30:00Z'),iso=t=>new Date(t).toISOString(),at=iso(now);
const response=d=>new Response(JSON.stringify(d),{headers:{'Content-Type':'application/json'}});
const idle={observedAt:at,snapshots:[{events:[{startAt:'2026-12-27T02:00:00.000Z',status:'final'}]}]};
test('source cadence respects active and idle schedules, never treats a five-minute idle sample as an outage',async()=>{
 let fallback=0;
 const r=await readBoardFeed({rapid:true,now:now+300000,rapidRead:async()=>idle,fallbackRead:async()=>{fallback++;return null}});
 assert.equal(r.mode,'rapid-idle');assert.equal(fallback,0);
 assert.equal(boardFreshness(idle,now+IDLE_STALE_MS-1).stale,false);
 assert.equal(boardFreshness(idle,now+IDLE_STALE_MS).stale,true);
 const live={...idle,snapshots:[{events:[{startAt:'2026-12-27T07:00:00.000Z',status:'live'}]}]};
 assert.equal(boardFreshness(live,now+RAPID_STALE_MS-1).stale,false);
 assert.equal(boardFreshness(live,now+RAPID_STALE_MS).stale,true);
 const tip={...idle,snapshots:[{events:[{startAt:iso(now+600000),status:'scheduled'}]}]};
 assert.equal(boardFreshness(tip,now).active,true);
});
test('clock health validates counts and reports missing fields separately from halftime',async()=>{
 const health=summarizeClockRows([{status:'live',remaining:'4:22',clockKind:'colon'},{status:'live',remaining:null,clockKind:'missing'},{status:'live',remaining:null,clockKind:'halftime'}],at);
 const x=await readClockHealth({now,fetcher:async(u,o)=>{assert.equal(u,CLOCK_STATUS_URL);assert.equal(o.credentials,'omit');assert.equal(o.headers,undefined);return response(health)}});
 assert.deepEqual(x,{observedAt:at,live:3,withClock:1,halftime:1,missing:1});
 assert.match(clockStatusSummary(x,now),/部分比賽時間未提供/);
 assert.match(clockStatusSummary(x,now+90000),/逾時/);
 const idleHealth=checkClockHealth(summarizeClockRows([],at),now);
 assert.match(clockStatusSummary(idleHealth,now+300000),/無進行中/);
 assert.match(clockStatusSummary(idleHealth,now+420000),/逾時/);
 assert.throws(()=>checkClockHealth({...health,withClock:2},now),/INVALID_CLOCK_HEALTH/);
 assert.throws(()=>checkClockHealth({...health,counts:{...health.counts,secret:0}},now),/INVALID_CLOCK_HEALTH/);
 assert.throws(()=>checkClockHealth({...health,observedAt:iso(now+180000)},now),/INVALID_CLOCK_HEALTH/);
});
const full=(season,complete=true,time=now)=>applySeasonPage(emptySeason(season,iso(time)),{cursor:null,nextCursor:complete?null:100,observedAt:iso(time),games:[]},{now:time});
const board=createFeed(nbaAutoHistory);
function fixture(workerFiles,backupFiles={},failPath=null){
 const writes=[],reads=[],files=new Map(Object.entries(backupFiles)),asFile=(path,data)=>response({type:'file',path,encoding:'base64',sha:'a'.repeat(40),content:Buffer.from(JSON.stringify(data)).toString('base64')});
 return {writes,reads,files,fetcher:async(u,o)=>{
  assert.ok(!u.includes('balldontlie.io'));reads.push(u);
  if(u.includes('workers.dev/')){
   assert.equal(o.credentials,'omit');
   const path=u.split('workers.dev/')[1];
   if(path==='nba-scores.json')return response(board);
   if(path==='nba-archive-status.json')return response({schema:'arena-pulse-nba-archive-status-v1',lastResult:{season:1950}});
   const v=workerFiles[path.replace('seasons/','')];return v?response(v):new Response('',{status:404});
  }
  assert.match(u,/api.github.com\/repos\/sas7891322\/arena-pulse-nba-feed\/contents\//);
  const path=u.split('/contents/')[1].split('?')[0];assert.equal(o.headers.Authorization,'Bearer fixture-token');
  if(o.method==='GET'){if(path==='nba-scores.json')return asFile(path,board);return files.has(path)?asFile(path,files.get(path)):new Response('',{status:404})}
  if(path===failPath)return new Response('',{status:409});
  writes.push(path);const body=JSON.parse(o.body);assert.ok(!o.body.includes('fixture-token'));files.set(path,JSON.parse(Buffer.from(body.content,'base64').toString('utf8')));
  return response({content:{path},commit:{sha:'b'.repeat(40)}});
 }};
}
const run=f=>mirrorWorker({token:'fixture-token',baseline:nbaAutoHistory,reviewed:nbaHistory,now,fetcher:f.fetcher});
test('backup ignores former historical pointer and mirrors only current season and rolling window',async()=>{
 const prior={'schema':'arena-pulse-nba-mirror-progress-v1',nextHistorical:1948};
 const f=fixture({'1946.json':full(1946),'1950.json':full(1950),'2026.json':full(2026),'upcoming-2026.json':full(2026)}, {'seasons/mirror-progress.json':prior,'seasons/1946.json':full(1946)});
 const first=await run(f);assert.equal(first.historyBackup.state,'paused-by-scope');
 assert.ok(f.writes.includes('seasons/2026.json')&&f.writes.includes('seasons/upcoming-2026.json'));
 assert.ok(f.reads.every(u=>!u.includes('1946.json')&&!u.includes('1950.json')&&!u.includes('mirror-progress.json')));
 assert.deepEqual(f.files.get('seasons/mirror-progress.json'),prior);
 assert.deepEqual(f.files.get('seasons/1946.json'),full(1946));
});
test('backup refuses failed current-season write without deleting old archives',async()=>{
 const f=fixture({'2026.json':full(2026),'upcoming-2026.json':full(2026)}, {'seasons/1946.json':full(1946)},'seasons/2026.json');
 const r=await run(f);assert.equal(r.archives.find(a=>a.path==='2026.json').state,'held');
 assert.equal(r.archives.find(a=>a.path==='upcoming-2026.json').state,'mirrored');
 assert.equal(r.historyBackup.state,'paused-by-scope');assert.deepEqual(f.files.get('seasons/1946.json'),full(1946));
});
test('equal timestamp conflicting archive cannot be silently marked complete',()=>{
 assert.throws(()=>validateMirrorSeason(full(1946),full(1946,false),now),/MIRROR_ARCHIVE_SAME_TIME_CONFLICT/);
});

import {archiveDelay,archiveGate,ARCHIVE_INTERVAL_MS,ARCHIVE_BACKOFF_MS,MAX_ARCHIVE_PAGES_PER_DAY,MAX_DAILY_CALLS,nextRequest,SAMPLE_MS} from '../workers/nba-live/worker.mjs';
test('archive idle acceleration retains budget and slower failure backoff',()=>{
 assert.equal(ARCHIVE_INTERVAL_MS,600000);assert.equal(ARCHIVE_BACKOFF_MS,2400000);
 assert.equal(archiveDelay({state:'checkpoint',requests:1}),ARCHIVE_INTERVAL_MS);
 assert.equal(archiveDelay({state:'scan-complete',requests:1}),ARCHIVE_INTERVAL_MS);
 assert.equal(archiveDelay({state:'scan-complete',requests:0}),ARCHIVE_BACKOFF_MS);
 assert.equal(archiveDelay({state:'archive-up-to-date',requests:0}),ARCHIVE_BACKOFF_MS);
 assert.equal(archiveDelay({state:'stopped',reason:'RATE_LIMIT'}),ARCHIVE_BACKOFF_MS);
 assert.equal(MAX_ARCHIVE_PAGES_PER_DAY,36);assert.equal(MAX_DAILY_CALLS,2800);assert.equal(SAMPLE_MS,31000);
 const day=at.slice(0,10),s={archiveDay:day,archiveCalls:35,archiveNextAt:now+ARCHIVE_INTERVAL_MS};
 assert.equal(archiveGate(s,now+ARCHIVE_INTERVAL_MS-1),false);
 assert.equal(archiveGate(s,now+ARCHIVE_INTERVAL_MS),true);
 assert.equal(archiveGate({...s,archiveCalls:36},now+ARCHIVE_INTERVAL_MS),false);
 assert.equal(nextRequest({day,calls:2800,nextAt:now},now).allowed,false);
});
