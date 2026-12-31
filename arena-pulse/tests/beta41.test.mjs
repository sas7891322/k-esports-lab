import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {refreshFootball,summarizeRefresh,refreshSummary} from '../core/football-refresh.mjs';
import {footballResultFacts} from '../public/football-result-facts.mjs';
import {footballSnapshotGames,footballSnapshotById} from '../public/football-snapshot.mjs';
import {stageDisruption} from '../core/openfootball-update.mjs';
import {activeReview} from '../public/openfootball-preview-core.mjs';
import {baselineManifest,gitBlobHash} from '../core/openfootball-import.mjs';
import {openFootballPreview as raw} from '../public/openfootball-preview-data.mjs';
const id='of-2026-27-en-ARS-MUN',fact=activeReview.checks.find(x=>x.id===id),row=raw.rows.find(r=>r[0]===id);
const changed=(flags,after,before=row)=>({id,flags,after,before,hold:true});
const result=changes=>({manifest:{observedDate:'2026-12-26',commit:baselineManifest.commit},previous:baselineManifest.commit,records:1752,unchanged:1752-changes.length,held:changes.length,requestCount:7,licenseVerified:true,publishable:false,settlementAllowed:false,changes});
const scored=s=>{const next=structuredClone(row);next[9]=s;return next};
test('new agreed scores, conflicting scores and removals remain review-only',()=>{
 for(const [c,classif] of [[changed(['score-added'],scored(fact.ft)),'official-score-agrees'],[changed(['score-added'],scored([9,0])),'official-score-conflict'],[changed(['score-removed'],scored(null)),'score-removed'],[changed(['missing-record'],null),'missing-record'],[changed(['date-changed'],row),'reviewed-event-changed']]){
  const r=summarizeRefresh(result([c]));assert.equal(r.changes[0].classification,classif);assert.equal(r.status,'review-required');assert.equal(r.publishable,false);assert.equal(r.settlementAllowed,false);
 }
 assert.equal(summarizeRefresh(result([changed(['score-added'],scored([2,1]))]),[]).changes[0].classification,'score-needs-official-review');
 assert.throws(()=>summarizeRefresh({...result([]),publishable:true}));
 assert.throws(()=>summarizeRefresh(result([{...changed(['score-added'],scored([1,0])),hold:false}])));
});
test('daily refresh real protocol fixture: seven requests, unchanged, no writes',async()=>{
 let requests=0;const fetcher=async(url)=>{requests++;if(url.endsWith('/commits/master'))return new Response(JSON.stringify({sha:baselineManifest.commit}));const path=url.split('/contents/')[1].split('?')[0];const bytes=readFileSync(new URL('../data/openfootball/'+path.split('/').at(-1),import.meta.url));return new Response(JSON.stringify({type:'file',encoding:'base64',path,size:bytes.length,sha:gitBlobHash(bytes),content:bytes.toString('base64')}))};
 const r=await refreshFootball({observedDate:'2026-12-27',freeConfirmed:true,fetcher});assert.equal(requests,7);assert.equal(r.unchanged,1752);assert.equal(r.status,'no-row-changes');assert.match(refreshSummary(r),/不|沒有變更/);
 await assert.rejects(refreshFootball({observedDate:'2026-12-27',freeConfirmed:false,fetcher}),/FREE_CONFIRMATION_REQUIRED/);assert.equal(requests,7);
 const end=await refreshFootball({observedDate:'2027-07-01',freeConfirmed:true,fetcher});assert.equal(end.status,'season-ended');assert.equal(requests,7);
});
test('rate limit stops at first call and does not create a misleading successful refresh',async()=>{
 let requests=0;await assert.rejects(refreshFootball({observedDate:'2026-12-26',freeConfirmed:true,fetcher:async()=>{requests++;return new Response('',{status:429})}}),/SOURCE_HTTP_429/);assert.equal(requests,1);
});
test('only exact vetted official final records yield factual result, draw and zero goals supported',()=>{
 const finals=footballSnapshotGames.filter(m=>m.scoreChecked);assert.equal(finals.length,53);
 for(const m of finals){const f=footballResultFacts(m);assert.ok(f);assert.equal(f.total,m.homeScore+m.awayScore);assert.equal(f.margin,Math.abs(m.homeScore-m.awayScore));assert.equal(f.settlementAllowed,false);}
 const m=footballSnapshotById(id);assert.deepEqual(footballResultFacts(m),{winner:'home',winnerName:m.home,total:5,margin:1,verifiedDate:fact.checked,settlementAllowed:false});
 assert.equal(footballResultFacts({...m}),null);assert.equal(footballResultFacts(footballSnapshotGames.find(m=>!m.scoreChecked&&m.homeScore!==null)),null);assert.equal(footballResultFacts(null),null);
 const draws=finals.filter(m=>m.homeScore===m.awayScore);assert.ok(draws.length);assert.ok(draws.every(m=>footballResultFacts(m).winner==='draw'));
});
test('postponement, cancellation and reschedule require an explicit official reference, never auto-publish',()=>{
 const event={id,league:'英超',ft:null},reference='https://www.premierleague.com/';
 for(const status of ['postponed','cancelled','rescheduled']){const c=stageDisruption(event,{id,status,reference,observedDate:'2026-12-26',localDate:status==='rescheduled'?'2027-01-01':null});assert.equal(c.publishable,false);assert.equal(c.settlementAllowed,false);}
 assert.throws(()=>stageDisruption(event,{id,status:'cancelled',reference:'https://example.org/',observedDate:'2026-12-26',localDate:null}));
 assert.throws(()=>stageDisruption({...event,ft:[0,0]},{id,status:'cancelled',reference,observedDate:'2026-12-26',localDate:null}));
});
test('daily workflow is scoped and bounded; only source display data may be written',()=>{
 const wf=readFileSync(new URL('../.github/workflows/beta41-football-refresh.yml',import.meta.url),'utf8');
 assert.match(wf,/cron: '17 1 \* \* \*'/);assert.match(wf,/contents: read/);assert.match(wf,/timeout-minutes: 3/);assert.match(wf,/sas7891322\/arena-pulse/);assert.match(wf,/refs\/heads\/main/);assert.match(wf,/inputs.confirm_free == true/);assert.match(wf,/if: github.event_name == 'push'\n        run: npm install --no-save/);assert.doesNotMatch(wf,/secrets\.|git push|git commit|upload-artifact|vercel deploy/);assert.match(wf,/file=public\/football-display-data\.mjs/);assert.match(wf,/gh api --method PUT/);assert.match(wf,/if: github.event_name != 'push'/);
});
