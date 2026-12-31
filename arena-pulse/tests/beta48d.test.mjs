import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {summarizeNbaObservation,stagePeriod} from '../public/nba-feed-evidence.mjs';
import {createFeed,checkFeed} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {updateAutoHistory,displayHistory} from '../public/nba-auto-core.mjs';
import {presentationState} from '../public/nba-view-core.mjs';
const clone=x=>structuredClone(x);
function observation(stamp,status,score,stage){
 const snapshots=clone(nbaAutoHistory);
 for(const s of snapshots){s.syncedAt=stamp;for(const e of s.events)e.updatedAt=stamp}
 const e=snapshots.find(s=>s.date==='2026-12-27').events[0];
 Object.assign(e,{status,homeScore:score[0],awayScore:score[1],stage});
 return {schema:'nba-auto-provider-v1',requests:1,observedAt:stamp,snapshots};
}
const a=observation('2026-12-26T19:00:00.000Z','live',[61,56],'第 3 節 · 02:30');
const b=observation('2026-12-26T19:30:00.000Z','live',[82,79],'第 4 節 · 08:12');
const c=observation('2026-12-26T20:00:00.000Z','final',[105,100],'例行賽');
test('six best-effort mirror slots, no provider calls or push; Worker owns historical collection',()=>{
 const w=readFileSync('.github/workflows/beta48b-nba-auto.yml','utf8');
 assert.match(w,/cron: '37 0,3,7,11,15,19/);assert.doesNotMatch(w,/^  push:/m);
 assert.match(w,/inputs.confirm_free_mirror == true/);assert.match(w,/scripts\/nba-worker-mirror.mjs/);
 assert.match(w,/timeout-minutes: 2/);assert.match(w,/contents: read/);assert.doesNotMatch(w,/BALLDONTLIE_API_KEY|scripts\/nba-auto.mjs|contents: write|deploy-hook/);
});
test('validated provider sampling evidence distinguishes first live, score/time change and final transition',()=>{
 for(const p of [a,b,c])assert.doesNotThrow(()=>checkFeed(createFeed(p.snapshots),{now:Date.parse(p.observedAt)}));
 const initial=summarizeNbaObservation(nbaAutoHistory,a);assert.equal(initial.live,1);assert.equal(initial.liveWithPeriod,1);assert.equal(initial.liveWithClock,1);assert.equal(initial.liveScoreChanged,0);
 const second=summarizeNbaObservation(a.snapshots,b);assert.equal(second.liveScoreChanged,1);assert.equal(second.liveStageChanged,1);assert.equal(second.finalAfterLive,0);
 assert.equal(summarizeNbaObservation(b.snapshots,c).finalAfterLive,1);assert.equal(summarizeNbaObservation(b.snapshots,b).liveScoreChanged,0);
 assert.equal(stagePeriod('中場休息'),2);assert.equal(stagePeriod('延長賽 2 · 02:00'),6);assert.equal(stagePeriod('進行中 · 節次待確認'),null);
});
test('known period regression rejected; scheduled->live->live->final remains display-only',()=>{
 const original=JSON.stringify(nbaHistory);
 let history=updateAutoHistory(nbaAutoHistory,a.snapshots,nbaHistory);
 const bad=clone(b);bad.snapshots.find(s=>s.date==='2026-12-27').events[0].stage='第 2 節 · 07:30';
 assert.throws(()=>updateAutoHistory(history,bad.snapshots,nbaHistory),/AUTO_PERIOD_REGRESSION/);
 history=updateAutoHistory(history,b.snapshots,nbaHistory);
 const row=displayHistory(nbaHistory,history).find(s=>s.date==='2026-12-27').events[0];
 assert.equal(row.stage,'第 4 節 · 08:12');assert.equal(row.homeScore,82);
 assert.equal(presentationState(row,Date.parse(b.observedAt)+89000).kind,'live');
 assert.equal(presentationState(row,Date.parse(b.observedAt)+90000).kind,'pending');
 history=updateAutoHistory(history,c.snapshots,nbaHistory);
 const final=displayHistory(nbaHistory,history).find(s=>s.date==='2026-12-27').events[0];assert.equal(final.status,'final');assert.equal(final.settlementAllowed,false);
 assert.equal(JSON.stringify(nbaHistory),original);
});
