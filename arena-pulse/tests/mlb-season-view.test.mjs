import test from 'node:test';
import assert from 'node:assert/strict';
import {mlbSeasonMonths,readMlbSeason,retainMlbSeasonMonth,mlbSeasonCoverage} from '../public/mlb-season-view.mjs';
import {mlbMonthRange} from '../public/baseball-live-core.mjs';
import {withMlbAnnouncements,mlbTimePending} from '../public/mlb-announced.mjs';
const now=Date.parse('2026-12-28T08:00:00Z'),months=mlbSeasonMonths(now),at=new Date(now).toISOString();
const packet=(month,extra={})=>({schema:'arena-pulse-mlb-month-v1',month,observedAt:at,coverage:{...mlbMonthRange(month),observedAt:at,complete:true,rejected:0},scanning:false,games:[],...extra});
test('whole season selects February to November, including elapsed months during season',()=>{
 assert.equal(months.length,10);assert.equal(months[0],'2027-02');assert.equal(months.at(-1),'2027-11');
 assert.deepEqual(mlbSeasonMonths(Date.parse('2027-07-01T00:00:00Z')),months);
});
test('one read per month, max three concurrent; missing/malformed/error responses isolated',async()=>{
 let active=0,high=0;const calls=[],done=[];
 const results=await readMlbSeason(months,{reader:async m=>{calls.push(m);active++;high=Math.max(high,active);await new Promise(r=>setTimeout(r,1));active--;if(m.endsWith('02'))return null;if(m.endsWith('03'))throw Error('timeout');if(m.endsWith('04'))return packet('2027-05');return packet(m)},onMonth:(m,r)=>done.push([m,r.state])});
 assert.equal(high,3);assert.deepEqual(calls,months);assert.equal(done.length,10);assert.equal(results.get('2027-02').state,'missing');assert.equal(results.get('2027-03').state,'error');assert.equal(results.get('2027-04').state,'error');assert.equal(results.get('2027-05').state,'loaded');
 await assert.rejects(readMlbSeason(['2027-03','2027-03']),/Invalid/);
});
test('failed and older month reads retain old snapshot, never claim fresh coverage',()=>{
 const prior={state:'loaded',packet:packet('2027-03')};
 for(const next of [{state:'error',packet:null},{state:'missing',packet:null},{state:'loaded',packet:packet('2027-03',{observedAt:'2026-12-27T08:00:00Z'})}]){
  const retained=retainMlbSeasonMonth(prior,next);assert.equal(retained.packet,prior.packet);assert.notEqual(retained.state,'loaded');
  assert.equal(mlbSeasonCoverage(['2027-03'],new Map([['2027-03',retained]]),[],[],now)[0].checked,false);
 }
 const s=mlbSeasonCoverage(['2027-03'],new Map([['2027-03',prior]]),withMlbAnnouncements([],now),mlbTimePending([],now),now)[0];
 assert.equal(s.confirmed,0);assert.equal(s.announced,41);assert.equal(s.unknown,6);assert.equal(s.checked,true);assert.match(s.status,/未回傳逐場/);
 assert.equal(mlbSeasonCoverage(['2027-03'],new Map([['2027-03',prior]]),[],[],now+3*86400000)[0].checked,false);
});
