import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareFootballBatch,readFootballBatch,confirmedBatchExport,approveFootballBatch,pendingFootballResults,approveFootballResults} from '../public/football-batch-core.mjs';
import {verifyLiveFootballPublication} from '../core/football-live-proof.mjs';
import {footballSnapshotGames as real} from '../public/football-snapshot.mjs';
import {footballArticles,footballLedger} from '../public/football-analysis-data.mjs';
import {footballPerformance} from '../public/football-analysis-core.mjs';
import {selectDemoScenario} from '../public/member-core.mjs';
const pre='2026-12-26T11:30:00.000Z',start='2027-01-03T12:00:00.000Z',observed='2026-12-26T11:32:00.000Z',post='2027-01-03T16:00:00.000Z';
const m=real.find(x=>x.id==='of-2026-27-es-RMA-GET');
const games=[{...m,startAt:start,kickoffChecked:true,status:'scheduled',homeScore:null,awayScore:null},{...m,id:'fixture-other-match',league:'英超',startAt:start,kickoffChecked:true,status:'scheduled',homeScore:null,awayScore:null}];
const d={id:'fixture-1',matchId:games[0].id,source:'analysis-center',title:'Test fixture',summary:'Not analysis',body:'Synthetic only',direction:'home'},d2={...d,id:'fixture-2',matchId:games[1].id,direction:'draw'};
const batch={schema:'arena-football-batch-v1',articles:[d,d2]},raw=JSON.stringify(batch,null,2)+'\n',ds=['1'.repeat(64),'2'.repeat(64)],approved=approveFootballBatch(batch,games,[],pre,ds);
const storage=role=>{const m=new Map(),s={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};selectDemoScenario(s,role);return s};
const ref='dpl_fixture123456',teamId='team_fixture123',meta={id:ref,name:'arena-pulse',team:{id:teamId},readyState:'READY',readySubstate:'PROMOTED',target:'production',meta:{githubCommitOrg:'sas7891322',githubCommitRepo:'arena-pulse',githubCommitRef:'main',githubCommitSha:'a'.repeat(40)},url:'arena-pulse-fixture.vercel.app',alias:['arena-pulse-omega.vercel.app'],ready:Date.parse(observed)};
const archive=(a=approved)=>'// fixture only\nexport const footballArticles='+JSON.stringify(a)+';\nexport const footballLedger=[];\n';
const probe=({metadata=meta,immutable=archive(),live=immutable,times=[observed,observed],status=200}={})=>{
 const calls=[],clock=()=>times.shift()??observed;
 const request=async(url,opts)=>{calls.push({url,auth:opts.headers.Authorization,redirect:opts.redirect});return new Response(url.startsWith('https://api.vercel.com/')?JSON.stringify(metadata):url.startsWith('https://arena-pulse-fixture')?immutable:live,{status})};
 return {calls,run:(articleId=d.id)=>verifyLiveFootballPublication({articleId,deploymentRef:ref,articles:approved,events:games,token:'test-only-token',teamId,request,clock})};
};
test('batch all-or-nothing: exactly structured, bounded, no duplicate, no prior article or match, all pregame',()=>{
 assert.deepEqual(readFootballBatch(raw,games,[],pre),batch);
 for(const b of [{...batch,extra:1},{...batch,articles:[]},{...batch,articles:Array(11).fill(d)},{...batch,articles:[d,d]},{...batch,articles:[d,{...d2,id:d.id}]},{...batch,articles:[d,{...d2,matchId:d.matchId}]},{...batch,articles:[d,{...d2,title:''}]}])assert.throws(()=>prepareFootballBatch(b,games,[],pre));
 assert.throws(()=>readFootballBatch(' '.repeat(256001),games,[],pre),/BATCH_SIZE/);
 assert.throws(()=>prepareFootballBatch(batch,games,[approved[0]],pre),/DUPLICATE/);
 assert.throws(()=>prepareFootballBatch(batch,games,[],start),/PRE_GAME/);
 assert.throws(()=>approveFootballBatch(batch,games,[],pre,[ds[0],ds[0]]),/DIGEST/);
 assert.equal(approved.length,2);assert.equal(approved[0].proof,null);
});
test('batch UI export requires exact preview, appropriate role and confirmation',()=>{
 assert.equal(confirmedBatchExport(storage('editor'),'edit',raw,raw,true,games,[],pre),raw);
 assert.equal(confirmedBatchExport(storage('reviewer'),'review',raw,raw,true,games,[],pre),raw);
 assert.throws(()=>confirmedBatchExport(storage('guest'),'review',raw,raw,true,games,[],pre),/DENIED/);
 assert.throws(()=>confirmedBatchExport(storage('admin'),'inspect',raw,raw,true,games,[],pre),/DENIED/);
 assert.throws(()=>confirmedBatchExport(storage('reviewer'),'review',raw,raw,false,games,[],pre),/CONFIRM/);
 assert.throws(()=>confirmedBatchExport(storage('editor'),'edit',raw.replace('Synthetic only','Changed'),raw,true,games,[],pre),/STALE/);
});
test('live proof exact deployed and alias bytes, scoped metadata, token only to API, receipt preserved',async()=>{
 const p=probe(),r=await p.run();
 assert.equal(r.archive[0].proof.method,'vercel-live-v1');assert.equal(r.archive[0].proof.commit,meta.meta.githubCommitSha);assert.match(r.evidence.contentSha256,/^[a-f0-9]{64}$/);assert.equal(r.archive[1].proof,null);
 assert.equal(p.calls.length,3);assert.equal(p.calls[0].auth,'Bearer test-only-token');assert.ok(p.calls.slice(1).every(c=>!c.auth&&c.redirect==='error'));assert.equal(approved[0].proof,null);
});
test('live proof rejects wrong project, non-promoted, wrong repo, arbitrary URL, unrelated alias, late ready, API failure',async()=>{
 for(const patch of [{name:'kel'},{readyState:'BUILDING'},{readySubstate:'STAGED'},{target:null},{meta:{...meta.meta,githubCommitRepo:'kel'}},{url:'attacker.example'},{alias:['other.vercel.app']},{ready:Date.parse(start)},{team:{id:'team_other'}}]){
  const p=probe({metadata:{...meta,...patch}});await assert.rejects(p.run(),/SCOPE_OR_STATE/);assert.equal(p.calls.length,1);
 }
 await assert.rejects(probe({status:404}).run(),/READ_FAILED/);
});
test('live proof rejects alias mismatch, article mismatch, altered bytes, expired observation; no historical backdating',async()=>{
 await assert.rejects(probe({live:archive([])}).run(),/ALIAS_MISMATCH/);
 await assert.rejects(probe({immutable:archive([{...approved[0],body:'changed'},approved[1]])}).run(),/ARTICLE_MISMATCH/);
 await assert.rejects(probe({times:[observed,start]}).run(),/EXPIRED/);
 const p=probe({times:[start]});await assert.rejects(p.run(),/PRECONDITION/);assert.equal(p.calls.length,0);
});
test('end-to-end batch approval, live-proof fixture, official result review, correction invalidates prior statistics atomically',async()=>{
 const p=probe(),r=await p.run();
 // Second proof must compare with the local archive as it exists at observation.
 const second=await verifyLiveFootballPublication({articleId:d2.id,deploymentRef:ref,articles:r.archive,events:games,token:'test-only-token',teamId,request:async(url)=>new Response(url.startsWith('https://api.vercel.com/')?JSON.stringify(meta):archive(r.archive)),clock:()=>observed});
 const articles=second.archive;
 const finals=games.map((g,i)=>({...g,status:'final',scoreChecked:true,homeScore:2,awayScore:i?2:1,review:{scoreChecked:true,ft:[2,i?2:1],checked:'2027-01-03',refs:['https://example.invalid/test-only']}}));
 assert.equal(footballPerformance(articles,[],finals,post).overall.decided,0);
 const pending=pendingFootballResults([d.id,d2.id],articles,[],finals,post),ledger=approveFootballResults(pending,articles,[],finals,post);
 assert.equal(footballPerformance(articles,ledger,finals,post).overall.hit,2);
 const revised=[finals[0],{...finals[1],awayScore:1,review:{...finals[1].review,ft:[2,1]}}];
 assert.throws(()=>approveFootballResults(pending,articles,[],revised,post),/STALE_RESULT/);
 assert.equal(footballPerformance(articles,ledger,revised,post).overall.decided,1);
 assert.throws(()=>pendingFootballResults([d.id,d.id],articles,[],finals,post),/INVALID_RESULT_BATCH/);
 assert.deepEqual(footballArticles,[]);assert.deepEqual(footballLedger,[]);
});
test('legacy manual CLI confirmation disabled; no new scheduled job or real data',()=>{
 const s=readFileSync(new URL('../scripts/football-editor.mjs',import.meta.url),'utf8');assert.match(s,/MANUAL_PROOF_DISABLED_USE_CONFIRM_LIVE/);assert.match(s,/UNVERIFIED_LEGACY_PROOF/);
 const h=readFileSync(new URL('../public/football-publication.html',import.meta.url),'utf8');assert.match(h,/batch-panel/);assert.match(h,/noindex,nofollow,noarchive/);
});
