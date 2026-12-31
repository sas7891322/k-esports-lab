import test from 'node:test';
import assert from 'node:assert/strict';
import {BASEBALL_HANDOFF_KEY,readLocalBaseballHistory,stageBaseballHandoff,inspectBaseballHandoff,discardBaseballHandoff,baseballAdminHref,baseballAdminReturn,baseballAdminSibling} from '../public/baseball-integration-core.mjs';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,demoBaseballPending,readBaseballPending,approveBaseballPending,approveBaseballCorrection,approveBaseballRollback,demoBaseballCorrection,serializeBaseballHistory,replayBaseballHistory} from '../public/baseball-history-core.mjs';
import {baseballCandidateJSON} from '../public/baseball-import-core.mjs';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const h0=emptyBaseballHistory(),meta={reviewer:'DEMO22',reason:'虛構資料測試',at:'2026-12-26T00:00:00.000Z'};
const args=h=>{const p=readBaseballPending(demoBaseballPending(h));return [baseballCandidateJSON(p.baseline),baseballCandidateJSON(p.candidate)]};
const stage=(s,h)=>stageBaseballHandoff(s,h,...args(h),serializeBaseballHistory(h),true);
const h1=approveBaseballPending(h0,demoBaseballPending(h0),meta,true);
test('handoff requires confirmation, neither creates local history nor approves',()=>{
 const s=mem(),l=mem();assert.throws(()=>stageBaseballHandoff(s,h0,...args(h0),serializeBaseballHistory(h0),false),/REVIEW_REQUIRED/);
 assert.equal(s.getItem(BASEBALL_HANDOFF_KEY),null);stage(s,h0);
 assert.equal(inspectBaseballHandoff(s,h0).preview.after.length,4);assert.deepEqual(readLocalBaseballHistory(l),h0);assert.equal(l.getItem(BASEBALL_HISTORY_KEY),null);
});
test('full revision baseline rejects rollback to identical snapshot',()=>{
 const s=mem();stage(s,h1);
 const h2=approveBaseballCorrection(h1,demoBaseballCorrection(h1),meta,true),h3=approveBaseballRollback(h2,1,meta,true);
 assert.deepEqual(replayBaseballHistory(h1).current,replayBaseballHistory(h3).current);
 assert.throws(()=>inspectBaseballHandoff(s,h3),/HANDOFF_STALE/);
});
test('different draft cannot overwrite, exact discard only',()=>{
 const s=mem(),raw=stage(s,h0);assert.equal(stage(s,h0),raw);
 assert.throws(()=>stage(s,h1),/HANDOFF_EXISTS/);assert.throws(()=>discardBaseballHandoff(s,'other'),/HANDOFF_CHANGED/);
 assert.equal(s.getItem(BASEBALL_HANDOFF_KEY),raw);discardBaseballHandoff(s,raw);assert.throws(()=>inspectBaseballHandoff(s,h0),/HANDOFF_EMPTY/);
});
test('malformed or edited envelopes fail closed',()=>{
 const s=mem(),raw=stage(s,h0);
 for(const edit of [o=>o.version=2,o=>o.extra=true,o=>o.history='bad',o=>o.pending='{}']){
  const o=JSON.parse(raw);edit(o);s.setItem(BASEBALL_HANDOFF_KEY,JSON.stringify(o));assert.throws(()=>inspectBaseballHandoff(s,h0));
 }
 s.setItem(BASEBALL_HANDOFF_KEY,'x'.repeat(4*1024*1024+1));assert.throws(()=>inspectBaseballHandoff(s,h0),/HANDOFF_SIZE/);
});
test('stage checks actual baseline and storage failures',()=>{
 const s=mem();assert.throws(()=>stageBaseballHandoff(s,h1,...args(h0),serializeBaseballHistory(h1),true),/BASELINE_MISMATCH/);
 const l=mem();l.setItem(BASEBALL_HISTORY_KEY,'bad');assert.throws(()=>readLocalBaseballHistory(l));
 assert.throws(()=>stage({getItem:()=>null,setItem:()=>{}},h0),/HANDOFF_STORAGE/);
});
test('three navigation contexts preserved and hostile query sanitized',()=>{
 for(const tab of ['schedule','analysis','performance']){
  const href=baseballAdminHref('review','2026-12-26','final','CPBL',tab),q=href.split('?')[1];
  assert.equal(baseballAdminSibling('history',q),href.replace('review','history'));
  assert.equal(baseballAdminReturn(q),'/#baseball'+(tab==='schedule'?'':'-'+tab)+'?date=2026-12-26&status=final&league=CPBL');
 }
 assert.equal(baseballAdminReturn('date=bad&status=evil&league=bad&tab=https://evil.example','2026-12-26'),'/#baseball?date=2026-12-26&status=all');
 assert.throws(()=>baseballAdminHref('https://evil.example','2026-12-26','all','all'));
});
test('same tab review to history: second confirmation, altered handoff rejected, exact successful save consumes draft',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)},l=mem(),s=mem();let destination='';
 for(const [key,value] of Object.entries({localStorage:l,sessionStorage:s,document:{getElementById:get,createElement:mk},window:{addEventListener(){}},location:{search:'?date=2026-12-26&status=final&league=MLB&tab=performance',assign(x){destination=x}}}))Object.defineProperty(globalThis,key,{value,configurable:true});
 try{
  await import('../public/baseball-review.mjs');get('local-example').handlers.click();get('validate').handlers.click();get('review-transfer').handlers.click();assert.equal(destination,'');
  get('review-confirm').checked=true;get('review-confirm').handlers.change();get('review-transfer').handlers.click();assert.match(destination,/baseball-history.html.*tab=performance/);
  assert.equal(l.getItem(BASEBALL_HISTORY_KEY),null);const raw=s.getItem(BASEBALL_HANDOFF_KEY);
  get('action').value='apply';get('reviewer').value='DEMO22';get('reason').value='虛構資料測試';
  await import('../public/baseball-history.mjs');assert.equal(get('payload').value,'');get('load-handoff').handlers.click();get('preview-action').handlers.click();
  assert.equal(get('save-action').disabled,true);get('save-action').handlers.click();assert.equal(l.getItem(BASEBALL_HISTORY_KEY),null);
  get('action-confirm').checked=true;get('action-confirm').handlers.change();s.setItem(BASEBALL_HANDOFF_KEY,'bad');get('save-action').handlers.click();assert.equal(l.getItem(BASEBALL_HISTORY_KEY),null);
  s.setItem(BASEBALL_HANDOFF_KEY,raw);get('load-handoff').handlers.click();get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();
  assert.match(get('history-status').textContent,/V1/);assert.equal(s.getItem(BASEBALL_HANDOFF_KEY),null);assert.equal(readLocalBaseballHistory(l).revisions.length,1);
 }finally{for(const k of ['localStorage','sessionStorage','document','window','location'])delete globalThis[k]}
});
