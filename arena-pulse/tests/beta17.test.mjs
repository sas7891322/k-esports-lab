import test from 'node:test';import assert from 'node:assert/strict';
import {emptyHistory,readPending,previewPending,approvePending,replayHistory,serializeHistory,parseHistory,approveRollback,previewRollback,restoreHistory,previewCorrection,approveCorrection,demoPending,MAX_REVISIONS} from '../public/lol-history-core.mjs';
import {demoLolImport,candidateJSON,exportLolReview} from '../public/lol-import-core.mjs';
import {nbaPerformance} from '../public/model.mjs';
const meta={reviewer:'DEMO01',reason:'虛構測試審核',at:'2026-12-26T01:00:00.000Z'};
const s=demoLolImport(),pending=exportLolReview(s.baseline,s.candidate,true);
const first=()=>approvePending(emptyHistory(),pending,meta,true);
const expect=(f,message)=>assert.throws(f,{message});
test('pending data is independently verified and requires explicit review',()=>{
 const r=readPending(pending);assert.equal(r.merged.length,2);assert.equal(r.summary.updated,1);
 expect(()=>approvePending(emptyHistory(),pending,meta,false),'REVIEW_REQUIRED');
 expect(()=>approvePending(emptyHistory(),pending,{...meta,reviewer:''},true),'REVIEW_METADATA');
 const tampered=JSON.parse(pending);tampered.merged[0].startAt='2027-01-15T08:00:00.000Z';expect(()=>readPending(JSON.stringify(tampered)),'MERGED_MISMATCH');
 tampered.source='grid';expect(()=>readPending(JSON.stringify(tampered)),'PENDING_ONLY');
});
test('history seed and replay retain exact V0 and approved V1; clean roundtrip',()=>{
 const h=first(),v=replayHistory(h);assert.equal(v.snapshots[0].length,1);assert.equal(v.current.length,2);assert.equal(v.details[0].changes.length,2);
 assert.deepEqual(parseHistory(serializeHistory(h)),h);assert.equal(h.revisions[0].parent,0);
});
test('stale baseline blocked, current baseline enables next revision',()=>{
 const h=first();expect(()=>previewPending(h,pending),'BASELINE_MISMATCH');const h2=approvePending(h,demoPending(h),meta,true);
 assert.equal(h2.revisions.length,2);assert.equal(replayHistory(h2).details[1].changes.length,1);
});
test('rollback appends a record and retains history; no-op target rejected',()=>{
 const h=first(),p=previewRollback(h,0);assert.equal(p.after.length,1);assert.ok(p.changes.some(c=>c.type==='removed'));
 const restored=approveRollback(h,0,meta,true),v=replayHistory(restored);assert.equal(restored.revisions.length,2);assert.deepEqual(v.current,v.snapshots[0]);assert.equal(v.snapshots[1].length,2);expect(()=>previewRollback(restored,0),'NO_CHANGE');
});
test('backup restore only empty or matching extension; divergent and shorter rejected',()=>{
 const h=first(),h2=approvePending(h,demoPending(h),meta,true);
 assert.deepEqual(restoreHistory(emptyHistory(),serializeHistory(h2)),h2);assert.deepEqual(restoreHistory(h,serializeHistory(h2)),h2);
 expect(()=>restoreHistory(h2,serializeHistory(h)),'BACKUP_DIVERGENCE');const divergent=approveRollback(h,0,meta,true);expect(()=>restoreHistory(h2,serializeHistory(divergent)),'BACKUP_DIVERGENCE');
});
test('invalid review metadata, chain and timestamps reject entire history',()=>{
 const h=first();const broken=structuredClone(h);broken.revisions[0].parent=5;expect(()=>replayHistory(broken),'BROKEN_CHAIN');
 const fake=structuredClone(h);fake.source='pandascore';expect(()=>replayHistory(fake),'INVALID_HISTORY');
 expect(()=>approvePending(h,demoPending(h),{...meta,at:'2026-12-25T01:00:00.000Z'},true),'REVIEW_TIME_REGRESSION');
 const seed=emptyHistory();seed.initial=h.initial;expect(()=>replayHistory(seed),'UNREVIEWED_BASELINE');
});
test('final correction only with explicit reason, valid newer score and preserved identity',()=>{
 const h=first(),base=replayHistory(h).current,e=base[0];
 const fin={...e,status:'final',homeScore:2,awayScore:1,updatedAt:'2027-01-15T12:00:00.000Z'};
 const h2=approvePending(h,exportLolReview(candidateJSON(base),candidateJSON([fin]),true),meta,true);
 const fixed={...fin,awayScore:0,updatedAt:'2027-01-15T13:00:00.000Z'};
 expect(()=>approveCorrection(h2,candidateJSON([fixed]),meta,false),'REVIEW_REQUIRED');
 const h3=approveCorrection(h2,candidateJSON([fixed]),meta,true);assert.equal(replayHistory(h3).current[0].awayScore,0);assert.equal(replayHistory(h3).snapshots[2][0].awayScore,1);
 expect(()=>previewCorrection(h,candidateJSON([fixed])),'FINAL_ONLY');expect(()=>previewCorrection(h2,candidateJSON([{...fixed,bestOf:5,homeScore:3}])),'CORRECTION_IDENTITY');
 expect(()=>previewCorrection(h2,candidateJSON([{...fixed,updatedAt:fin.updatedAt}])),'STALE_REVISION');
});
test('history bounded at 30 revisions and never touches NBA',()=>{
 const nba=nbaPerformance();let h=first();for(let i=1;i<MAX_REVISIONS;i++)h=approvePending(h,demoPending(h),meta,true);
 expect(()=>approvePending(h,demoPending(h),meta,true),'HISTORY_LIMIT');assert.deepEqual(nbaPerformance(),nba);
});
test('UI local persistence, preview gate, rollback and no overwrite on changed storage',async()=>{
 const els=new Map(),data=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)};get('action').value='apply';get('reviewer').value='DEMO01';get('reason').value='測試版本保存';
 globalThis.document={getElementById:get,createElement:mk};globalThis.window={addEventListener(){}};Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)}});
 try{await import('../public/lol-history.mjs');get('load-example').handlers.click();get('preview-action').handlers.click();assert.equal(get('action-confirm').disabled,false);assert.equal(get('save-action').disabled,true);get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V1/);
 get('action').value='rollback';get('action').handlers.change();get('rollback-target').value='0';get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V2/);
 get('action').value='apply';get('action').handlers.change();get('load-example').handlers.click();get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();const k=[...data.keys()][0];data.set(k,'external change');get('save-action').handlers.click();assert.match(get('history-status').textContent,/其他分頁/);assert.equal(data.get(k),'external change');
 }finally{delete globalThis.document;delete globalThis.window;delete globalThis.localStorage}
});
