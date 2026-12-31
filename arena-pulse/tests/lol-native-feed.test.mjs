import test from 'node:test';
import assert from 'node:assert/strict';
import {LOL_NATIVE_POLL_MS,LOL_NATIVE_URLS,mergeLolNative,readLolNative} from '../public/lol-native-feed.mjs';
import {seriesProgress,savedSeries} from '../public/lol-series-core.mjs';
import {lolBoardRows} from '../public/scoreboard-core.mjs';
// Synthetic edge-case fixtures; never published as real match data.
const now=Date.parse('2027-01-15T18:00:00Z'),modified='2027-01-15T17:59:00Z',oldTime='2027-01-15T01:00:00Z';
const fixture={team_a:'Team Vitality',team_b:'GIANTX',league:'LEC',datetime_utc:'2027-01-15T16:00Z',best_of:3,url:'https://trixcity.lol/event/lec-2027-winter#m910001'};
const result={team_a:'Team Vitality',team_b:'GIANTX',league:'LEC',url:'https://trixcity.lol/match/910001-team-vitality-vs-giantx-2027-01-15',score:'1-0',live:true};
const g={id:'trix:910001',league:'LEC',a:'Team Vitality',b:'GIANTX',date:'2027-01-16',time:'00:00',startUtc:'2027-01-15T16:00:00Z',bestOf:3,status:'scheduled',aScore:null,bScore:null,currentGame:null};
const packet={matches:[g],archivedFinals:[],checkedAt:oldTime,collectionStart:'2026-11-01',sourceUpcomingModified:oldTime,sourceResultsModified:oldTime};
const feed=(...rows)=>({rows,modified});
const byId=p=>p.matches.find(x=>x.id===g.id);
test('source flags and real wins count only, keep Taiwan date, no invented current game',()=>{
 const next=mergeLolNative(packet,{upcoming:feed(fixture),results:feed(result)},{now});
 const live=byId(next);assert.equal(live.date,'2027-01-16');assert.equal(live.status,'live');assert.equal(live.currentGame,null);assert.equal(live.aScore,1);
 assert.match(seriesProgress(live),/已完成 1 局 · 第 2 局待確認/);
 assert.match(seriesProgress({...live,currentGame:2}),/第 2 局（來源提供）/);
 assert.match(seriesProgress({...live,currentGame:3}),/待確認/);
 const row=lolBoardRows(next,now)[0];assert.equal(row.kind,'pending');assert.match(row.status,/非即時/);assert.equal(row.stamp,modified);
 assert.equal(byId(packet).status,'scheduled');
});
test('orientation reversal and result final; no final regression or unreviewed correction',()=>{
 const reversed={...result,team_a:result.team_b,team_b:result.team_a,score:'1-2',live:false};
 const final=mergeLolNative(packet,{results:feed(reversed)},{now});
 assert.equal(byId(final).status,'final');assert.equal(byId(final).aScore,2);assert.equal(byId(final).bScore,1);
 const newer={modified:'2027-01-15T18:01:00Z',rows:[{...result,score:'0-2',live:false}]};
 const p=mergeLolNative(final,{results:newer},{now:now+120000});assert.deepEqual(byId(p),byId(final));assert.equal(savedSeries(p).length,1);
});
test('duplicate, identity mismatch, clinched live, malformed or older input never overwrite safe data',()=>{
 for(const rows of [[result,result],[{...result,team_a:'other'}],[{...result,score:'2-0'}],[{...result,score:'1-0',live:false}]]){
  const p=mergeLolNative(packet,{results:feed(...rows)},{now});assert.deepEqual(byId(p),g);
 }
 assert.deepEqual(byId(mergeLolNative(packet,{results:{rows:[result],modified:oldTime}},{now})),g);
 assert.deepEqual(byId(mergeLolNative(packet,{results:{rows:[result],modified:'2099-01-01T00:00:00Z'}},{now})),g);
});
test('missing live row only becomes unconfirmed, retains previous observation',()=>{
 const live=mergeLolNative(packet,{results:feed(result)},{now});
 const p=mergeLolNative(live,{results:{modified:'2027-01-15T18:01:00Z',rows:[{...result,url:'https://trixcity.lol/match/910002-other-vs-other-2027-01-15',team_a:'A',team_b:'B',score:'2-0',live:false}]}},{now:now+120000});
 assert.equal(byId(p).status,'unconfirmed');assert.deepEqual(byId(p).lastLiveScore,[1,0]);assert.equal(byId(p).aScore,null);
});
test('new published fixtures admitted by source ID and actual UTC; no fabricated result time',()=>{
 const p=mergeLolNative({...packet,matches:[]},{upcoming:feed({...fixture,datetime_utc:'2027-01-18T17:00Z'})},{now});assert.equal(p.matches[0].date,'2027-01-19');assert.equal(p.matches[0].time,'01:00');assert.equal(p.matches[0].status,'scheduled');
 const q=mergeLolNative({...packet,matches:[]},{results:feed({...result,score:'2-0',live:false})},{now});
 assert.equal(q.matches[0].date,null);assert.equal(q.matches[0].sourceDate,'2027-01-15');assert.equal(q.matches[0].status,'final');
});
test('read only two fixed CORS paths, respect source cache, report HTTP check versus source publication; partial error retains matches',async()=>{
 assert.equal(LOL_NATIVE_POLL_MS,900000);const hits=[];
 const next=await readLolNative(packet,{now,fetcher:async(url,opt)=>{
  hits.push(url);assert.equal(opt.cache,'default');assert.equal(opt.credentials,'omit');assert.equal(opt.redirect,'error');
  if(url===LOL_NATIVE_URLS.upcoming)return new Response('error',{status:503});
  return new Response(JSON.stringify({matches:[result]}),{headers:{'last-modified':new Date(modified).toUTCString()}});
 }});
 assert.deepEqual(hits,Object.values(LOL_NATIVE_URLS));assert.equal(next.nativeAvailable.upcoming,false);assert.equal(next.nativeAvailable.results,true);assert.equal(next.nativeCheckedAt,new Date(now).toISOString());assert.equal(next.sourceResultsModified,modified);assert.equal(byId(next).status,'live');
 await assert.rejects(readLolNative(packet,{now,fetcher:async()=>new Response('{}',{status:500})}),/LOL_NATIVE_UNAVAILABLE/);
});
test('older publication from HTTP is reported separately from successful fetch; never replaces accepted facts',async()=>{
 const before=mergeLolNative(packet,{results:feed(result)},{now});
 const reply=await readLolNative(before,{now:now+120000,fetcher:async(url)=>new Response(JSON.stringify({matches:[url===LOL_NATIVE_URLS.upcoming?fixture:{...result,score:'0-0'}]}),{headers:{'last-modified':new Date(oldTime).toUTCString()}})});
 assert.equal(reply.nativePublicationState.results,'older');assert.equal(reply.nativeAvailable.results,false);
 assert.equal(reply.nativePublicationState.upcoming,'unchanged');assert.equal(reply.nativeAvailable.upcoming,true);
 assert.equal(byId(reply).aScore,1);assert.equal(reply.sourceResultsModified,modified);
});
test('rejected newer result must not refresh old live row timestamp; stale display never asserts current game',()=>{
 const initial={...packet,matches:[{...g,status:'live',aScore:1,bScore:0,liveObservedAt:oldTime,currentGame:2}]};
 const reply=mergeLolNative(initial,{results:feed({...result,score:'0-0'})},{now});
 assert.equal(byId(reply).sourcePublishedAt,oldTime);assert.equal(byId(reply).aScore,1);
 const row=lolBoardRows(reply,now)[0];
 assert.match(row.status,/現況待更新/);assert.match(row.progress,/目前局數待更新/);assert.equal(row.stamp,oldTime);
});
test('withdrawn scheduled ID is retained as unconfirmed only after both newer clean match publications',()=>{
 const upcomingOther={...fixture,url:'https://trixcity.lol/event/lec-2027-winter#m910002',datetime_utc:'2027-01-20T16:00Z'};
 const resultOther={...result,url:'https://trixcity.lol/match/910003-other-result-2027-01-15',score:'2-0',live:false};
 const final={...g,id:'trix:910004',status:'final',aScore:2,bScore:0};
 const base={...packet,matches:[g,final]};
 const p=mergeLolNative(base,{upcoming:feed(upcomingOther),results:feed(resultOther)},{now});
 assert.equal(byId(p).status,'unconfirmed');assert.equal(byId(p).date,g.date);assert.equal(byId(p).startUtc,g.startUtc);
 assert.deepEqual(p.matches.find(x=>x.id===final.id),final);
 for(const feeds of [{upcoming:feed(upcomingOther)},{upcoming:feed(upcomingOther),results:{rows:[resultOther],modified:oldTime}},{upcoming:feed(upcomingOther),results:feed(resultOther,{url:'bad'})}]){
  assert.equal(byId(mergeLolNative(base,feeds,{now})).status,'scheduled');
 }
 const recovered=mergeLolNative(p,{upcoming:{rows:[{...fixture,datetime_utc:'2027-01-21T16:00Z'}],modified:'2027-01-15T18:01:00Z'}},{now:now+120000});
 assert.equal(byId(recovered).status,'scheduled');assert.equal(byId(recovered).previousStartUtc,g.startUtc);
});

