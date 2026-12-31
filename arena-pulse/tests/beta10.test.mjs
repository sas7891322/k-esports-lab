import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {validateHistory} from '../public/nba-archive.mjs';
import {prepareDraft,approveDraft,validateDraft,appendArticle,visibleArticles,eligibleAnalyses,confirmPublication} from '../public/article-core.mjs';
import {publishedArticles} from '../public/article-data.mjs';
import {listArticles,nbaPerformance} from '../public/model.mjs';

import {editorialSchedule} from './fixtures/editorial-schedule.mjs';
const events=editorialSchedule;
const m=events.find(e=>e.status==='scheduled');
const before='2026-12-25T04:00:00.000Z', observed='2026-12-25T04:01:00.000Z';
const digest='a'.repeat(64), ref='b'.repeat(40);
const draft={schemaVersion:1,id:'offline-only',matchId:m.id,source:'analysis-center',category:'general',audience:'public',title:'離線測試（不發布）',summary:'只驗證資料結構',body:'測試文字，不代表任何實際分析。',directions:[{market:'winner',side:'home'}]};
const approved=()=>approveDraft(draft,events,{reviewDigest:digest,now:before});
test('independent NBA editorial draft and match association',()=>{
 assert.equal(prepareDraft(draft,events,before).matchId,m.id);
 assert.throws(()=>prepareDraft({...draft,matchId:'bdl-nba:missing'},events,before),/UNVERIFIED_MATCH/);
 assert.throws(()=>prepareDraft(draft,[{...m,demo:true}],before),/UNVERIFIED_MATCH/);
});
test('reject private payloads, unknown fields, malformed or duplicate directions',()=>{
 for(const invalid of [{...draft,apiKey:'test'},{...draft,audience:'premium'},{...draft,source:'website-generated'},{...draft,directions:[draft.directions[0],draft.directions[0]]},{...draft,directions:[{market:'winner',side:'home',odds:1.5}]},{...draft,directions:[{market:'spread',side:'home',line:2.25}]}])assert.throws(()=>validateDraft(invalid));
});
test('reject after start, invalid digest and duplicate archive ID',()=>{
 assert.throws(()=>approveDraft(draft,events,{reviewDigest:digest,now:m.startAt}),/NOT_PRE_GAME/);
 assert.throws(()=>approveDraft(draft,events,{reviewDigest:'bad',now:before}),/INVALID_REVIEW_DIGEST/);
 assert.throws(()=>appendArticle([approved()],approved(),events),/DUPLICATE_ARTICLE/);
});
test('approval alone is visible only before scheduled start and never eligible for performance',()=>{
 const a=approved();assert.equal(visibleArticles([a],events,before).length,1);
 assert.equal(visibleArticles([a],events,m.startAt).length,0);
 assert.equal(visibleArticles([a],[{...m,status:'live'}],before).length,0);
 assert.equal(eligibleAnalyses([a],events,before).length,0);
});
test('operator confirmation requires actual pregame evidence timestamps and unique proof',()=>{
 const a=approved();
 for(const proof of [{observedAt:m.startAt,deploymentRef:ref},{observedAt:observed,deploymentRef:'invalid'},{observedAt:'2026-12-25T03:59:00.000Z',deploymentRef:ref}])assert.throws(()=>confirmPublication([a],a.id,proof,events,m.startAt));
 assert.throws(()=>confirmPublication([a],a.id,{observedAt:observed,deploymentRef:ref},events,before));
 const confirmed=confirmPublication([a],a.id,{observedAt:observed,deploymentRef:ref},events,observed);
 assert.equal(eligibleAnalyses(confirmed,events,before).length,0);
 assert.equal(eligibleAnalyses(confirmed,events,observed)[0].publishedAt,observed);
 assert.equal(visibleArticles(confirmed,events,m.startAt).length,1);
 assert.throws(()=>confirmPublication(confirmed,a.id,{observedAt:observed,deploymentRef:ref},events,observed));
});
test('CLI digest mismatch does not change public content or leave lock behind',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-editorial-'));
 try{
  await mkdir(join(dir,'public'));
  await writeFile(join(dir,'public/nba-archive-data.mjs'),'export const nbaHistory='+JSON.stringify(nbaHistory)+';');
  const target='export const publishedArticles=[];\n';
  await writeFile(join(dir,'public/article-data.mjs'),target);
  const raw=JSON.stringify(draft);
  await writeFile(join(dir,'.analysis-candidate.json'),raw);
  const result=spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/article-review.mjs',import.meta.url)),'approve',createHash('sha256').update(raw+'changed').digest('hex')],{cwd:dir,encoding:'utf8'});
  assert.equal(result.status,1);assert.match(result.stderr,/INVALID_INPUT_OR_REVIEW/);
  assert.equal(await readFile(join(dir,'public/article-data.mjs'),'utf8'),target);
  await assert.rejects(readFile(join(dir,'.analysis-review.lock')));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('public archive validates and empty fixture has no articles or eligible directions',()=>{
 assert.equal(visibleArticles([],events,before).length,0);assert.equal(eligibleAnalyses([],events,before).length,0);assert.deepEqual(listArticles(),visibleArticles(publishedArticles,validateHistory(nbaHistory).flatMap(s=>s.events)));assert.equal(nbaPerformance().error,false);
});
