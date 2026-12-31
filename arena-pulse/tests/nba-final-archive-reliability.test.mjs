import test from 'node:test';
import assert from 'node:assert/strict';
import {createFeed,checkFeed,finalOnlyFeed,mergeFeed} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {readBoardFeed,fetchRapidFeed} from '../public/nba-rapid-feed.mjs';
import {presentationState} from '../public/nba-view-core.mjs';
import {acceptNbaFeed,acceptNbaSeason,selectMatches,matchById} from '../public/model.mjs';
import {applySeasonPage,emptySeason,fetchSeasonView,seasonUrl} from '../public/nba-season-core.mjs';
import {NbaScoreboard,ARCHIVE_STATUS_PATH,archiveGate,ARCHIVE_INTERVAL_MS,MAX_ARCHIVE_PAGES_PER_DAY,IDLE_MS,SAMPLE_MS,MAX_DAILY_CALLS} from '../workers/nba-live/worker.mjs';
import {durableSeasonStore,readStoredSeason,archivePath} from '../workers/nba-live/season-archive.mjs';
const t0=Date.parse('2026-12-27T07:30:00Z'),iso=t=>new Date(t).toISOString();
const response=data=>new Response(JSON.stringify(data));
const snap=structuredClone(nbaAutoHistory.find(s=>s.date==='2026-12-27'));
const finals=structuredClone(snap);finals.syncedAt=iso(t0);
for(const e of finals.events)Object.assign(e,{status:'final',homeScore:110,awayScore:100,stage:'例行賽',updatedAt:iso(t0)});
const packet=createFeed([finals]);
const old=createFeed([snap]);
const url='https://arena-pulse-nba-live.fixture.workers.dev/nba-scores.json';
const memory=()=>{let alarm=null;const m=new Map();return {get:async k=>structuredClone(m.get(k)),put:async(k,v)=>m.set(k,structuredClone(v)),getAlarm:async()=>alarm,setAlarm:async v=>{alarm=v}}};
const row=(id,t=t0,extra={})=>({id,season:2026,sourceDate:'2026-12-26',startAt:'2026-12-27T03:30:00.000Z',home:{id:1,name:'Atlanta Hawks'},away:{id:2,name:'Boston Celtics'},status:'final',homeScore:110,awayScore:100,stage:'例行賽',period:4,clock:null,observedAt:iso(t),...extra});
const archive=(rows,cursor,complete=cursor===null,t=t0)=>applySeasonPage(emptySeason(2026,iso(t)),{cursor:null,nextCursor:cursor,observedAt:iso(t),games:rows},{now:t});
test('idle stale valid finals remain visible on fresh load and after fallback; stale live not presented as real-time',async()=>{
 const now=t0+180000;
 const r=await readBoardFeed({rapid:true,now,rapidRead:opts=>fetchRapidFeed({...opts,url,fetcher:async()=>response(packet)}),fallbackRead:async()=>old});
 assert.equal(r.mode,'rapid-idle');assert.equal(r.rapidFailure,undefined);assert.equal(r.packet.snapshots[0].events.length,8);
 const history=mergeFeed(nbaAutoHistory,r.packet,nbaHistory,{now});
 assert.equal(history.find(s=>s.date==='2026-12-27').events.filter(e=>e.status==='final').length,8);
 assert.throws(()=>mergeFeed(history,old,nbaHistory,{now}),/STALE_SNAPSHOT/);
 const saved=finalOnlyFeed(history);assert.ok(checkFeed(saved,{now}));assert.ok(saved.snapshots.every(s=>s.events.every(e=>e.status==='final')));
 assert.equal(presentationState({...finals.events[0],autoDisplay:true},now).kind,'final');
 assert.equal(presentationState({...finals.events[0],status:'live',autoDisplay:true},now).kind,'pending');
});
test('validated archived final fills stale recent scoreboard without promoting to verified settlement',()=>{
 const g=snap.events[0];
 const a=archive([row(Number(g.externalId),t0,{sourceDate:g.date,startAt:g.startAt,home:{id:1,name:g.home},away:{id:2,name:g.away}})],200);
 assert.ok(acceptNbaSeason(a,t0));
 const match=selectMatches({sport:'basketball',date:g.date}).find(e=>e.id===g.id);
 assert.equal(match.status,'final');assert.equal(match.settlementAllowed,false);
 assert.equal(matchById(g.id).status,'final');
});
test('durable archive copies existing validated public baseline, checks revisions, serves stored data without public fetch',async()=>{
 const s=memory(),base=archive([row(21)],123);let reads=0;
 const store=durableSeasonStore(s,{clock:()=>t0,fetcher:async u=>{reads++;assert.equal(u,seasonUrl(2026));return response(base)}});
 const a=await store.read('2026.json');assert.equal(a.data.cursor,123);assert.equal(reads,1);
 const b=await store.read('2026.json');assert.equal(b.sha,a.sha);assert.equal(reads,1);
 await assert.rejects(store.write('2026.json',base,'wrong'),/ARCHIVE_CHECKPOINT_CHANGED/);
 assert.deepEqual(await readStoredSeason(s,'2026.json',()=>t0),base);
 assert.equal(await readStoredSeason(s,'1946.json',()=>t0),null);assert.equal(reads,1);
 assert.equal(archivePath('/seasons/2026.json'),'2026.json');assert.equal(archivePath('/seasons/1945.json'),null);assert.equal(archivePath('/seasons/progress.json'),null);
});
test('Worker archive selected before GitHub; missing or malformed primary falls back to unchanged public file',async()=>{
 const base=archive([row(22)],123);let calls=[];
 const first=await fetchSeasonView(2026,{now:t0,fetcher:async u=>{calls.push(u);return response(base)}});
 assert.equal(first.cursor,123);assert.equal(calls.length,1);assert.match(calls[0],/workers\.dev\/seasons\/2026\.json$/);
 calls=[];const second=await fetchSeasonView(2026,{now:t0,fetcher:async u=>{calls.push(u);return calls.length===1?new Response('',{status:404}):response(base)}});
 assert.equal(second.cursor,123);assert.equal(calls[1],seasonUrl(2026));
});
test('existing alarm checkpoints a real-shaped archive page after idle scoreboard, resumes cursor, no public-triggered request and bounded gate',async()=>{
 const originalFetch=globalThis.fetch,originalNow=Date.now;const s=memory(),env={BALLDONTLIE_API_KEY:'fixture-key',NBA_FREE_PLAN_CONFIRMED:'yes',NBA_ARCHIVE_ENABLED:'yes'};
 let time=t0,providerCalls=[],publicReads=0;
 const base=archive([row(31,t0-120000)],123,false,t0-120000),upcoming=archive([],null,true,t0-120000);
 const provider=(id,date='2026-12-26')=>({id,season:2026,date,datetime:'2026-12-27T03:30:00.000Z',home_team:{id:1,full_name:'Atlanta Hawks'},visitor_team:{id:2,full_name:'Boston Celtics'},home_team_score:110,visitor_team_score:100,status:'Final',period:4,postseason:false});
 try{
  Date.now=()=>time;
  globalThis.fetch=async(u,o)=>{
   if(typeof u==='string'){publicReads++;assert.ok(u===seasonUrl(2026)||u===seasonUrl(2026,true));return response(u.includes('upcoming-')?upcoming:base)}
   providerCalls.push({time,cursor:u.searchParams.get('cursor'),season:u.searchParams.get('seasons[]')});assert.equal(o.headers.Authorization,'fixture-key');
   return response({data:[provider(u.searchParams.has('seasons[]')?33:32)],meta:{per_page:100,next_cursor:u.searchParams.has('seasons[]')?456:null}});
  };
  const obj=new NbaScoreboard({storage:s},env);
  await obj.alarm();assert.equal(providerCalls.length,1);assert.equal(await s.getAlarm(),t0+SAMPLE_MS);
  const saved=await readStoredSeason(s,'2026.json',()=>time);assert.equal(saved.games.length,2);assert.equal(saved.cursor,123);
  const publicBefore=await obj.fetch(new Request('https://internal.invalid/seasons/2026.json'));assert.equal(publicBefore.status,200);assert.equal(providerCalls.length,1);assert.equal(publicReads,1);
  time+=SAMPLE_MS;await new NbaScoreboard({storage:s},env).alarm();assert.equal(providerCalls.length,2);assert.equal(providerCalls[1].cursor,null);assert.equal(providerCalls[1].time-providerCalls[0].time,SAMPLE_MS);
  const saved2=await readStoredSeason(s,'2026.json',()=>time);assert.equal(saved2.games.length,2);assert.equal(saved2.cursor,123);
  const recent=await readStoredSeason(s,'upcoming-2026.json',()=>time);assert.equal(recent.games.length,1);assert.equal(recent.cursor,456);
  assert.equal(await s.getAlarm(),t0+IDLE_MS);
  const health=await (await obj.fetch(new Request('https://internal.invalid'+ARCHIVE_STATUS_PATH))).json();assert.equal(health.attempts,1);assert.equal(health.lastResult.cursor,456);assert.equal(health.lastResult.games,1);assert.equal(health.lastResult.kind,'recent-14-future-30');assert.ok(!JSON.stringify(health).includes('fixture-key'));
  assert.equal(archiveGate({archiveDay:iso(time).slice(0,10),archiveCalls:MAX_ARCHIVE_PAGES_PER_DAY},time),false);
  const state=await s.get('state-v1');assert.equal(state.calls,2);assert.ok(state.calls<MAX_DAILY_CALLS);assert.equal(state.archiveNextAt,time+ARCHIVE_INTERVAL_MS);
 }finally{Date.now=originalNow;globalThis.fetch=originalFetch}
});

