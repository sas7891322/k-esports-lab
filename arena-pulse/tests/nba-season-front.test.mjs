import test from 'node:test';
import assert from 'node:assert/strict';
import {applySeasonPage,emptySeason,readSeasonSource,seasonWorkerUrl,seasonUrl,seasonSourceLabel,canAdvanceSeason,filterSeason,combineSeasonViews,readArchiveHealth,ARCHIVE_HEALTH_URL} from '../public/nba-season-core.mjs';
import {NBA_RAPID_FEED_URL} from '../public/nba-live-config.mjs';
import {boardDate,boardRoute,routeState} from '../public/nba-view-core.mjs';
import {nbaScheduleDays,acceptNbaSeason} from '../public/model.mjs';
const t=Date.parse('2026-12-27T08:00:00Z'),iso=n=>new Date(n).toISOString(),response=x=>new Response(JSON.stringify(x));
const row=(id,at=t,extra={})=>({id,season:2026,sourceDate:'2026-12-27',startAt:'2026-12-27T01:00:00.000Z',home:{id:1,name:'Boston Celtics'},away:{id:2,name:'Atlanta Hawks'},status:'final',homeScore:101,awayScore:99,stage:'例行賽',period:4,clock:null,observedAt:iso(at),...extra});
const make=(rows,at=t,cursor=45)=>applySeasonPage(emptySeason(2026,iso(at)),{cursor:null,nextCursor:cursor,observedAt:iso(at),games:rows},{now:at});
test('read current Worker archive and provenance with exactly scoreboard CORS options, no provider call',async()=>{
 const a=make([row(1),row(2)]);let calls=0;
 const got=await readSeasonSource(2026,{now:t,fetcher:async(url,opt)=>{calls++;assert.equal(url,seasonWorkerUrl(2026));assert.equal(opt.method,'GET');assert.equal(opt.cache,'no-store');assert.equal(opt.mode,'cors');assert.equal(opt.credentials,'omit');assert.equal(opt.headers,undefined);return response(a)}});
 assert.equal(calls,1);assert.equal(got.source,'worker');assert.equal(got.archive.games.length,2);assert.equal(seasonSourceLabel(got),'Cloudflare 資料庫');
 assert.throws(()=>seasonWorkerUrl('../nba-scores.json'),/INVALID_SEASON/);
});
test('source failure labelled; old backup cannot erase newly collected games; newer safe backup may advance',async()=>{
 const old=make([row(1,t-1000)],t-1000),newer=make([row(1),row(2)],t);
 const prev={archive:newer,source:'worker'};
 const got=await readSeasonSource(2026,{now:t,previous:prev,fetcher:async url=>{if(url===seasonWorkerUrl(2026))throw new TypeError('secret test text');assert.equal(url,seasonUrl(2026));return response(old)}});
 assert.equal(got.source,'retained');assert.equal(got.archive.games.length,2);assert.match(seasonSourceLabel(got),/保留上次有效資料/);assert.ok(!JSON.stringify(got).includes('secret test text'));
 const next=await readSeasonSource(2026,{now:t,previous:{archive:old,source:'worker'},fetcher:async u=>u===seasonWorkerUrl(2026)?new Response('',{status:503}):response(newer)});
 assert.equal(next.source,'github');assert.equal(next.archive.games.length,2);assert.match(seasonSourceLabel(next),/GitHub 備援/);
});
test('newer-looking archive missing IDs or reverting results is rejected, not silently adopted',()=>{
 const a=make([row(1,t-1000),row(2,t-1000)],t-1000);
 assert.equal(canAdvanceSeason(a,make([row(1)],t),{now:t}),false);
 assert.equal(canAdvanceSeason(a,make([row(1,t,{homeScore:100}),row(2)]),{now:t}),false);
 assert.equal(canAdvanceSeason(a,make([row(1),row(2),row(3)],t),{now:t}),true);
});
test('distinguish missing archive from transport failure and retain last valid data',async()=>{
 let r=await readSeasonSource(1946,{now:t,fetcher:async()=>new Response('',{status:404})});assert.equal(r.source,'missing');assert.equal(r.archive,null);
 r=await readSeasonSource(1946,{now:t,fetcher:async()=>new Response('',{status:503})});assert.equal(r.source,'unavailable');assert.notEqual(seasonSourceLabel(r),'尚未匯入');
});
test('team, status, date and historic/future filters compose; earlier upcoming snapshot cannot falsely flag corrected final as conflict',()=>{
 const g=row(1),next=row(2,t,{sourceDate:'2027-01-05',startAt:'2027-01-05T23:00:00.000Z',status:'scheduled',homeScore:null,awayScore:null,period:0,home:{id:3,name:'Chicago Bulls'}});
 const a=make([g,next]);
 assert.deepEqual(filterSeason(a,{team:'3',status:'scheduled',date:'2027-01-06'}).map(x=>x.id),[2]);
 assert.deepEqual(filterSeason(a,{team:'3',status:'final'}),[]);
 const stale=make([row(1,t-1000,{status:'live',homeScore:91,awayScore:89})],t-1000,null);
 const merged=combineSeasonViews(a,stale);
 assert.equal(merged.games.find(g=>g.id===1).status,'final');assert.equal(merged.conflicts.length,0);
});
test('NBA history routes support earliest season without extending unrelated sports date ranges',()=>{
 assert.equal(boardDate('1946-11-01'),null);assert.equal(boardDate('1946-11-01',true),'1946-11-01');
 assert.equal(boardRoute('basketball','1946-11-01'),'#basketball?date=1946-11-01&status=all');
 assert.equal(routeState('#match/bdl-nba:1?date=1946-11-01','2026-12-27').date,'1946-11-01');
 assert.throws(()=>boardRoute('football','1946-11-01'),/INVALID_BOARD_ROUTE/);
});
test('seven-day schedule distinguishes unknown data from a real zero-game snapshot',()=>{
 const unknown=nbaScheduleDays('2027-03-01',7);assert.equal(unknown.length,7);assert.ok(unknown.every(d=>d.count===null&&d.kind==='unknown'));
 const a=make([row(909,t,{sourceDate:'2027-03-02',startAt:'2027-03-02T23:00:00.000Z',status:'scheduled',homeScore:null,awayScore:null,period:0})]);
 assert.ok(acceptNbaSeason(a,t));
 const d=nbaScheduleDays('2027-03-01',7);assert.deepEqual(d[2],{date:'2027-03-03',count:1,kind:'archive',final:0});
});
test('operational receipt is bounded, read-only and never echoes arbitrary error text',async()=>{
 let calls=0;const h=await readArchiveHealth({now:t,fetcher:async(u,o)=>{calls++;assert.equal(u,ARCHIVE_HEALTH_URL);assert.equal(u,NBA_RAPID_FEED_URL.replace('nba-scores.json','nba-archive-status.json'));assert.equal(o.method,'GET');return response({schema:'arena-pulse-nba-archive-status-v1',enabled:true,attempts:1,lastAttemptAt:iso(t),lastResult:{state:'checkpoint',season:2026,kind:'full-season',games:500,observedAt:iso(t),reason:'private example'},lastFinalSavedAt:iso(t),finalSaveError:null,nextEligibleAt:iso(t+2400000)})}});
 assert.equal(calls,1);assert.equal(h.lastResult.games,500);assert.equal(h.finalSavePending,false);assert.ok(!JSON.stringify(h).includes('private example'));
 assert.equal(await readArchiveHealth({now:t,fetcher:async()=>response({schema:'wrong'})}),null);
});
