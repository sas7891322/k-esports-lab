import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {nbaHistory} from '../public/nba-archive-data.mjs';import {validateHistory} from '../public/nba-archive.mjs';import {normalizeEvent} from '../public/contract.mjs';
import {combineDrafts,parseHandoff,serializeHandoff,publicationReport} from '../public/handoff-core.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';import {publishedArticles,settlementAudit} from '../public/analysis-data.mjs';
import {editorialSchedule} from './fixtures/editorial-schedule.mjs';
const events=editorialSchedule,m=events.find(e=>e.status==='scheduled'),before='2026-12-25T04:00:00.000Z',observed='2026-12-25T04:01:00.000Z';
const draft={schemaVersion:1,id:'test-batch-a',matchId:m.id,source:'analysis-center',category:'general',audience:'public',title:'僅供測試',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'}]};
const other={...draft,id:'test-batch-b',category:'featured'};
const sha=s=>createHash('sha256').update(s).digest('hex');
test('normalizes general and featured drafts into one versioned handoff',()=>{
 const batch=combineDrafts([draft,other],events,[],before),raw=serializeHandoff(batch,events,[],before);
 assert.deepEqual(parseHandoff(raw,events,[],before),batch);assert.deepEqual(batch.articles.map(a=>a.category),['general','featured']);
 assert.equal(Object.hasOwn(batch.articles[0],'approvedAt'),false);
});
test('entire batch rejects duplicate identifiers, private fields and expired matches',()=>{
 const approved=approveDraft(draft,events,{reviewDigest:'a'.repeat(64),now:before});
 assert.throws(()=>combineDrafts([draft,draft],events,[],before),/DUPLICATE_ARTICLE/);
 assert.throws(()=>combineDrafts([other,draft],events,[approved],before),/DUPLICATE_ARTICLE/);
 assert.throws(()=>combineDrafts([draft,{...other,audience:'premium'}],events,[],before));
 assert.throws(()=>combineDrafts([draft,other],events,[],m.startAt),/NOT_PRE_GAME/);
});
test('batch envelope and bytes are bounded and extra metadata rejected',()=>{
 assert.throws(()=>combineDrafts([],events,[],before));
 assert.throws(()=>combineDrafts(Array.from({length:21},(_,i)=>({...draft,id:'test-'+i})),events,[],before));
 assert.throws(()=>parseHandoff('界'.repeat(90000),events,[],before),/HANDOFF_TOO_LARGE/);
 const b=combineDrafts([draft],events,[],before);assert.throws(()=>serializeHandoff({...b,approved:true},events,[],before),/INVALID_HANDOFF/);
});
test('publication report connects article, actual result revision and eligible outcomes only after verified publication',()=>{
 const a=approveDraft(draft,events,{reviewDigest:'a'.repeat(64),now:before}),b=approveDraft(other,events,{reviewDigest:'b'.repeat(64),now:before});
 const archive=confirmPublication([a,b],a.id,{observedAt:observed,deploymentRef:'c'.repeat(40)},events,observed);
 const beforeFinal=publicationReport(archive,events,[],observed);assert.equal(beforeFinal.eligible,1);assert.equal(beforeFinal.settled,0);assert.equal(beforeFinal.summary.winRate,null);
 const later='2026-12-26T06:00:00.000Z',final={...m,status:'final',homeScore:110,awayScore:100,updatedAt:later};
 const report=publicationReport(archive,events.map(x=>x.id===m.id?final:x),[],later);
 const row=report.rows.find(r=>r.id===a.id),unconfirmed=report.rows.find(r=>r.id===b.id);
 assert.equal(row.directions[0].outcome,'hit');assert.equal(row.settled,1);assert.equal(report.summary.winRate,1);assert.equal(unconfirmed.visible,false);assert.equal(unconfirmed.settled,0);assert.equal(unconfirmed.directions[0].outcome,null);
});
test('batch CLI stages privately, rejects wrong digest, atomically approves valid batch in isolated temporary fixture',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-batch-'));const p=join(dir,'public');await mkdir(p);
 const sync=new Date().toISOString(),future=new Date(Date.now()+86400000).toISOString(),e=normalizeEvent({...m,startAt:future,updatedAt:sync});
 const snapshot=[{schemaVersion:1,source:'bdl-nba',date:e.date,syncedAt:sync,events:[e]}];
 const target=join(p,'article-data.mjs'),empty='export const publishedArticles=[];\n',input=join(dir,'batch.json'),candidate=join(dir,'.analysis-batch-candidate.json');
 const script=fileURLToPath(new URL('../scripts/article-review.mjs',import.meta.url)),run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:dir,encoding:'utf8'});
 try{
  await writeFile(join(p,'nba-archive-data.mjs'),'export const nbaHistory='+JSON.stringify(snapshot)+';');await writeFile(target,empty);
  const raw=serializeHandoff(combineDrafts([draft,other],[e],[],sync),[e],[],sync);await writeFile(input,raw);
  assert.equal(run('batch-stage',input).status,0);assert.equal(await readFile(target,'utf8'),empty);
  assert.equal(run('batch-approve','bad').status,1);assert.equal(await readFile(target,'utf8'),empty);
  assert.equal(run('batch-approve',sha(await readFile(candidate))).status,0);
  const saved=await readFile(target,'utf8');assert.match(saved,/test-batch-a/);assert.match(saved,/test-batch-b/);assert.match(saved,/"publicationProof": null/);
  assert.equal(run('batch-approve',sha(await readFile(candidate))).status,1);assert.equal(await readFile(target,'utf8'),saved);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('real archive report validates and reconciles without writes; empty fixture yields no performance',()=>{
 const actual=publicationReport(publishedArticles,validateHistory(nbaHistory).flatMap(s=>s.events),settlementAudit);assert.ok(Array.isArray(actual.rows));const empty=publicationReport([],events,[],before);assert.deepEqual(empty.rows,[]);assert.equal(empty.summary.winRate,null);
});