import {validateMirrorSeason,mirrorWorker} from '../core/nba-worker-mirror.mjs';
test('mirror rejects lost finals and older archives, reads only the isolated Worker and existing public GitHub target',async()=>{
 const base=archive([row(44,t0-120000)],123,false,t0-120000);
 const newer=archive([row(44),row(45)],456);
 assert.equal(validateMirrorSeason(base,newer,t0).games.length,2);
 assert.equal(validateMirrorSeason(newer,base,t0),null);
 assert.throws(()=>validateMirrorSeason(base,archive([row(45)],456),t0),/MIRROR_ARCHIVE_REGRESSION/);
 const calls=[];
 const asFile=(path,data)=>response({type:'file',name:path.split('/').at(-1),path,encoding:'base64',sha:'a'.repeat(40),content:Buffer.from(JSON.stringify(data)).toString('base64')});
 const receipt=await mirrorWorker({token:'fixture-token',baseline:nbaAutoHistory,reviewed:nbaHistory,now:t0,fetcher:async(u,o)=>{
  calls.push([u,o.method]);assert.ok(!String(u).includes('balldontlie.io'));
  if(String(u).includes('workers.dev/')){
   assert.equal(o.credentials,'omit');assert.equal(o.headers,undefined);
   if(u.endsWith('nba-scores.json'))return response(packet);
   if(u.endsWith('nba-archive-status.json'))return response({schema:'arena-pulse-nba-archive-status-v1',lastResult:{season:2026}});
   if(u.endsWith('upcoming-2026.json')||u.endsWith('/1946.json'))return new Response('',{status:404});
   return response(newer);
  }
  assert.match(u,/api.github.com\/repos\/sas7891322\/arena-pulse-nba-feed\/contents\//);assert.equal(o.headers.Authorization,'Bearer fixture-token');
  if(o.method==='GET'&&u.includes('mirror-progress.json'))return new Response('',{status:404});
  if(o.method==='GET')return u.includes('nba-scores.json')?asFile('nba-scores.json',old):asFile('seasons/2026.json',base);
  assert.ok(!o.body.includes('fixture-token'));
  const path=u.includes('nba-scores.json')?'nba-scores.json':'seasons/2026.json';return response({content:{path},commit:{sha:'b'.repeat(40)}});
 }});
 assert.equal(receipt.board.state,'published');assert.equal(receipt.archives.find(a=>a.path==='2026.json').state,'mirrored');
 assert.equal(calls.filter(([_,m])=>m==='PUT').length,2);
});
