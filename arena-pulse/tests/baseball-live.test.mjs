import test from 'node:test';
import assert from 'node:assert/strict';
import {MLB_FEED_SCHEMA,MLB_POLL_MS,MLB_BACKOFF_MS,MLB_DAILY_LIMIT,mlbRange,makeMlbURL,makeMlbSeasonURL,normalizeMlbSeasonPage,normalizeMlbPage,mergeMlbObservation,mergeMlbRows,assertMlbFeed,coveredMlbDate,mlbSourceAge,mlbFutureMonths,mlbMonthRange,assertMlbMonthPacket,mlbPublishedMonth,mlbMonthStatus} from '../public/baseball-live-core.mjs';
import {normalizeMlbGame} from '../public/baseball-source.mjs';
import worker,{MlbBoard,nextMlbRequest} from '../workers/baseball-live/worker.mjs';
const t0=Date.parse('2026-12-27T11:00:00Z'),iso=t=>new Date(t).toISOString();
const game=(x={})=>({id:42,season:2026,season_type:'postseason',date:'2026-12-27T08:00:00Z',status_state:'in_progress',period:7,home_team:{id:14,display_name:'Los Angeles Dodgers',abbreviation:'LAD'},away_team:{id:19,display_name:'New York Yankees',abbreviation:'NYY'},home_team_data:{runs:3,inning_scores:[0,3,0]},away_team_data:{runs:0,inning_scores:[0,0,0]},...x});
const data=(rows,next=null)=>({data:rows,meta:{per_page:100,next_cursor:next}});
test('one batch covers rolling 14 and next 30 days with source-date padding and no unapproved endpoints',()=>{
 const range=mlbRange(t0),u=makeMlbURL(range);
 assert.deepEqual(range,{from:'2026-12-13',to:'2027-01-26'});assert.equal(u.origin,'https://api.balldontlie.io');assert.equal(u.pathname,'/mlb/v1/games');assert.equal(u.searchParams.getAll('dates[]').length,47);assert.equal(u.searchParams.getAll('dates[]')[0],'2026-12-12');assert.equal(u.searchParams.getAll('dates[]').at(-1),'2027-01-27');assert.equal(u.searchParams.get('per_page'),'100');assert.equal(makeMlbURL(range,12).searchParams.get('cursor'),'12');
});
test('real empty page complete, partial and invalid cursor not mistaken for no games',()=>{
 const range=mlbRange(t0);assert.deepEqual(normalizeMlbPage(data([]),range,iso(t0)),{rows:[],next:null,rejected:0});
 const p=normalizeMlbPage(data([game(),game({id:43,home_team:{id:1,display_name:'Unknown',abbreviation:'UNK'}})],5),range,iso(t0));assert.equal(p.rows.length,1);assert.equal(p.next,5);assert.equal(p.rejected,1);assert.throws(()=>normalizeMlbPage(data([],5),range,iso(t0),5));assert.throws(()=>normalizeMlbPage({data:[]},range,iso(t0)));
});
test('live progress only explicit source; missing runs and regression retain previous, final correction held',()=>{
 const g=normalizeMlbGame(game(),iso(t0));assert.equal(g.inning,7);assert.equal(g.half,null);assert.equal(g.awayScore,0);
 assert.equal(mergeMlbObservation(g,normalizeMlbGame(game({status_state:'scheduled'}),iso(t0+120000))),g);
 assert.equal(mergeMlbObservation(g,normalizeMlbGame(game({home_team_data:{}}),iso(t0+120000))),g);
 const final=normalizeMlbGame(game({status_state:'final',period:9}),iso(t0+120000));assert.equal(mergeMlbObservation(final,normalizeMlbGame(game({status_state:'final',home_team_data:{runs:4}}),iso(t0+240000))).revision.homeScore,4);assert.equal(mlbSourceAge(g,t0+7*60000),'來源延遲／保留上次比分');
});
test('free guard refuses additional calls sooner than two minutes and daily cap',()=>{
 const s={day:'2026-12-27',calls:1,nextAt:t0+MLB_POLL_MS,games:[],windowAt:0,liveAt:0};assert.equal(nextMlbRequest(s,t0),null);assert.equal(nextMlbRequest({...s,calls:MLB_DAILY_LIMIT},t0+MLB_POLL_MS),null);assert.equal(nextMlbRequest(s,t0+MLB_POLL_MS).kind,'window')
});
test('empty feed coverage requires completed source scan and expiry',()=>{
 const f=assertMlbFeed({schema:MLB_FEED_SCHEMA,observedAt:iso(t0),state:'ok',games:[],lastAttemptAt:iso(t0),window:{...mlbRange(t0),observedAt:iso(t0),complete:true,rejected:0},live:null},t0);
 assert.ok(coveredMlbDate(f,'2027-01-26',t0));assert.ok(!coveredMlbDate(f,'2027-01-27',t0));assert.ok(!coveredMlbDate(f,'2027-01-26',t0+13*3600000));assert.throws(()=>assertMlbFeed({...f,window:{...f.window,rejected:1}},t0));
});
class Store{constructor(){this.m=new Map()}async get(k){const v=this.m.get(k);return v===undefined?v:structuredClone(v)}async put(k,v){this.m.set(k,structuredClone(v))}}
test('mocked Worker pagination, current final archive, 429 backoff, read-only public GET and preserved data',async()=>{
 const realFetch=globalThis.fetch,realNow=Date.now;let now=t0,calls=0;const store=new Store(),board=new MlbBoard({storage:store},{MLB_FREE_PLAN_CONFIRMED:'yes',BALLDONTLIE_API_KEY:'unit-test-only'});
 try{
  Date.now=()=>now;globalThis.fetch=async(u,opts)=>{calls++;assert.equal(new URL(u).pathname,'/mlb/v1/games');assert.equal(opts.headers.Authorization,'unit-test-only');if(calls===1)return Response.json(data([game()],42));if(calls===2)return Response.json(data([game({status_state:'final',period:9})]));if(calls===3)return Response.json(data([game({status_state:'in_progress'})]));return new Response('',{status:429})};
  const req=new Request('https://internal.invalid/mlb-scores.json');
  assert.equal((await board.fetch(req)).status,503);await board.tick();assert.equal(calls,1);let f=await (await board.fetch(req)).json();assert.equal(f.state,'partial');assert.equal(f.window,null);assert.equal(f.games[0].inning,7);await board.tick();assert.equal(calls,1);
  now+=MLB_POLL_MS;await board.tick();f=await (await board.fetch(req)).json();assert.equal(f.games[0].status,'final');assert.equal(f.live.complete,true);const archive=await (await board.fetch(new Request('https://internal.invalid/day/2026-12-27.json'))).json();assert.equal(archive.games[0].homeScore,3);
  now+=MLB_POLL_MS;await board.tick();f=await (await board.fetch(req)).json();assert.equal(f.games[0].status,'final');assert.equal(f.window.complete,true);assert.equal(calls,3);
  now+=3600000;await board.tick();f=await (await board.fetch(req)).json();assert.equal(f.state,'upstream_backoff');assert.equal(f.games[0].status,'final');const s=await store.get('mlb-v1');assert.equal(s.nextAt,now+MLB_BACKOFF_MS);await board.tick();assert.equal(calls,4);
  assert.equal((await worker.fetch(new Request('https://public.invalid/tick',{method:'POST'}),{})).status,404);assert.equal((await worker.fetch(new Request('https://public.invalid/mlb-scores.json',{headers:{Origin:'https://other.invalid'}}),{})).status,403);
 }finally{globalThis.fetch=realFetch;Date.now=realNow}
});
test('disabled Worker makes zero provider calls and GET never kicks sync',async()=>{const b=new MlbBoard({storage:new Store()},{MLB_FREE_PLAN_CONFIRMED:'no'});assert.equal((await b.fetch(new Request('https://internal.invalid/tick',{method:'POST'}))).status,204);assert.equal((await b.fetch(new Request('https://internal.invalid/mlb-scores.json'))).status,503)});

