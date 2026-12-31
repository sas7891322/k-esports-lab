import test from 'node:test';import assert from 'node:assert/strict';
import {nbaSnapshot} from '../public/nba-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {canonicalSnapshot,validateHistory,mergeHistory} from '../public/nba-archive.mjs';
import {describeSnapshot} from '../public/snapshot.mjs';
import {mkdtemp,writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const prior=canonicalSnapshot(nbaSnapshot),date='2026-12-25',later='2026-12-25T20:00:00.000Z';
const second={schemaVersion:1,source:'bdl-nba',date,syncedAt:later,events:[]};
const revision=(changes={})=>({...prior,syncedAt:later,events:prior.events.map((e,i)=>({...e,updatedAt:later,...(i===0?changes:{})}))});
test('archive retains prior verified date, inserts distinct verified empty day, and sorts descending',()=>{
 const h=mergeHistory([prior],second);assert.deepEqual(h.map(s=>s.date),[date,prior.date]);assert.equal(h[1].events.length,15);assert.equal(h[0].events.length,0);assert.match(describeSnapshot(h[0],date).label,/0 場/);assert.equal(describeSnapshot(null,date).kind,'unavailable');
 assert.ok(validateHistory(nbaHistory).some(s=>s.date===prior.date));
});
test('replay idempotency, stale and same-time conflict',()=>{
 assert.deepEqual(mergeHistory([prior],prior),validateHistory([prior]));
 assert.throws(()=>mergeHistory([prior],{...prior,syncedAt:'2026-12-24T00:00:00Z',events:[]}),/STALE_SNAPSHOT/);
 assert.throws(()=>mergeHistory([prior],{...prior,events:[]}),/SAME_TIME_CONFLICT/);
});
test('missing game, identity change and final status rollback rejected',()=>{
 assert.throws(()=>mergeHistory([prior],{...revision(),events:revision().events.slice(1)}),/MISSING_PREVIOUS_EVENT/);
 assert.throws(()=>mergeHistory([prior],revision({home:'芝加哥公牛'})),/TEAM_IDENTITY_CHANGED/);
 assert.throws(()=>mergeHistory([prior],revision({status:'live'}),{allowFinalCorrection:true}),/FINAL_STATUS_REGRESSION/);
});
test('final score revision requires explicit review; previous archive immutable',()=>{
 const corrected=revision({homeScore:130});assert.throws(()=>mergeHistory([prior],corrected),/FINAL_CORRECTION_REQUIRES_REVIEW/);
 const next=mergeHistory([prior],corrected,{allowFinalCorrection:true});assert.equal(next[0].events[0].homeScore,130);assert.equal(prior.events[0].homeScore,129);
});
test('cross-date duplicate event and unknown teams rejected',()=>{
 const dup={...second,events:[{...prior.events[0],startAt:'2026-12-25T00:00:00Z',updatedAt:later}]};
 assert.throws(()=>mergeHistory([prior],dup),/CROSS_DATE_EVENT/);
 assert.throws(()=>canonicalSnapshot(revision({home:'not confirmed'})),/UNKNOWN_TEAM/);
});
test('candidate digest and review are mandatory; local promotion never removes other dates',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-beta6-'));const script=resolve('scripts/approve-nba.mjs');
 try{
  await mkdir(join(dir,'public'));const target=join(dir,'public/nba-archive-data.mjs');const initial='export const nbaHistory='+JSON.stringify([prior])+';\n';await writeFile(target,initial);
  const raw=JSON.stringify(second);await writeFile(join(dir,'.nba-candidate.json'),raw);const digest=createHash('sha256').update(raw).digest('hex');
  const run=(...args)=>spawnSync(process.execPath,[script,...args],{cwd:dir,encoding:'utf8'});
  assert.notEqual(run().status,0);assert.notEqual(run('0'.repeat(64)).status,0);assert.equal(await readFile(target,'utf8'),initial);
  const good=run(digest);assert.equal(good.status,0,good.stderr);const output=await readFile(target,'utf8');assert.match(output,/2026-12-25/);assert.match(output,/21718335/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test('private workflow report round trip restores only digest-checked candidate',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'arena-beta6-report-'));const script=resolve('scripts/stage-nba-report.mjs');
 try{
  const candidate=canonicalSnapshot(second),raw=JSON.stringify(candidate,null,2)+'\n',sha256=createHash('sha256').update(raw).digest('hex');
  const report=join(dir,'report.json');const run=()=>spawnSync(process.execPath,[script,report],{cwd:dir,encoding:'utf8'});
  await writeFile(report,JSON.stringify({candidate,sha256:'0'.repeat(64)}));assert.notEqual(run().status,0);
  await writeFile(report,JSON.stringify({candidate,sha256}));const good=run();assert.equal(good.status,0,good.stderr);
  assert.equal(await readFile(join(dir,'.nba-candidate.json'),'utf8'),raw);
 }finally{await rm(dir,{recursive:true,force:true})}
});
