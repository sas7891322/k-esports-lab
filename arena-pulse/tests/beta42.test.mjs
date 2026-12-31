import test from 'node:test';import assert from 'node:assert/strict';
import {previewEvents,beta40Review,beta42Review as activeReview,previewMeta,selectPreview} from '../public/openfootball-preview-core.mjs';
import {beta42Batch} from '../public/openfootball-beta42-batch.mjs';
import {stageOfficialRevision} from '../public/openfootball-revision-core.mjs';
import {footballSnapshotGames as actual} from '../public/football-snapshot.mjs';
import {footballArticles,footballLedger} from '../public/football-analysis-data.mjs';
import {prepareFootballDraft,approveFootballDraft,confirmFootballPublication,footballVisibleArticles,footballPerformance,footballOutcomeCandidate} from '../public/football-analysis-core.mjs';
const now='2027-01-03T16:00:00.000Z',pre='2027-01-02T01:00:00.000Z',start='2027-01-03T12:00:00.000Z',observed='2027-01-02T02:00:00.000Z';
const game={...actual.find(m=>m.id==='of-2026-27-es-RMA-GET'),startAt:start,kickoffChecked:true,status:'scheduled',homeScore:null,awayScore:null};
const draft={id:'test-only-article',matchId:game.id,source:'analysis-center',title:'Test',summary:'Test fixture only',body:'Not an actual prediction.',direction:'home'};
const digest='1'.repeat(64),approved=approveFootballDraft(draft,[game],pre,digest),proof={observedAt:observed,deploymentRef:'dpl_testonly123456',digest};
const published=confirmFootballPublication([approved],draft.id,proof,[game],observed)[0];
const final={...game,status:'final',scoreChecked:true,homeScore:2,awayScore:1,review:{scoreChecked:true,ft:[2,1],checked:'2027-01-03',refs:['https://www.laliga.com/']}};
test('Beta 42 official batch corrects 20 previously absent scores; previous version remains immutable',()=>{
 assert.equal(activeReview.changes.length,20);assert.equal(activeReview.changes.filter(x=>x.scoreAdded).length,20);assert.equal(activeReview.summary.checks,59);assert.equal(activeReview.reviewed.filter(m=>m.review?.scoreChecked).length,50);
 assert.equal(beta40Review.reviewed.find(m=>m.id==='of-2026-27-en-NFO-EVE').ft,null);
 assert.equal(actual.find(m=>m.id==='of-2026-27-en-NFO-EVE').date,'2026-12-20');
 assert.equal(actual.find(m=>m.id==='of-2026-27-en-NFO-EVE').time,'22:00');
 assert.equal(selectPreview({from:'2026-12-20',days:1,league:'英超',reviewed:true,revision:'beta40'}).some(m=>m.id==='of-2026-27-en-NFO-EVE'),false);
 assert.throws(()=>stageOfficialRevision(previewEvents,activeReview.checks,beta42Batch,{sourceCommit:previewMeta.upstreamCommit,revision:activeReview.version}));
});
test('only independent pre-game draft with confirmed kickoff, no duplicate or demo, late or wrong proof rejected',()=>{
 assert.throws(()=>prepareFootballDraft(draft,[game],start));
 assert.throws(()=>prepareFootballDraft(draft,[{...game,kickoffChecked:false}],pre));
 assert.throws(()=>prepareFootballDraft(draft,[{...game,demo:true}],pre));
 assert.throws(()=>confirmFootballPublication([approved],draft.id,{...proof,observedAt:start},[game],now));
 assert.throws(()=>confirmFootballPublication([approved],draft.id,{...proof,digest:'2'.repeat(64)},[game],now));
 assert.throws(()=>footballPerformance([published,{...published,id:'duplicate'}],[],[final],now));
 assert.equal(footballVisibleArticles([approved],[final],now).length,0);
});
test('no proof, no result, no approval, no sample; reviewed hit/miss/draw, no duplicate ledger',()=>{
 assert.equal(footballPerformance([approved],[],[final],now).overall.decided,0);
 assert.equal(footballPerformance([published],[],[final],now).rows[0].state,'review-pending');
 const c=footballOutcomeCandidate(published,final,now),ledger=[{candidate:c,approvedAt:now}];assert.equal(c.outcome,'hit');
 assert.deepEqual(footballPerformance([published],ledger,[final],now).overall,{hit:1,miss:0,decided:1,pending:0,rate:1});
 assert.throws(()=>footballPerformance([published],[...ledger,...ledger],[final],now));
 const d={...final,homeScore:0,awayScore:0,review:{...final.review,ft:[0,0]}};
 assert.equal(footballOutcomeCandidate(published,d,now).actual,'draw');
 assert.equal(footballOutcomeCandidate(published,d,now).outcome,'miss');
 assert.equal(footballOutcomeCandidate({...published,direction:'draw'},d,now).outcome,'hit');
});
test('postponed cancelled unknown revised kickoff and result conflict hold previous performance, no false win',()=>{
 const c=footballOutcomeCandidate(published,final,now),ledger=[{candidate:c,approvedAt:now}];
 for(const patch of [{status:'postponed'},{status:'cancelled'},{status:'unknown'},{status:'abandoned'},{kickoffChecked:false},{scoreChecked:false},{startAt:'2027-01-04T12:00:00.000Z'},{homeScore:0}]){
  const p=footballPerformance([published],ledger,[{...final,...patch}],now);assert.equal(p.overall.decided,0);assert.equal(p.overall.rate,null);
 }
 const corrected={...final,homeScore:0,review:{...final.review,ft:[0,1]}};
 assert.equal(footballPerformance([published],ledger,[corrected],now).rows[0].state,'revision-pending');
});
test('real site archive remains empty; zero fake historical performance',()=>{
 const p=footballPerformance(footballArticles,footballLedger,actual,now);assert.equal(p.overall.decided,0);assert.equal(p.overall.rate,null);assert.equal(p.rows.length,0);
});