test('future season uses month batches and does not run ahead of daily score updates',()=>{
 const months=mlbFutureMonths(t0);assert.equal(months[0],'2027-02');assert.equal(months.at(-1),'2027-11');assert.deepEqual(mlbMonthRange('2028-02'),{from:'2028-02-01',to:'2028-02-29'});assert.throws(()=>mlbMonthRange('2027-13'));
 const s={day:'2026-12-27',calls:1,nextAt:t0,games:[],windowAt:t0+3600000,liveAt:t0+3600000,window:{...mlbRange(t0)}};
 assert.deepEqual(nextMlbRequest(s,t0),{kind:'month',month:'2027-03',day:'2026-12-27',calls:1});
 assert.equal(nextMlbRequest({...s,liveAt:t0},t0).kind,'live');
 assert.equal(nextMlbRequest({...s,windowAt:t0},t0).kind,'window');
 assert.equal(nextMlbRequest({...s,monthDue:{'2027-03':t0+86400000}},t0).month,'2027-02')
});
test('season month pagination preserves validated historical observations and cannot claim coverage early',async()=>{
 const realFetch=globalThis.fetch,realNow=Date.now;let now=t0,calls=0;const store=new Store(),b=new MlbBoard({storage:store},{MLB_FREE_PLAN_CONFIRMED:'yes',BALLDONTLIE_API_KEY:'test-key'});
 try{
  Date.now=()=>now;
  globalThis.fetch=async u=>{calls++;const dates=new URL(u).searchParams.getAll('dates[]');if(calls===1){assert.equal(dates[0],'2026-12-12');return Response.json(data([]))}
   assert.equal(dates[0],'2027-02-28');
   return Response.json(data([game({id:1000+calls,season:2027,season_type:'regular',date:'2027-03-25T01:00:00Z',status_state:'scheduled'})],calls===2?5:null))};
  const req=new Request('https://internal.invalid/month/2027-03.json');
  assert.equal((await b.fetch(req)).status,404);await b.tick();now+=MLB_POLL_MS;await b.tick();
  let p=assertMlbMonthPacket(await (await b.fetch(req)).json(),'2027-03',now);
  assert.equal(p.scanning,true);assert.equal(p.coverage,null);assert.equal(p.games[0].homeScore,null);assert.equal(p.games.length,1);
  now+=MLB_POLL_MS;await b.tick();p=assertMlbMonthPacket(await (await b.fetch(req)).json(),'2027-03',now);
  assert.equal(p.scanning,false);assert.equal(p.coverage.complete,true);assert.equal(p.games.length,2);assert.equal(calls,3);
  assert.throws(()=>assertMlbMonthPacket(p,'2027-04',now));assert.equal((await b.fetch(new Request('https://internal.invalid/month/2099-13.json'))).status,404)
 }finally{globalThis.fetch=realFetch;Date.now=realNow}
});
test('only scoped authenticated bootstrap can invoke internal scheduler, alarm independently renews',async()=>{
 const token='a'.repeat(64);let ticks=0;const env={MLB_FREE_PLAN_CONFIRMED:'yes',BALLDONTLIE_API_KEY:'unit-test-only',MLB_BOOTSTRAP_TOKEN:token,MLB_BOARD:{idFromName:()=>1,get:()=>({fetch:async(url,opt)=>{assert.match(url,/internal.invalid\/tick/);assert.equal(opt.method,'POST');ticks++;return new Response(null,{status:204})}})}};
 const req=t=>new Request('https://example.invalid/__bootstrap',{method:'POST',headers:{Authorization:'Bearer '+t}});
 assert.equal((await worker.fetch(req('b'.repeat(64)),env)).status,404);assert.equal(ticks,0);
 assert.equal((await worker.fetch(req(token),env)).status,204);assert.equal(ticks,1);
 const store=new Store();let alarmAt=0;store.setAlarm=async at=>{alarmAt=at};const board=new MlbBoard({storage:store},env);let watchdog=0;board.tick=async()=>{watchdog++};await board.alarm();assert.equal(watchdog,1);assert.ok(alarmAt>Date.now()+120000);
 assert.equal((await worker.fetch(req(token),{...env,MLB_FREE_PLAN_CONFIRMED:'no'})).status,404)
});

