import test from 'node:test';import assert from 'node:assert/strict';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,readBaseballPending,previewBaseballPending,approveBaseballPending,previewBaseballCorrection,approveBaseballCorrection,previewBaseballRollback,approveBaseballRollback,previewBaseballRestore,restoreBaseballHistory,replayBaseballHistory,serializeBaseballHistory,parseBaseballHistory,demoBaseballPending,demoBaseballCorrection,loadBaseballBaseline,MAX_BASEBALL_REVISIONS} from '../public/baseball-history-core.mjs';
import {demoBaseballImport,exportBaseballReview,baseballCandidateJSON} from '../public/baseball-import-core.mjs';
import {nbaPerformance,selectMatches,listArticles,taipeiDate} from '../public/model.mjs';
import {HISTORY_KEY as LOL_KEY} from '../public/lol-history-core.mjs';
const m={reviewer:'TEST21',reason:'虛構版本驗收',at:'2026-12-26T00:00:00.000Z'},empty=emptyBaseballHistory(),pending=demoBaseballPending(empty);
const apply=(h=empty)=>approveBaseballPending(h,demoBaseballPending(h),m,true);
const modify=(s,f)=>{const x=JSON.parse(s);f(x);return JSON.stringify(x)};
const snapshot=h=>replayBaseballHistory(h).current;
const mem=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
test('V0 exact empty baseline and explicit confirmation; all initial games reviewed',()=>{
 const p=previewBaseballPending(empty,pending);assert.equal(p.before.length,0);assert.equal(p.after.length,4);assert.equal(p.changes.length,4);assert.ok(p.changes.every(c=>c.type==='new'));
 assert.throws(()=>approveBaseballPending(empty,pending,m,false),/REVIEW_REQUIRED/);
 const s=demoBaseballImport();assert.throws(()=>previewBaseballPending(empty,exportBaseballReview(s.baseline,s.candidate,true)),/BASELINE_MISMATCH/);
 const h=apply();assert.equal(h.revisions.length,1);assert.equal(snapshot(h).length,4);assert.deepEqual(snapshot(empty),[]);
});
test('pending data recomputed, fake publication/merged/summary/duplicate rows rejected',()=>{
 for(const f of [p=>p.source='bdl-mlb',p=>p.publication='approved',p=>p.merged[0].home='測試隊假',p=>p.summary.total=99,p=>p.summary.duplicates=999,p=>p.candidate.push(p.candidate[0]),p=>p.candidate[0].unexpected=true])assert.throws(()=>readBaseballPending(modify(pending,f)));
});
test('pending stale baseline rejected; valid later schedule revision only changes one row',()=>{
 const h=apply(),p=demoBaseballPending(h);assert.throws(()=>previewBaseballPending(h,pending),/BASELINE_MISMATCH/);assert.equal(previewBaseballPending(h,p).changes.length,1);const n=approveBaseballPending(h,p,m,true);assert.equal(n.revisions.length,2);assert.equal(snapshot(n).length,4);
});
test('single final correction preserves identity and line totals; timestamp-only is not change',()=>{
 const h=apply(),correction=demoBaseballCorrection(h),p=previewBaseballCorrection(h,correction);assert.equal(p.changes.length,1);const d=p.changes[0];assert.equal(d.previous.homeScore,5);assert.equal(d.next.homeScore,6);assert.equal(d.next.innings[0].homeRuns,d.previous.innings[0].homeRuns+1);
 assert.throws(()=>approveBaseballCorrection(h,correction,m,false),/REVIEW_REQUIRED/);
 const n=approveBaseballCorrection(h,correction,m,true);assert.equal(snapshot(n).find(e=>e.status==='final').homeScore,6);
 const old=d.previous;assert.throws(()=>previewBaseballCorrection(h,baseballCandidateJSON([{...old,updatedAt:'2027-03-16T02:00:00Z'}])),/NO_CHANGE/);
});
test('correction cannot alter team, game number, state, time, inning structure, or tally mismatch',()=>{
 const h=apply(),c=demoBaseballCorrection(h);
 for(const f of [d=>d.events[0].home='測試隊新',d=>d.events[0].gameNumber=3,d=>d.events[0].startAt='2027-03-15T16:06:00Z',d=>d.events[0].homeScore=9,d=>{d.events[0].innings[8].homeRuns=0},d=>{d.events[0].innings.push({inning:10,awayRuns:0,homeRuns:0})},d=>d.events[0].updatedAt='2027-03-16T01:00:00Z'])assert.throws(()=>previewBaseballCorrection(h,modify(c,f)));
 const a=snapshot(h).find(e=>e.status==='scheduled');assert.throws(()=>previewBaseballCorrection(h,baseballCandidateJSON([a])),/FINAL_ONLY/);
});
test('same total redistribution is a valid line correction; no automatic terminal correction',()=>{
 const h=apply(),a=snapshot(h).find(e=>e.status==='final'),b={...a,updatedAt:'2027-03-16T02:00:00Z',innings:a.innings.map((i,n)=>n===0?{...i,homeRuns:0}:n===1?{...i,homeRuns:1}:i)};
 assert.equal(previewBaseballCorrection(h,baseballCandidateJSON([b])).changes.length,1);
 assert.throws(()=>exportBaseballReview(baseballCandidateJSON(snapshot(h)),baseballCandidateJSON([b]),true),/TERMINAL_CORRECTION/);
});
test('rollback appends revision, preserves corrected snapshot, can restore V0, rejects no-op and future target',()=>{
 const h=apply(),n=approveBaseballCorrection(h,demoBaseballCorrection(h),m,true);assert.equal(previewBaseballRollback(n,1).after.find(e=>e.status==='final').homeScore,5);
 assert.throws(()=>approveBaseballRollback(n,1,m,false),/REVIEW_REQUIRED/);
 const r=approveBaseballRollback(n,1,m,true);assert.equal(r.revisions.length,3);assert.equal(replayBaseballHistory(r).snapshots[2].find(e=>e.status==='final').homeScore,6);assert.equal(snapshot(r).find(e=>e.status==='final').homeScore,5);
 assert.throws(()=>previewBaseballRollback(r,1),/NO_CHANGE/);assert.throws(()=>previewBaseballRollback(r,3),/INVALID_TARGET/);
 assert.equal(snapshot(approveBaseballRollback(r,0,m,true)).length,0);
});
test('backup verifies chain, exact prefix, confirms restore, allows same-current appended history',()=>{
 const h=apply(),n=approveBaseballCorrection(h,demoBaseballCorrection(h),m,true),r=approveBaseballRollback(n,1,m,true),s=serializeBaseballHistory(r);
 assert.deepEqual(parseBaseballHistory(s),r);assert.throws(()=>restoreBaseballHistory(empty,s,false),/REVIEW_REQUIRED/);
 assert.deepEqual(restoreBaseballHistory(empty,s,true),r);assert.deepEqual(restoreBaseballHistory(h,s,true),r);
 const p=previewBaseballRestore(h,s);assert.equal(p.changes.length,0);assert.equal(p.added.length,2);
 assert.throws(()=>previewBaseballRestore(r,serializeBaseballHistory(h)),/BACKUP_DIVERGENCE/);
 const other=approveBaseballPending(empty,pending,{...m,reviewer:'OTHER'},true);assert.throws(()=>restoreBaseballHistory(other,s,true),/BACKUP_DIVERGENCE/);
 assert.throws(()=>previewBaseballRestore(r,s),/NO_CHANGE/);
 for(const f of [x=>x.revisions[1].parent=0,x=>x.revisions[1].candidate[0].homeScore=99,x=>x.revisions[2].target=2,x=>x.revisions[0].reason='x',x=>x.initial=[],x=>x.revisions[1].at='2025-01-01T00:00:00.000Z'])assert.throws(()=>parseBaseballHistory(modify(s,f)));
});
test('history resource caps and malformed local baseline fail closed',()=>{
 const storage=mem();assert.deepEqual(JSON.parse(loadBaseballBaseline(storage)).events,[]);const h=apply();storage.setItem(BASEBALL_HISTORY_KEY,serializeBaseballHistory(h));assert.deepEqual(JSON.parse(loadBaseballBaseline(storage)).events,snapshot(h));storage.setItem(BASEBALL_HISTORY_KEY,'bad');assert.throws(()=>loadBaseballBaseline(storage));
 let n=h;while(n.revisions.length<MAX_BASEBALL_REVISIONS)n=apply(n);assert.throws(()=>apply(n),/HISTORY_LIMIT/);assert.throws(()=>parseBaseballHistory(' '.repeat(2*1024*1024+1)),/HISTORY_SIZE/);
});
test('baseball history isolated from public demo, NBA and LoL storage',()=>{
 const d=taipeiDate(),b=selectMatches({sport:'baseball',date:d}),l=selectMatches({sport:'lol',date:d}),p=nbaPerformance(),articles=listArticles(),storage=mem();
 storage.setItem(LOL_KEY,'unchanged');const h=apply();storage.setItem(BASEBALL_HISTORY_KEY,serializeBaseballHistory(h));assert.equal(storage.getItem(LOL_KEY),'unchanged');assert.deepEqual(selectMatches({sport:'baseball',date:d}),b);assert.deepEqual(selectMatches({sport:'lol',date:d}),l);assert.deepEqual(nbaPerformance(),p);assert.deepEqual(listArticles(),articles);
});
test('browser history controller requires preview/confirmation, saves correction, rollback, rejects stale local writer',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)},storage=mem(),listeners={};
 Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});globalThis.document={getElementById:get,createElement:mk};globalThis.window={addEventListener(k,f){listeners[k]=f}};
 get('action').value='apply';get('reviewer').value='DEMO21';get('reason').value='虛構測試審核';
 try{
  await import('../public/baseball-history.mjs');get('load-example').handlers.click();get('preview-action').handlers.click();assert.equal(get('save-action').disabled,true);get('save-action').handlers.click();assert.equal(storage.getItem(BASEBALL_HISTORY_KEY),null);
  get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V1/);
  get('action').value='correct';get('action').handlers.change();get('load-correction').handlers.click();get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V2/);
  get('action').value='rollback';get('action').handlers.change();get('rollback-target').value='1';get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V3/);
  const saved=storage.getItem(BASEBALL_HISTORY_KEY),hist=parseBaseballHistory(saved);assert.equal(snapshot(hist).find(e=>e.status==='final').homeScore,5);
  const extended=approveBaseballPending(hist,demoBaseballPending(hist),{...m,at:hist.revisions.at(-1).at},true);
  get('action').value='restore';get('action').handlers.change();get('payload').value=serializeBaseballHistory(extended);get('preview-action').handlers.click();assert.equal(get('save-action').disabled,true);get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V4/);
  get('action').value='apply';get('action').handlers.change();get('load-example').handlers.click();get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();storage.setItem(BASEBALL_HISTORY_KEY,'external change');get('save-action').handlers.click();assert.match(get('history-status').textContent,/其他分頁/);assert.equal(storage.getItem(BASEBALL_HISTORY_KEY),'external change');assert.equal(get('preview-action').disabled,true);
 }finally{delete globalThis.document;delete globalThis.window;delete globalThis.localStorage}
});
