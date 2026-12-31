import test from 'node:test';
import assert from 'node:assert/strict';
import {nbaOfficialResultReviews,officialReviewedResult} from '../public/nba-official-review-data.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {directSettlement} from '../public/analyst-direct-settlement.mjs';
import {validatedNbaConsensus} from '../server/analyst-auto-source.mjs';
test('six reviewed finals preserve canonical fixture identity, provenance, and existing guarded settlement',()=>{
 const data=loadCenterData(),day=data.nba.events.filter(e=>e.date==='2026-12-30');
 assert.equal(day.length,9);
 assert.equal(day.filter(e=>officialReviewedResult(e)).length,6);
 for(const [id,r] of Object.entries(nbaOfficialResultReviews)){
  const m=day.find(e=>e.id===id);assert.equal(officialReviewedResult(m),r);
  assert.equal(officialReviewedResult({...m,homeScore:m.homeScore+1}),null);
  assert.equal(officialReviewedResult({...m,status:'live'}),null);
  assert.match(r.official,/^https:\/\/(www\.nba\.com|statsdmz\.nba\.com)\//);
  const snapshot=Object.fromEntries(['id','league','home','away','date','startAt','status'].map(k=>[k,k==='status'?'scheduled':m[k]]));
  const draft={schemaVersion:1,id:'reviewed-qa',source:'analysis-center',category:'general',audience:'public',matchId:id,title:'QA',summary:'QA',body:'QA',directions:[{market:'winner',side:'home'},{market:'total',direction:'over',line:m.homeScore+m.awayScore}]};
  const settled=directSettlement({sport:'NBA',author:'review-qa',draft,snapshot,publishedAt:'2026-12-29T23:00:00.000Z',now:r.checkedAt,group:data.nba});
  assert.deepEqual(settled.finalScore,[r.homeScore,r.awayScore]);assert.deepEqual(settled.states,[r.homeScore>r.awayScore?'hit':'miss','push']);assert.equal(settled.settlement.source,'nba-reviewed-archive');
  const stale={...m,status:'live',homeScore:5,awayScore:3,updatedAt:m.startAt};
  const merged=validatedNbaConsensus(data,null,{snapshots:[{events:[stale]}]},null,null,r.checkedAt);
  assert.deepEqual(merged.data.nba.events.find(e=>e.id===id),m);
 }
});
