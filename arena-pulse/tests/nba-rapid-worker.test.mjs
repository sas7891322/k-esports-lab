import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {NbaScoreboard,nextRequest,samplingInterval,reconcileRapid,SAMPLE_MS,IDLE_MS,MAX_DAILY_CALLS,SITE_ORIGIN,ANALYST_PREVIEW_ORIGIN,LIVE_PATH,CLOCK_PATH,default as worker} from '../workers/nba-live/worker.mjs';
import {createFeed} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {NBA_RAPID_FEED_URL} from '../public/nba-live-config.mjs';
import {fetchRapidFeed,readBoardFeed,validRapidUrl,RAPID_ENABLED,RAPID_POLL_MS,stalledLiveRows,recoverStalledRows,applyNbaBoardRead} from '../public/nba-rapid-feed.mjs';

const at=Date.parse('2026-12-27T05:00:00Z'),iso=t=>new Date(t).toISOString();
const url='https://arena-pulse-nba-live.fixture.workers.dev/nba-scores.json'; // fictional test host; never fetched
const reply=p=>new Response(JSON.stringify(p));
const snap=(t=at)=>{
 const ss=structuredClone(nbaAutoHistory).filter(s=>['2026-12-26','2026-12-27','2026-12-28'].includes(s.date));
 for(const date of ['2026-12-26','2026-12-27','2026-12-28'])if(!ss.some(s=>s.date===date))ss.push({schemaVersion:1,source:'bdl-nba',date,syncedAt:iso(t),events:[]});
 for(const s of ss){s.syncedAt=iso(t);for(const g of s.events)g.updatedAt=iso(t)}
 const g=ss.find(s=>s.date==='2026-12-27').events[0];
 Object.assign(g,{status:'live',homeScore:77,awayScore:70,stage:'第 3 節 · 02:00'});
 return ss;
};
const feed=createFeed(snap());
const packet=t=>({schema:'nba-auto-provider-v1',requests:1,observedAt:iso(t),snapshots:snap(t)});
test('30s client target, 31s provider spacing, hard daily cap and longer idle cadence',()=>{
 assert.equal(RAPID_POLL_MS,30000);assert.equal(SAMPLE_MS,31000);
 const s={day:'2026-12-27',calls:1,nextAt:at+SAMPLE_MS};
 assert.equal(nextRequest(s,at+30000).allowed,false);assert.equal(nextRequest(s,at+SAMPLE_MS).allowed,true);
 assert.equal(nextRequest({...s,calls:MAX_DAILY_CALLS},at+SAMPLE_MS).allowed,false);
 assert.equal(nextRequest({...s,calls:MAX_DAILY_CALLS},Date.parse('2026-12-28T00:00:00Z')).allowed,true);
 assert.equal(samplingInterval(feed,at),SAMPLE_MS);
 assert.equal(samplingInterval({snapshots:[]},at),IDLE_MS);
});
test('worker preserves missing and conflicting scores without refreshing their timestamps',()=>{
 const next=packet(at+SAMPLE_MS),day=next.snapshots.find(s=>s.date==='2026-12-27');
 day.events[0].homeScore=2;const missing=day.events.pop();
 const merged=reconcileRapid(feed,next,at+SAMPLE_MS);
 const rows=merged.snapshots.find(s=>s.date===day.date).events;
 assert.equal(rows.find(g=>g.id===day.events[0].id).homeScore,77);
 assert.equal(rows.find(g=>g.id===day.events[0].id).updatedAt,iso(at));
 assert.equal(rows.find(g=>g.id===missing.id).updatedAt,iso(at));
});
test('rapid fetch is bounded, rejects nonfixed host, stale or malformed snapshots and never carries credentials',async()=>{
 let calls=0;
 const read=async(u,o)=>{calls++;assert.equal(u,url);assert.equal(o.credentials,'omit');assert.equal(o.redirect,'error');assert.equal(o.headers,undefined);return reply(feed)};
 assert.deepEqual(await fetchRapidFeed({url,now:at,fetcher:read}),feed);
 await assert.rejects(fetchRapidFeed({url,now:at+90000,fetcher:read}),/RAPID_STALE/);
 await assert.rejects(fetchRapidFeed({url:'https://example.com/nba-scores.json',now:at,fetcher:read}),/RAPID_DISABLED/);
 assert.equal(calls,2);assert.equal(validRapidUrl(url+'?foo=1'),false);
});
test('rapid failure reads fallback no more than five-minute cadence; no fabricated data',async()=>{
 let fallbacks=0,last=-Infinity;const opts={rapid:true,rapidRead:async()=>{throw Error('offline')},fallbackRead:async()=>{fallbacks++;return feed},onFallback:t=>{last=t}};
 assert.equal((await readBoardFeed({...opts,now:at,lastFallback:last})).mode,'fallback');
 assert.equal((await readBoardFeed({...opts,now:at+30000,lastFallback:last})).mode,'retained');
 assert.equal((await readBoardFeed({...opts,now:at+300000,lastFallback:last})).mode,'fallback');
 assert.equal(fallbacks,2);
 assert.equal((await readBoardFeed({...opts,rapidRead:async()=>feed,now:at,lastFallback:last})).mode,'rapid');
});
test('public Worker only reads fixed singleton and disallows external kick, queries and other browser origins',async()=>{
 let reads=0;const health={schema:'arena-pulse-nba-clock-health-v1',source:'BALLDONTLIE Games',observedAt:iso(at),live:0,withClock:0,counts:{}};const env={NBA_SCOREBOARD:{idFromName:n=>{assert.equal(n,'arena-pulse-nba-v1');return n},get:()=>({fetch:async u=>{reads++;assert.ok(['https://internal.invalid'+LIVE_PATH,'https://internal.invalid'+CLOCK_PATH].includes(u));return reply(u.endsWith(CLOCK_PATH)?health:feed)}})}};
 let r=await worker.fetch(new Request(url,{headers:{Origin:SITE_ORIGIN}}),env);
 assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),SITE_ORIGIN);assert.equal(r.headers.get('X-Robots-Tag'),'noindex, nofollow, noarchive');assert.deepEqual(await r.json(),feed);
 const clockUrl=url.replace(LIVE_PATH,CLOCK_PATH);r=await worker.fetch(new Request(clockUrl),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),health);
 for(const [target,init] of [[clockUrl+'?x=1',{}],[clockUrl,{method:'POST'}],[clockUrl,{headers:{Origin:'https://example.com'}}],[url+'?x=1',{}],[url.replace(LIVE_PATH,'/kick'),{method:'POST'}],[url,{headers:{Origin:'https://example.com'}}]])assert.ok((await worker.fetch(new Request(target,init),env)).status>=400);
 r=await worker.fetch(new Request(url,{headers:{Origin:ANALYST_PREVIEW_ORIGIN}}),env);assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),ANALYST_PREVIEW_ORIGIN);assert.equal(r.headers.get('Vary'),'Origin');assert.deepEqual(await r.json(),feed);
 r=await worker.fetch(new Request(clockUrl,{headers:{Origin:ANALYST_PREVIEW_ORIGIN}}),env);assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),ANALYST_PREVIEW_ORIGIN);
 for(const o of [ANALYST_PREVIEW_ORIGIN+'.example.com','https://unrelated-preview.vercel.app','null']){r=await worker.fetch(new Request(url,{headers:{Origin:o}}),env);assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null)}
 assert.equal(reads,4);
 const offline={NBA_SCOREBOARD:{idFromName:()=>{throw Error('offline')}}};
 for(const origin of [SITE_ORIGIN,ANALYST_PREVIEW_ORIGIN]){r=await worker.fetch(new Request(url,{headers:{Origin:origin}}),offline);assert.equal(r.status,503);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin);assert.equal(r.headers.get('Vary'),'Origin')}
});
test('single object blocks public-triggered calls, persists rate guard, samples live progress and backs off on 429',async()=>{
 const originalFetch=globalThis.fetch,originalNow=Date.now;let t=at,alarm=null,calls=0,rateLimited=false;
 const data=new Map(),store={get:async k=>structuredClone(data.get(k)),put:async(k,v)=>data.set(k,structuredClone(v)),getAlarm:async()=>alarm,setAlarm:async v=>{alarm=v}};
 const env={BALLDONTLIE_API_KEY:'fake-test-key',NBA_FREE_PLAN_CONFIRMED:'yes'};
 const g={id:123,date:'2026-12-27',season:2026,datetime:'2026-12-27T03:00:00Z',home_team:{id:1,full_name:'Atlanta Hawks'},visitor_team:{id:2,full_name:'Boston Celtics'},home_team_score:77,visitor_team_score:70,status:'3rd Qtr',period:3,time:'02:00',postseason:false};
 try{
  Date.now=()=>t;
  globalThis.fetch=async(u,o)=>{calls++;assert.equal(u.origin,'https://api.balldontlie.io');assert.equal(o.headers.Authorization,'fake-test-key');return rateLimited?new Response('',{status:429}):reply({data:[{...g,home_team_score:77+calls}],meta:{next_cursor:null,per_page:100}})};
  const obj=new NbaScoreboard({storage:store},env);
  assert.equal((await obj.fetch(new Request('https://internal.invalid'+LIVE_PATH))).status,503);
  assert.equal((await obj.fetch(new Request('https://internal.invalid'+CLOCK_PATH))).status,503);
  assert.equal(calls,0);
  await obj.fetch(new Request('https://internal.invalid/kick',{method:'POST'}));assert.equal(alarm,t);assert.equal(calls,0);
  await obj.alarm();assert.equal(calls,1);assert.equal(alarm,t+SAMPLE_MS);
  const first=await (await obj.fetch(new Request('https://internal.invalid'+LIVE_PATH))).json();
  assert.equal(first.snapshots.flatMap(s=>s.events)[0].stage,'第 3 節 · 02:00');assert.ok(!JSON.stringify(first).includes('fake-test-key'));
  const h=await(await obj.fetch(new Request('https://internal.invalid'+CLOCK_PATH))).json();assert.equal(h.withClock,1);assert.equal(h.counts.colon,1);assert.equal(h.live,1);assert.equal(h.observedAt,first.observedAt);assert.ok(!JSON.stringify(h).includes('fake-test-key'));assert.equal(calls,1);
  await new NbaScoreboard({storage:store},env).alarm();assert.equal(calls,1);
  t+=SAMPLE_MS;await obj.alarm();assert.equal(calls,2);
  const second=await (await obj.fetch(new Request('https://internal.invalid'+LIVE_PATH))).json();
  assert.equal(second.snapshots.flatMap(s=>s.events)[0].homeScore,79);
  t+=SAMPLE_MS;rateLimited=true;await obj.alarm();assert.equal(calls,3);assert.equal(alarm,t+300000);
  assert.deepEqual(await (await obj.fetch(new Request('https://internal.invalid'+LIVE_PATH))).json(),second);
  assert.equal((await(await obj.fetch(new Request('https://internal.invalid'+CLOCK_PATH))).json()).observedAt,second.observedAt);
  const off=new NbaScoreboard({storage:store},{...env,NBA_FREE_PLAN_CONFIRMED:'no'});
  t+=300000;await off.alarm();assert.equal(calls,3);assert.equal((await off.fetch(new Request('https://internal.invalid'+LIVE_PATH))).status,503);
 }finally{globalThis.fetch=originalFetch;Date.now=originalNow}
});
test('activated browser endpoint is fixed; deployment default is fail-closed; no provider direct in browser or secret in Wrangler config',()=>{
 assert.equal(NBA_RAPID_FEED_URL,"https://arena-pulse-nba-live.sas7891322.workers.dev/nba-scores.json");assert.equal(RAPID_ENABLED,true);
 const conf=readFileSync('workers/nba-live/wrangler.toml','utf8');
 assert.match(conf,/NBA_FREE_PLAN_CONFIRMED = "no"/);assert.match(conf,/new_sqlite_classes = \["NbaScoreboard"\]/);
 assert.doesNotMatch(conf,/BALLDONTLIE_API_KEY\s*=/);
});

