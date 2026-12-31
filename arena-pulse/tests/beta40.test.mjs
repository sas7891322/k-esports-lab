import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {openFootballPreview as raw} from '../public/openfootball-preview-data.mjs';
import {previewEvents,beta38ReviewedEvents,beta40Review as activeReview,selectPreview,previewMeta} from '../public/openfootball-preview-core.mjs';
import {officialChecks} from '../public/openfootball-official-review.mjs';
import {beta40Batch} from '../public/openfootball-reviewed-batch.mjs';
import {stageOfficialRevision,activateOfficialRevision} from '../public/openfootball-revision-core.mjs';
import {checkLatestFootball} from '../core/openfootball-sync.mjs';
import {baselineManifest,gitBlobHash} from '../core/openfootball-import.mjs';
import {matchById,nbaPerformance,listArticles} from '../public/model.mjs';
const reviewedPreviewEvents=activeReview.reviewed;
const context={sourceCommit:previewMeta.upstreamCommit,revision:'beta38-r1'};
const find=(a,id)=>a.find(x=>x.id==='of-2026-27-'+id);
test('24 additional official facts across five leagues; 20 new scores and 19 missing kickoff times; no fake status',()=>{
 assert.equal(activeReview.changes.length,24);assert.equal(activeReview.changes.filter(x=>x.scoreAdded).length,20);assert.equal(activeReview.changes.filter(x=>x.kickoffAdded).length,19);
 assert.equal(new Set(beta40Batch.records.map(x=>x.expected[1])).size,5);assert.equal(activeReview.summary.checks,39);
 assert.equal(reviewedPreviewEvents.filter(x=>x.review?.scoreChecked).length,30);assert.equal(reviewedPreviewEvents.filter(x=>x.ft).length,275);assert.equal(reviewedPreviewEvents.filter(x=>!x.time).length,915);
 const m=matchById('of-2026-27-en-ARS-MUN');assert.deepEqual([m.date,m.time,m.homeScore,m.awayScore],['2026-12-21','00:30',3,2]);assert.equal(m.settlementAllowed,false);
 assert.equal(find(previewEvents,'en-ARS-MUN').ft,null);assert.equal(find(beta38ReviewedEvents,'en-ARS-MUN').ft,null);
});
test('previous display revision and untouched raw source remain readable, no rollback write',()=>{
 const args={from:'2026-12-21',days:1,league:'英超',reviewed:true};
 assert.ok(selectPreview(args).some(m=>m.id.endsWith('ARS-MUN')&&m.ft[0]===3));
 assert.ok(!selectPreview({...args,revision:'beta38'}).some(m=>m.id.endsWith('ARS-MUN')));
 assert.ok(!selectPreview({...args,reviewed:false}).some(m=>m.id.endsWith('ARS-MUN')));
 assert.equal(nbaPerformance().settled,0);assert.equal(listArticles().length,0);
});
test('explicit activation, parent, source and touched base rows fail closed, no partial acceptance',()=>{
 assert.throws(()=>activateOfficialRevision(previewEvents,officialChecks,beta40Batch,context,false),/APPROVAL/);
 for(const patch of [{parent:'old'},{sourceCommit:'1'.repeat(40)},{settlementAllowed:true},{checked:'2026-12-25'}]){
  assert.throws(()=>stageOfficialRevision(previewEvents,officialChecks,{...beta40Batch,...patch},context));
 }
 for(const corrupt of [r=>r.expected[3]='2026-12-01',r=>r.previous={id:r.fact.id},r=>r.fact.refs=['https://example.invalid'],r=>r.fact.ft=[-1,2],r=>r.fact.localDate='2027-01-01']){
  const b=structuredClone(beta40Batch);corrupt(b.records[0]);assert.throws(()=>stageOfficialRevision(previewEvents,officialChecks,b,context));
 }
 const b=structuredClone(beta40Batch);b.records.push(b.records[0]);assert.throws(()=>stageOfficialRevision(previewEvents,officialChecks,b,context));
 assert.equal(find(previewEvents,'en-ARS-MUN').ft,null);
});
test('no silent removal of previously verified fields',()=>{
 const b=structuredClone(beta40Batch);const current=officialChecks.find(c=>c.id==='of-2026-27-en-CHE-AVL');
 const m=find(previewEvents,'en-CHE-AVL');
 b.records=[{expected:[m.id,m.league,m.round,m.sourceDate,m.sourceTime,m.home.teamId,m.away.teamId,m.ft,m.ht],previous:current,fact:{...current,ft:null}}];
 assert.throws(()=>stageOfficialRevision(previewEvents,officialChecks,b,context),/VERIFIED_FIELD_REMOVED/);
});
const fixture=(p,bytes)=>({type:'file',encoding:'base64',content:bytes.toString('base64'),size:bytes.length,path:p,sha:gitBlobHash(bytes)});
function mock({change=false,fail='',badLicense=false}={}){
 const sha=change?'1'.repeat(40):baselineManifest.commit,urls=[];
 const fetcher=async (url,opts)=>{
  urls.push(url);assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,undefined);
  if(url.endsWith('/commits/master'))return new Response(JSON.stringify({sha}));
  const [path,ref]=url.split('/contents/')[1].split('?ref=');assert.equal(ref,sha);
  if(path===fail)return new Response('',{status:429});
  let bytes=readFileSync(new URL('../data/openfootball/'+path.split('/').at(-1),import.meta.url));
  if(path==='LICENSE.md'&&badLicense)bytes=Buffer.from('changed license');
  if(change&&path==='2026-27/en.1.json'){const doc=JSON.parse(bytes);const row=doc.matches.find(x=>x.team1==='Arsenal FC'&&x.team2==='Manchester United FC');row.score={ft:[3,2]};bytes=Buffer.from(JSON.stringify(doc));}
  return new Response(JSON.stringify(fixture(path,bytes)));
 };
 return {fetcher,urls};
}
const options={previous:raw,officialChecks:activeReview.checks,observedDate:'2026-12-26',freeConfirmed:true};
test('free latest probe pins master commit, five files and license; seven requests, no change',async()=>{
 const x=mock(),r=await checkLatestFootball({...options,fetcher:x.fetcher});assert.equal(x.urls.length,7);assert.equal(r.requestCount,7);assert.equal(r.unchanged,1752);assert.equal(r.held,0);assert.equal(r.publishable,false);
});
test('new source revision is candidate only; collision with official check held',async()=>{
 const x=mock({change:true}),r=await checkLatestFootball({...options,fetcher:x.fetcher});assert.equal(r.held,1);assert.deepEqual(r.reviewedConflicts,['of-2026-27-en-ARS-MUN']);assert.equal(r.changes[0].hold,true);assert.equal(r.settlementAllowed,false);
});
test('quota gate, HTTP rate limit and license mutation stop without retries or partial writes',async()=>{
 for(const [patch,config,n] of [[{freeConfirmed:false},{},0],[{},{fail:'2026-27/en.1.json'},3],[{},{badLicense:true},2]]){
  const x=mock(config);await assert.rejects(()=>checkLatestFootball({...options,...patch,fetcher:x.fetcher}));assert.equal(x.urls.length,n);
 }
});
