import test from 'node:test';
import assert from 'node:assert/strict';
import {emptySeason,applySeasonPage,checkSeasonArchive,archiveDate,archiveTime,filterSeason,activeSeason,teamLabel,fetchSeason,seasonUrl,combineSeasonViews,upcomingWindow} from '../public/nba-season-core.mjs';
import {collectSeasonPage} from '../core/nba-season-client.mjs';
import {syncSeasonArchive,seasonStore} from '../core/nba-season-store.mjs';
const now=Date.parse('2026-12-27T00:00:00Z'),at=new Date(now).toISOString();
const provider=(id,season=2026,extra={})=>({id,season,date:season+'-12-26',datetime:season+'-12-26T23:00:00Z',home_team:{id:1,full_name:'Boston Celtics'},visitor_team:{id:2,full_name:'Atlanta Hawks'},status:'Final',home_team_score:100,visitor_team_score:99,postseason:false,period:4,...extra});
const response=(data,cursor=null)=>new Response(JSON.stringify({data,meta:{per_page:100,next_cursor:cursor}}));
const collect=(a,rows,cursor=null,clock=()=>now)=>collectSeasonPage({archive:a,key:'fixture-key',confirmedFree:true,clock,fetcher:async(url,opt)=>{assert.equal(url.origin,'https://api.balldontlie.io');assert.equal(url.pathname,'/v1/games');assert.equal(url.searchParams.get('seasons[]'),String(a.season));assert.equal(url.searchParams.get('cursor'),a.cursor===null?null:String(a.cursor));assert.equal(opt.headers.Authorization,'fixture-key');return response(rows,cursor)}});
test('season page cursor and dedup persist across runs; no invented time or Chinese historical identity',async()=>{
 let a=emptySeason(1946,at);
 a=await collect(a,[provider(1,1946,{datetime:null,home_team:{id:3,full_name:'Providence Steamrollers'}})],10);
 assert.equal(a.complete,false);assert.equal(a.cursor,10);assert.equal(archiveTime(a.games[0]),null);assert.equal(archiveDate(a.games[0]),'1946-12-26');assert.equal(teamLabel(a.games[0].home).known,false);
 a=await collect(a,[provider(1,1946,{datetime:null,home_team:{id:3,full_name:'Providence Steamrollers'}}),provider(2,1946)],null);
 assert.equal(a.complete,true);assert.equal(a.games.length,2);assert.equal(archiveDate(a.games[1]),'1946-12-27');
});
test('future batch includes all pages, dates and status; null scores, no artificial calendar time',async()=>{
 let a=await collect(emptySeason(2026,at),[provider(3,2026,{date:'2027-01-10',datetime:'2027-01-10T23:00:00Z',status:'7:00 pm ET'})],5);
 a=await collect(a,[provider(4,2026,{date:'2027-02-01',datetime:null,status_state:'postponed',status:'Postponed',home_team_score:null,visitor_team_score:null})],null);
 assert.equal(filterSeason(a,{mode:'future',today:'2026-12-27'}).length,2);assert.equal(filterSeason(a,{date:'2027-01-11'}).length,1);assert.equal(a.games[0].homeScore,null);assert.equal(a.games[1].status,'postponed');
});
test('score correction retained as candidate; verified previous final unchanged',async()=>{
 let a=await collect(emptySeason(2026,at),[provider(1)],10);
 a=await collect(a,[provider(1,2026,{home_team_score:101})],null);
 assert.equal(a.games[0].homeScore,100);assert.equal(a.conflicts[0].homeScore,101);
});
test('malformed data/auth/429, cursor loop stop without publishing partial page',async()=>{
 const a=await collect(emptySeason(2026,at),[provider(1)],10);
 await assert.rejects(collect(a,[provider(2)],10),/INVALID_SEASON_PAGE/);
 await assert.rejects(collect(a,[provider(2,2025)]),/UNEXPECTED_PROVIDER_SEASON/);
 await assert.rejects(collectSeasonPage({archive:a,key:'x',confirmedFree:false}),/FREE_PLAN_AND_KEY_REQUIRED/);
 let calls=0;await assert.rejects(collectSeasonPage({archive:a,key:'x',confirmedFree:true,clock:()=>now,fetcher:async()=>{calls++;return new Response('',{status:429})}}),/RATE_LIMIT/);assert.equal(calls,1);
 assert.equal(a.games.length,1);
});
test('scheduler only scans recent and future window and never advances into older seasons',async()=>{
 let t=now;const data=new Map(),queries=[];
 const store={read:async path=>({sha:data.has(path)?'a'.repeat(40):null,data:data.get(path)??null}),write:async(path,value)=>{data.set(path,value);return 'b'.repeat(40)}};
 const run=()=>syncSeasonArchive({key:'x',confirmedFree:true,store,clock:()=>t,sleep:async n=>{t+=n},fetcher:async(url)=>{queries.push([t,url.searchParams.get('seasons[]'),url.searchParams.get('cursor')]);const s=Number(url.searchParams.get('seasons[]'));return response([provider(queries.length,s)],queries.length===1?10:null)}});
 let a=await run();assert.equal(a.season,2026);assert.equal(a.requests,2);assert.equal(a.games,2);assert.equal(a.state,'scan-complete');assert.equal(a.kind,'recent-14-future-30');assert.ok(queries[1][0]-queries[0][0]>=15000);
 a=await run();assert.equal(a.state,'archive-up-to-date');assert.equal(a.requests,0);
 assert.equal(queries.length,2);assert.deepEqual([...data.keys()],['upcoming-2026.json']);
 assert.equal(data.get('upcoming-2026.json').games.length,2);

});
test('public archive read only fixed season paths; missing data not empty; rejects wrong season',async()=>{
 const a=await collect(emptySeason(2026,at),[provider(1)]);
 const data=await fetchSeason(2026,{now,fetcher:async(url,opt)=>{assert.equal(url,seasonUrl(2026));assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'error');return new Response(JSON.stringify(a))}});assert.equal(data.games.length,1);
 assert.equal(await fetchSeason(1946,{fetcher:async()=>new Response('',{status:404})}),null);
 await assert.rejects(fetchSeason(1946,{now,fetcher:async()=>new Response(JSON.stringify(a))}),/SEASON_MISMATCH/);
 assert.throws(()=>seasonUrl('../x'),/INVALID_SEASON/);assert.equal(activeSeason(new Date('2027-01-01T00:00:00Z')),2026);
});
test('store uses only dedicated public repo path and conditional SHA; does not publish key',async()=>{
 const a=await collect(emptySeason(2026,at),[provider(1)]);
 const calls=[];const s=seasonStore('test-secret',async(url,opt)=>{calls.push([url,opt.method]);assert.equal(opt.headers.Authorization,'Bearer test-secret');if(opt.method==='GET')return new Response('',{status:404});const b=JSON.parse(opt.body);assert.equal(b.sha,'a'.repeat(40));assert.ok(!opt.body.includes('test-secret'));assert.equal(JSON.parse(Buffer.from(b.content,'base64')).games.length,1);return new Response(JSON.stringify({content:{path:'seasons/2026.json'},commit:{sha:'b'.repeat(40)}}))});
 assert.equal((await s.read('2026.json')).data,null);await s.write('2026.json',a,'a'.repeat(40));await assert.rejects(s.read('../nba-scores.json'),/INVALID_ARCHIVE_PATH/);assert.equal(calls.length,2);
});