test('MLB partial reads do not remove prior rows and nested source revisions cannot turn back the final',()=>{
 const a=normalizeMlbGame(game({status_state:'final',period:9}),iso(t0));
 const b=normalizeMlbGame(game({id:43,status_state:'scheduled',date:'2027-01-02T08:00:00Z'}),iso(t0));
 const repair={...a,revision:{homeScore:4,awayScore:0,startAt:a.startAt,observedAt:iso(t0+240000)}};
 const initial=mergeMlbRows([a,b],[repair]).rows;
 assert.equal(initial.length,2);assert.equal(initial.find(g=>g.id===a.id).revision.homeScore,4);
 const oldCorrection=normalizeMlbGame(game({status_state:'final',home_team_data:{runs:8}}),iso(t0+120000));
 const retained=mergeMlbRows(initial,[oldCorrection]).rows;
 assert.equal(retained.find(g=>g.id===a.id).homeScore,3);
 assert.equal(retained.find(g=>g.id===a.id).revision.homeScore,4);
 assert.equal(mergeMlbRows(retained,[]).rows.length,2);
 const envelope={schema:MLB_FEED_SCHEMA,state:'ok',observedAt:iso(t0+240000),lastAttemptAt:null,window:null,live:null,games:[repair]};
 assert.equal(assertMlbFeed(envelope,t0+240000).games.length,1);
 assert.throws(()=>assertMlbFeed({...envelope,games:[{...repair,revision:{...repair.revision,observedAt:iso(t0+300000)}}]},t0+240000),/Invalid final revision/);
});

