import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileAutoHistory,displayHistory} from '../public/nba-auto-core.mjs';
import {createFeed,checkFeed} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {emptySeason,applySeasonPage,combineSeasonViews} from '../public/nba-season-core.mjs';
import {persistDailySeasonRows,syncSeasonArchive} from '../core/nba-season-store.mjs';
import {acceptNbaSeason,selectMatches,nbaDataState,matchById} from '../public/model.mjs';
const copy=structuredClone, at='2026-12-27T05:00:00.000Z', later='2026-12-27T05:10:00.000Z', now=Date.parse(later);
const day='2026-12-27';
function snapshot(stamp=at){const a=copy(nbaAutoHistory.find(s=>s.date===day));a.syncedAt=stamp;for(const g of a.events)g.updatedAt=stamp;return a}
test('one missing or regressed game does not block other live progress, old observation timestamp retained',()=>{
 const one=snapshot();Object.assign(one.events[0],{status:'live',homeScore:66,awayScore:60,stage:'第 3 節 · 04:15'});
 const next=copy(one);next.syncedAt=later;next.events.forEach(g=>g.updatedAt=later);
 next.events[0].homeScore=1;const missing=next.events.pop();Object.assign(next.events[1],{status:'live',homeScore:50,awayScore:49,stage:'第 2 節 · 02:00'});
 const r=reconcileAutoHistory([one],[next],[]);const rows=r.history[0].events;
 assert.equal(r.conflicts.length,1);assert.deepEqual(r.missing,[missing.id]);assert.equal(rows.find(g=>g.id===one.events[0].id).updatedAt,at);assert.equal(rows.find(g=>g.id===missing.id).updatedAt,at);assert.equal(rows.find(g=>g.id===next.events[1].id).homeScore,50);
 assert.deepEqual(checkFeed(createFeed(r.history),{now}).snapshots,r.history);
});
test('source explicit postponement/cancellation and move across Taipei dates, no duplicated game',()=>{
 const one=snapshot(),old=one.events[0],next=copy(one);next.syncedAt=later;next.events.forEach(g=>g.updatedAt=later);const moved=next.events.shift();
 const newDay='2026-12-28';Object.assign(moved,{startAt:'2026-12-28T01:30:00.000Z',date:newDay,time:'09:30',status:'postponed'});
 next.events[0].status='cancelled';
 const r=reconcileAutoHistory([one],[next,{...next,date:newDay,events:[moved]}],[]);
 assert.equal(r.conflicts.length,0);assert.equal(r.history.flatMap(s=>s.events).filter(g=>g.id===old.id).length,1);assert.equal(r.history[0].events[0].status,'postponed');assert.equal(r.history[1].events[0].status,'cancelled');
});
const row=(id,over={})=>({id,season:2026,sourceDate:'2026-12-27',startAt:'2026-12-27T01:00:00.000Z',home:{id:1,name:'Atlanta Hawks'},away:{id:2,name:'Boston Celtics'},status:'final',homeScore:100,awayScore:99,stage:'例行賽',period:4,clock:null,observedAt:at,...over});
test('daily source final survives rolling feed expiry and does not move season cursor',async()=>{
 const initial=applySeasonPage(emptySeason(2026,at),{cursor:null,nextCursor:123,observedAt:at,games:[row(1)]},{now});
 let data=initial;const store={read:async()=>({data,sha:'a'.repeat(40)}),write:async(path,next,sha)=>{assert.equal(path,'2026.json');assert.equal(sha,'a'.repeat(40));data=next;return 'b'.repeat(40)}};
 const result=await persistDailySeasonRows({store,rows:[row(2,{observedAt:later})],observedAt:later,now});
 assert.equal(result[0].final,1);assert.equal(data.games.length,2);assert.equal(data.cursor,123);assert.equal(data.scanStartedAt,at);assert.equal(data.complete,false);
});
test('newer upcoming scheduled row cannot regress an existing live or final season record',()=>{
 const full=applySeasonPage(emptySeason(2026,at),{cursor:null,nextCursor:null,observedAt:at,games:[row(1,{status:'live',period:3,clock:'02:00'})]},{now});
 const future=applySeasonPage(emptySeason(2026,later),{cursor:null,nextCursor:null,observedAt:later,games:[row(1,{status:'scheduled',homeScore:null,awayScore:null,period:0,observedAt:later})]},{now});
 assert.equal(combineSeasonViews(full,future).games[0].status,'live');
});
test('main NBA date board reads archive fallback, no guessed time, and no zero-game claim from partial scan',()=>{
 const r=row(90123,{sourceDate:'2026-11-20',startAt:null});
 const a=applySeasonPage(emptySeason(2026,at),{cursor:null,nextCursor:123,observedAt:at,games:[r]},{now});
 assert.equal(acceptNbaSeason(a,now),true);
 const games=selectMatches({sport:'basketball',date:'2026-11-20'});
 assert.equal(games.length,1);assert.equal(games[0].time,null);assert.equal(games[0].homeScore,100);assert.equal(games[0].autoDisplay,true);assert.equal(matchById('bdl-nba:90123').settlementAllowed,false);
 assert.equal(nbaDataState('2026-11-21',now).kind,'unavailable');
 assert.equal(selectMatches({sport:'basketball',date:day}).length,8);
});
test('second failed season page preserves first page cursor, no retry',async()=>{
 let t=now,saved=null,calls=0;
 const store={read:async()=>({data:saved,sha:saved?'a'.repeat(40):null}),write:async(path,data)=>{saved=data;return 'b'.repeat(40)}};
 await assert.rejects(syncSeasonArchive({key:'x',confirmedFree:true,store,clock:()=>t,sleep:async n=>{t+=n},fetcher:async()=>{calls++;return calls===1?new Response(JSON.stringify({data:[{id:1,season:2026,date:'2026-12-27',datetime:'2026-12-27T10:00:00Z',home_team:{id:1,full_name:'Atlanta Hawks'},visitor_team:{id:2,full_name:'Boston Celtics'},status:'7:00 pm ET'}],meta:{per_page:100,next_cursor:10}})):new Response('',{status:429})}}),/RATE_LIMIT/);
 assert.equal(calls,2);assert.equal(saved.cursor,10);assert.equal(saved.games.length,1);
});

import {collectAuto} from '../core/nba-auto-client.mjs';
test('production observation saves explicit undated postponement in archive, never invents local tip time',async()=>{
 const base={season:2026,date:'2026-12-27',home_team:{id:1,full_name:'Atlanta Hawks'},visitor_team:{id:2,full_name:'Boston Celtics'},home_team_score:0,visitor_team_score:0,period:0};
 const packet=await collectAuto({key:'fixture',confirmedFree:true,includeSeasonRows:true,clock:()=>now,fetcher:async()=>({ok:true,json:async()=>({data:[{...base,id:8,datetime:null,status:'Postponed',postponed:true},{...base,id:9,datetime:'2026-12-28T01:00:00Z',status:'7:00 pm ET'}],meta:{next_cursor:null}})})});
 assert.equal(packet.undatedRows,1);assert.equal(packet.seasonRows.find(r=>r.id===8).status,'postponed');assert.equal(packet.seasonRows.find(r=>r.id===8).startAt,null);assert.equal(packet.snapshots.flatMap(s=>s.events).length,1);
});