test('a resumed series cannot regress last known wins or promote inconsistent final after disappearance',()=>{
 const before={...packet,matches:[{...g,status:'unconfirmed',lastLiveScore:[1,0],lastLiveObservedAt:oldTime}]};
 for(const rec of [{...result,score:'0-0'},{...result,score:'0-2',live:false}]){
  const held=mergeLolNative(before,{results:feed(rec)},{now});assert.equal(byId(held).status,'unconfirmed');assert.deepEqual(byId(held).lastLiveScore,[1,0]);assert.equal(held.nativeQuarantined,1);
  const repeated=mergeLolNative(held,{results:feed(rec)},{now});assert.equal(repeated.nativeQuarantined,1);
 }
 const recovered=mergeLolNative(before,{results:feed({...result,score:'2-0',live:false})},{now});
 assert.equal(byId(recovered).status,'final');assert.equal(byId(recovered).aScore,2);
 const row=lolBoardRows(before,now)[0];assert.match(row.progress,/上次比分 1 : 0（非目前比分）/);assert.deepEqual(row.scores,[null,null]);
});


test('prior live observation cannot be reset to scheduled by a future fixture revision',()=>{
 const live=mergeLolNative(packet,{results:feed(result)},{now});
 const upcoming={modified:'2027-01-15T18:01:00Z',rows:[{...fixture,datetime_utc:'2027-01-20T16:00Z'}]};
 const other={...result,url:'https://trixcity.lol/match/910002-b-vs-a-2027-01-15',team_a:'A',team_b:'B',score:'2-0',live:false};
 const held=mergeLolNative(live,{upcoming},{now:now+120000});
 assert.equal(byId(held).status,'live');
 const missed=mergeLolNative(live,{upcoming,results:{modified:upcoming.modified,rows:[other]}},{now:now+120000});
 assert.equal(byId(missed).status,'unconfirmed');assert.deepEqual(byId(missed).lastLiveScore,[1,0]);
 const repeated=mergeLolNative(missed,{upcoming:{...upcoming,modified:'2027-01-15T18:03:00Z'}},{now:now+240000});
 assert.deepEqual(byId(repeated),byId(missed));assert.equal(byId(repeated).startUtc,g.startUtc);
 const finished=mergeLolNative(repeated,{results:{modified:'2027-01-15T18:04:00Z',rows:[{...result,score:'2-0',live:false}]}},{now:now+300000});
 assert.equal(byId(finished).status,'final');
});
test('unsupported-only result publication cannot withdraw existing live scores',()=>{
 const live=mergeLolNative(packet,{results:feed(result)},{now});
 const other={...result,league:'ACADEMY',url:'https://trixcity.lol/match/910002-b-vs-a-2027-01-15'};
 const held=mergeLolNative(live,{results:{modified:'2027-01-15T18:01:00Z',rows:[other]}},{now:now+120000});
 assert.deepEqual(byId(held),byId(live));
});