test('official 2027 announcement does not convert an empty free-feed month into no games',()=>{
 assert.match(mlbPublishedMonth('2027-03').label,/官方已公布/);
 assert.equal(mlbPublishedMonth('2027-01'),null);
 assert.match(mlbMonthStatus({coverage:{complete:true},scanning:false,games:[]},'2027-03'),/尚未回傳逐場/);
 assert.match(mlbMonthStatus({coverage:{complete:true},scanning:false,games:[{}]},'2027-03'),/1 場/);
 assert.match(mlbMonthStatus({coverage:{complete:false},scanning:false,games:[]},'2027-03'),/待補查/);
 assert.match(mlbMonthStatus(null,'2027-03'),/待匯入/);
 assert.match(mlbMonthStatus({scanning:true},'2027-03'),/分批匯入中/);
});

test('season-index uses documented free endpoint; rejects wrong season and preserves month coverage',async()=>{
 const now0=t0,months=mlbFutureMonths(now0),monthDue=Object.fromEntries(months.map(m=>[m,now0+86400000]));
 const store=new Store(),b=new MlbBoard({storage:store},{MLB_FREE_PLAN_CONFIRMED:'yes',BALLDONTLIE_API_KEY:'test-only'});
 const original=globalThis.fetch,realNow=Date.now;let now=now0,n=0;
 const sourceGame=game({id:2000,season:2027,season_type:'regular',date:'2027-03-25T01:00:00Z',status_state:'scheduled'});
 const old={schema:'arena-pulse-mlb-month-v1',month:'2027-03',observedAt:iso(now),coverage:{...mlbMonthRange('2027-03'),observedAt:iso(now),complete:true,rejected:0},scanning:false,games:[]};
 try{
  Date.now=()=>now;
  await store.put('month:2027-03',old);
  await store.put('mlb-v1',{day:'2026-12-27',calls:15,nextAt:now,liveAt:now+3600000,windowAt:now+3600000,liveScan:null,windowScan:null,games:[],monthDue,window:{...mlbRange(now),observedAt:iso(now),complete:true,rejected:0},live:null,state:'ok',observedAt:iso(now),lastAttemptAt:null});
  assert.equal(nextMlbRequest(await store.get('mlb-v1'),now).kind,'season');
  globalThis.fetch=async u=>{n++;const q=new URL(u);assert.deepEqual(q.searchParams.getAll('seasons[]'),['2027']);assert.equal(q.searchParams.getAll('dates[]').length,0);return Response.json(data([sourceGame],n===1?5:null))};
  await b.tick();let packet=await store.get('month:2027-03');assert.equal(packet.games.length,1);assert.deepEqual(packet.coverage,old.coverage);
  now+=MLB_POLL_MS;await b.tick();const f=await (await b.fetch(new Request('https://internal.invalid/mlb-scores.json'))).json();assert.equal(f.seasonIndex.pages,2);assert.equal(f.seasonIndex.complete,true);assert.equal((await store.get('month:2027-03')).games.length,1);
  assert.equal(nextMlbRequest(await store.get('mlb-v1'),now+MLB_POLL_MS),null);
  assert.equal(normalizeMlbSeasonPage(data([{...sourceGame,season:2026}]),2027,iso(now)).rejected,1);
  assert.equal(makeMlbSeasonURL(2027).searchParams.get('seasons[]'),'2027');
  const state=await store.get('mlb-v1');assert.equal(nextMlbRequest({...state,liveAt:now,nextAt:now},now).kind,'live');
 }finally{globalThis.fetch=original;Date.now=realNow}
});