test('rolling recent 14 days and future 30 days queries keep fixed provider window; existing archive deduplicates',async()=>{
 const start=emptySeason(2026,at),win=upcomingWindow(at);assert.deepEqual(win,{startDate:'2026-12-12',endDate:'2027-01-26'});
 let a=await collectSeasonPage({archive:start,key:'x',confirmedFree:true,upcoming:true,clock:()=>now,fetcher:async url=>{assert.equal(url.searchParams.get('start_date'),win.startDate);assert.equal(url.searchParams.get('end_date'),win.endDate);return response([provider(1),provider(2,2026,{date:'2027-01-20',datetime:'2027-01-20T23:00:00Z',status_state:'scheduled'})],null)}});
 const full=await collect(start,[provider(1)],5),view=combineSeasonViews(full,a);assert.equal(view.games.length,2);assert.equal(view.complete,false);assert.equal(view.cursor,5);assert.equal(a.complete,true);
 await assert.rejects(collectSeasonPage({archive:start,key:'x',confirmedFree:true,upcoming:true,clock:()=>now,fetcher:async()=>response([provider(1,2026,{date:'2026-10-01',datetime:null})])}),/UNEXPECTED_PROVIDER_WINDOW/);
});


test('every validated page is committed before requesting the next page and resumes after an interruption',async()=>{
 let t=now,data=null,sha=null,attempts=0,writes=0;
 const receipts=[];
 const store={read:async()=>({data,sha}),write:async(path,value,expected)=>{
  assert.equal(path,'upcoming-2026.json');assert.equal(expected,sha);
  data=structuredClone(value);sha=String(++writes).repeat(40);return String(writes+5).repeat(40);
 }};
 const run=()=>syncSeasonArchive({key:'fixture',confirmedFree:true,store,clock:()=>t,sleep:async n=>{t+=n},onCheckpoint:r=>receipts.push(r),fetcher:async(url)=>{
  attempts++;
  if(attempts===1){assert.equal(writes,0);return response([provider(1)],10)}
  assert.equal(data.cursor,10);assert.equal(writes,1);assert.equal(url.searchParams.get('cursor'),'10');
  if(attempts===2)return new Response('',{status:429});
  return response([provider(1),provider(2)],null);
 }});
 await assert.rejects(run(),/RATE_LIMIT/);
 assert.equal(writes,1);assert.equal(receipts.length,1);assert.equal(receipts[0].cursor,10);
 assert.equal(data.games.length,1);assert.equal(data.complete,false);
 const r=await run();assert.equal(r.state,'scan-complete');assert.equal(r.requests,1);assert.equal(data.games.length,2);
 assert.equal(writes,2);assert.equal(receipts[1].complete,true);assert.equal(attempts,3);
});