test('fresh rapid feed with a stalled live row checks the existing backup at most every five minutes',async()=>{
 const now=at+180000,ps=snap(now);
 ps.find(s=>s.date==='2026-12-27').events[0].updatedAt=iso(at);const primary=createFeed(ps);
 assert.equal(stalledLiveRows(primary,now).length,1);
 let count=0,last=-Infinity;
 const opts={rapid:true,rapidRead:async()=>primary,fallbackRead:async()=>{count++;return feed},onFallback:t=>{last=t}};
 const first=await readBoardFeed({...opts,now,lastFallback:last});
 assert.equal(first.mode,'rapid');assert.equal(first.partialFallback,true);assert.equal(count,1);
 const second=await readBoardFeed({...opts,now:now+30000,lastFallback:last});
 assert.equal(second.partialFallback,undefined);assert.equal(count,1);
 const healthy=createFeed(snap(now));await readBoardFeed({...opts,rapidRead:async()=>healthy,now,lastFallback:-Infinity});assert.equal(count,1);
});
test('newer individual final in globally older backup recovers only the stalled game',()=>{
 const now=at+180000,pp=snap(now),prior=pp.find(s=>s.date==='2026-12-27').events[0];
 prior.updatedAt=iso(at);const primary=createFeed(pp);
 const bp=snap(at+120000),candidate=bp.find(s=>s.date==='2026-12-27').events[0];
 Object.assign(candidate,{status:'final',homeScore:100,awayScore:90,stage:'例行賽'});
 const backup=createFeed(bp),result=recoverStalledRows(primary,backup,now);
 assert.equal(result.count,1);assert.equal(result.packet.observedAt,primary.observedAt);
 const recovered=result.packet.snapshots.flatMap(s=>s.events).find(g=>g.id===prior.id);
 assert.equal(recovered.status,'final');assert.equal(recovered.updatedAt,candidate.updatedAt);
 assert.deepEqual(result.packet.snapshots.flatMap(s=>s.events).filter(g=>g.id!==prior.id),primary.snapshots.flatMap(s=>s.events).filter(g=>g.id!==prior.id));
 let seen=[];const applied=applyNbaBoardRead({packet:primary,fallbackPacket:backup,partialFallback:true,checkedAt:now},p=>{seen.push(p);return true});
 assert.equal(seen.length,2);assert.equal(applied.recoveredRows,1);assert.equal(applied.usedBackup,false);
});
test('partial backup cannot revive an older row, lower a live score or replace a fresh match',()=>{
 const now=at+180000,pp=snap(now),row=pp.find(s=>s.date==='2026-12-27').events[0];
 row.updatedAt=iso(at);const primary=createFeed(pp),bp=snap(at+120000),candidate=bp.find(s=>s.date==='2026-12-27').events[0];
 Object.assign(candidate,{status:'final',homeScore:76,awayScore:90,stage:'例行賽'});
 assert.equal(recoverStalledRows(primary,createFeed(bp),now).count,0);
 assert.equal(recoverStalledRows(primary,feed,now).count,0);
 candidate.homeScore=100;const healthy=createFeed(snap(now));assert.equal(recoverStalledRows(healthy,createFeed(bp),now).count,0);
});