test('monthly and season-index discoveries save permanent finals by original date, never overwrite or duplicate',async()=>{
 const store=new Store(),board=new MlbBoard({storage:store},{MLB_FREE_PLAN_CONFIRMED:'yes',BALLDONTLIE_API_KEY:'unit-test-only'});
 const now=Date.parse('2027-04-02T08:00:00Z'),at=iso(now);
 const original=normalizeMlbGame(game({id:777,season:2027,season_type:'regular',date:'2027-03-30T05:00:00Z',status_state:'final',period:9}),at);
 const state={},q={month:'2027-03',...mlbMonthRange('2027-03'),pages:0,rejected:0};
 // No API request is made; this is the already accepted calendar page.
 await board.saveMonth(state,q,{rows:[original],next:null,rejected:0},at,now);
 let day=await store.get('final:2027-03-30');assert.equal(day.games.length,1);assert.equal(day.games[0].homeScore,3);
 const moved=normalizeMlbGame(game({id:777,season:2027,season_type:'regular',date:'2027-04-01T05:00:00Z',status_state:'final',period:9,home_team_data:{runs:4}}),iso(now+120000));
 await board.saveSeason(state,{year:2027,pages:0,rejected:0,received:0},{rows:[moved],next:null,rejected:0},iso(now+120000),now+120000);
 day=await store.get('final:2027-03-30');assert.equal(day.games.length,1);assert.equal(day.games[0].homeScore,3);assert.equal(day.games[0].revision.homeScore,4);
 assert.equal(await store.get('final:2027-04-01'),undefined);assert.equal(await store.get('month:2027-04'),undefined);
 const stored=await store.get('final-id:'+original.id);assert.equal(stored.date,'2027-03-30');
 await board.persistFinals([moved],iso(now+120000));assert.deepEqual(await store.get('final:2027-03-30'),day);
});

test('public feed allows only the exact production and analyst preview origins',async()=>{
 const production='https://arena-pulse-omega.vercel.app',preview='https://arena-pulse-git-analyst-center-development-zk98.vercel.app',path='/mlb-scores.json';
 let reads=0;const env={MLB_BOARD:{idFromName:x=>x,get:()=>({fetch:async url=>{reads++;assert.equal(url,'https://internal.invalid'+path);return Response.json({ok:true})}})}};
 for(const origin of [production,preview,null]){const r=await worker.fetch(new Request('https://public.invalid'+path,{headers:origin===null?{}:{Origin:origin}}),env);assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin??production);assert.equal(r.headers.get('Vary'),'Origin');assert.deepEqual(await r.json(),{ok:true})}
 for(const origin of [preview+'.example.com','https://unrelated-preview.vercel.app','null']){const r=await worker.fetch(new Request('https://public.invalid'+path,{headers:{Origin:origin}}),env);assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null)}
 assert.equal(reads,3);
});