test('checkpoint write or inconsistent re-read prevents further provider requests',async()=>{
 for(const failure of ['write','changed','missing']){
  let t=now,data=null,calls=0,writes=0,reads=0;
  const store={read:async()=>{
   reads++;
   if(reads===1||failure==='missing')return {sha:null,data:null};
   return {sha:'a'.repeat(40),data:{...data,cursor:99}};
  },write:async(path,value)=>{writes++;if(failure==='write')throw Error('ARCHIVE_WRITE_FAILED');data=value;return 'b'.repeat(40)}};
  await assert.rejects(syncSeasonArchive({key:'fixture',confirmedFree:true,store,clock:()=>t,sleep:async n=>{t+=n},fetcher:async()=>{calls++;return response([provider(1)],10)}}),/ARCHIVE_(?:WRITE_FAILED|CHECKPOINT_CHANGED|CHECKPOINT_UNAVAILABLE)/);
  assert.equal(calls,1);assert.equal(writes,1);
 }
});

test('one-time rolling scope migration abandons prior cursor, preserves old data, and scans only requested Taiwan dates',async()=>{
 let t=now,old=await collect(emptySeason(2026,at),[provider(9,2026,{date:'2026-10-30',datetime:'2026-10-30T23:00:00Z'})],777),data=old;
 const store={read:async path=>{assert.equal(path,'upcoming-2026.json');return {sha:'a'.repeat(40),data}},write:async(path,value)=>{assert.equal(path,'upcoming-2026.json');data=value;return 'b'.repeat(40)}};
 const r=await syncSeasonArchive({key:'fixture',confirmedFree:true,store,clock:()=>t,sleep:async n=>{t+=n},pages:1,resetWindow:true,fetcher:async url=>{
  assert.equal(url.searchParams.get('cursor'),null);
  assert.equal(url.searchParams.get('start_date'),'2026-12-12');
  assert.equal(url.searchParams.get('end_date'),'2027-01-26');
  return response([provider(10,2026,{date:'2026-12-12',datetime:'2026-12-12T01:00:00Z'}),provider(11,2026,{date:'2026-12-12',datetime:'2026-12-12T23:00:00Z'}),provider(12,2026,{date:'2027-01-20',datetime:'2027-01-20T23:00:00Z',status:'7:00 pm ET',home_team_score:null,visitor_team_score:null})],null);
 }});
 assert.equal(r.state,'scan-complete');assert.equal(r.windowStart,'2026-12-13');assert.equal(r.windowEnd,'2027-01-26');assert.equal(r.windowGames,2);
 assert.deepEqual(data.games.map(g=>g.id),[9,11,12]);assert.equal(data.complete,true);assert.equal(r.nextScanAt,'2026-12-28T00:00:00.000Z');
 assert.deepEqual(filterSeason(data,{mode:'recent',today:'2026-12-27'}).map(g=>g.id),[11]);
});
