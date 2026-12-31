import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';import {createHash} from 'node:crypto';
import {nbaHistory} from '../public/nba-archive-data.mjs';import {validateHistory} from '../public/nba-archive.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';import {resultFacts} from '../public/nba-settlement.mjs';
import {reviewedPerformance,settlementProposal,verifyReviewLog} from '../public/settlement-review-core.mjs';
import {publishedArticles,settlementAudit,settlementReviewLog} from '../public/analysis-data.mjs';import {publicationReport} from '../public/handoff-core.mjs';
import {nbaSnapshot} from '../public/nba-data.mjs';
const snapshots=validateHistory(nbaHistory),m=validateHistory([nbaSnapshot])[0].events[0],facts=resultFacts(m);
const before=new Date(Date.parse(m.startAt)-3600000).toISOString(),observed=new Date(Date.parse(m.startAt)-1800000).toISOString(),after=new Date(Date.parse(m.updatedAt)+3600000).toISOString(),later=new Date(Date.parse(after)+3600000).toISOString();
const sched={...m,status:'scheduled',homeScore:null,awayScore:null};
const draft={schemaVersion:1,id:'fixture-general',matchId:m.id,source:'analysis-center',category:'general',audience:'public',title:'離線測試',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:facts.winner},{market:'total',direction:'over',line:facts.total}]};
const other={...draft,id:'fixture-featured',category:'featured',directions:[{market:'winner',side:facts.winner==='home'?'away':'home'}]};
let archive=[approveDraft(draft,[sched],{reviewDigest:'a'.repeat(64),now:before}),approveDraft(other,[sched],{reviewDigest:'b'.repeat(64),now:before})];
for(const a of [...archive])archive=confirmPublication(archive,a.id,{observedAt:observed,deploymentRef:'c'.repeat(40)},[sched],observed);
const prop=settlementProposal(archive,[m],[],[],[],after);
const log=[{previousCount:0,newCount:prop.newCount,candidateDigest:'d'.repeat(64),approvedAt:after,corrections:[]}];
test('unreviewed final results excluded from public performance and article report',()=>{
 const p=reviewedPerformance(archive,[m],[],[],after);
 assert.equal(p.approved,3);assert.equal(p.current.length,0);assert.equal(p.held.length,3);assert.equal(p.summary.winRate,null);
 assert.equal(publicationReport(archive,[m],[],after,[]).settled,0);assert.equal(prop.added.length,3);
});
test('saved result counts by market and article category; pushes excluded from denominator',()=>{
 const p=reviewedPerformance(archive,[m],prop.audit,log,after);
 assert.deepEqual(p.summary,{hit:1,miss:1,push:1,decided:2,winRate:.5});
 assert.equal(p.byMarket.winner.decided,2);assert.equal(p.byMarket.total.push,1);assert.equal(p.byMarket.total.winRate,null);
 assert.equal(p.byCategory.general.hit,1);assert.equal(p.byCategory.featured.miss,1);assert.equal(p.auditCount,3);
 assert.equal(settlementProposal(archive,[m],prop.audit,log,[],after).added.length,0);
});
test('reject altered historical outcome, fake log, missing article, future approval',()=>{
 const altered=prop.audit.map((r,i)=>i===0?{...r,outcome:r.outcome==='hit'?'miss':'hit'}:r);
 assert.throws(()=>reviewedPerformance(archive,[m],altered,log,after),/AUDIT_OUTCOME_MISMATCH/);
 assert.throws(()=>verifyReviewLog(prop.audit,[],after),/UNREVIEWED_AUDIT_ROWS/);
 assert.throws(()=>verifyReviewLog(prop.audit,[{...log[0],approvedAt:later}],after));
 assert.throws(()=>reviewedPerformance([], [m],prop.audit,log,after),/AUDIT_ARTICLE_MISMATCH/);
});
test('corrections held until exact revised score plus human reason; prior rows retained',()=>{
 const revised={...m,homeScore:m.homeScore+1,updatedAt:later};
 const held=reviewedPerformance(archive,[revised],prop.audit,log,later);assert.equal(held.current.length,0);assert.equal(held.held.length,3);
 const corrections=prop.audit.map(r=>({analysisId:r.analysisId,resultRevision:resultFacts(revised).revision,reason:'離線更正測試'}));
 assert.throws(()=>settlementProposal(archive,[revised],prop.audit,log,[{...corrections[0],resultRevision:'wrong'}],later),/CORRECTION_REVISION_MISMATCH/);
 assert.throws(()=>settlementProposal(archive,[revised],prop.audit,log,[{...corrections[0],reason:''}],later),/INVALID_CORRECTION/);
 const next=settlementProposal(archive,[revised],prop.audit,log,corrections,later);assert.deepEqual(next.audit.slice(0,3),prop.audit);assert.equal(next.added.length,3);assert.ok(next.added.every(r=>r.sequence===2));
 const nextLog=[...log,{previousCount:3,newCount:6,candidateDigest:'e'.repeat(64),approvedAt:later,corrections}];
 const p=reviewedPerformance(archive,[revised],next.audit,nextLog,later);assert.equal(p.current.length,3);assert.equal(p.auditCount,6);
});
test('local CLI staged digest mismatch, atomic save, stale candidate and idempotent no-op in isolated fixture',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-settlement-')),p=join(dir,'public');await mkdir(p);
 const target=join(p,'settlement-data.mjs'),file=join(dir,'.settlement-candidate.json'),empty='export const settlementAudit=[];\nexport const settlementReviewLog=[];\n';
 const script=fileURLToPath(new URL('../scripts/settlement-review.mjs',import.meta.url)),run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:dir,encoding:'utf8'});
 const sha=raw=>createHash('sha256').update(raw).digest('hex');
 try{
  await writeFile(join(p,'nba-archive-data.mjs'),'export const nbaHistory='+JSON.stringify(nbaHistory)+';');
  await writeFile(join(p,'article-data.mjs'),'export const publishedArticles='+JSON.stringify(archive)+';');await writeFile(target,empty);
  const stage=run('stage');assert.equal(stage.status,0,stage.stderr);assert.equal(await readFile(target,'utf8'),empty);
  const digest=sha(await readFile(file));assert.equal(run('approve','f'.repeat(64)).status,1);assert.equal(await readFile(target,'utf8'),empty);
  const approved=run('approve',digest);assert.equal(approved.status,0,approved.stderr);
  const saved=await readFile(target,'utf8');assert.match(saved,/fixture-general/);assert.match(saved,/settlementReviewLog/);assert.notEqual(saved,empty);
  assert.equal(run('approve',digest).status,1);assert.equal(await readFile(target,'utf8'),saved);
  assert.equal(run('stage').status,0);assert.equal(run('approve',sha(await readFile(file))).status,0);assert.equal(await readFile(target,'utf8'),saved);
 }finally{await rm(dir,{recursive:true,force:true})}
});
test('actual public archive valid; empty fixture has no fabricated rates',()=>{
 const p=reviewedPerformance(publishedArticles,snapshots.flatMap(s=>s.events),settlementAudit,settlementReviewLog);assert.equal(p.current.length<=p.auditCount,true);
 const empty=reviewedPerformance([], [m],[],[],after);assert.equal(empty.summary.winRate,null);assert.ok(Object.values(empty.byMarket).every(s=>s.winRate===null));
});
