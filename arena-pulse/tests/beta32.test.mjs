import test from 'node:test';import assert from 'node:assert/strict';
import {emptyHistory,approvePending,approveRollback,demoPending,replayHistory,serializeHistory,HISTORY_KEY} from '../public/lol-history-core.mjs';
import {candidateJSON,demoLolImport,exportLolReview} from '../public/lol-import-core.mjs';
import {verifyLolHandoffBaseline,stageLocalHandoff,inspectLocalHandoff,discardLocalHandoff,LOL_HANDOFF_KEY} from '../public/lol-integration-core.mjs';
import {emptyBaseballHistory,approveBaseballPending,demoBaseballPending,readBaseballPending,approveBaseballCorrection,demoBaseballCorrection,approveBaseballRollback,replayBaseballHistory,serializeBaseballHistory} from '../public/baseball-history-core.mjs';
import {baseballCandidateJSON} from '../public/baseball-import-core.mjs';
import {verifyBaseballHandoffBaseline,stageBaseballHandoff} from '../public/baseball-integration-core.mjs';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const meta={reviewer:'DEMO32',reason:'虛構版本測試',at:'2026-12-26T00:00:00.000Z'};
const h0=emptyHistory(),sample=demoLolImport(),h1=approvePending(h0,exportLolReview(sample.baseline,sample.candidate,true),meta,true);
const h2=approvePending(h1,demoPending(h1),meta,true),h3=approveRollback(h2,1,meta,true);
const args=h=>{const p=JSON.parse(demoPending(h));return [candidateJSON(p.baseline),candidateJSON(p.candidate)]};
const stage=(s,h)=>stageLocalHandoff(s,h,...args(h),verifyLolHandoffBaseline(h,...args(h)),true);
test('LoL full revision pin rejects same snapshot rollback before staging',()=>{
 assert.deepEqual(replayHistory(h1).current,replayHistory(h3).current);
 assert.throws(()=>stageLocalHandoff(mem(),h3,...args(h1),verifyLolHandoffBaseline(h1,...args(h1)),true),/HANDOFF_STALE/);
});
test('LoL full revision pin rejects same snapshot rollback after staging',()=>{
 const s=mem(),raw=stage(s,h1);assert.equal(JSON.parse(raw).history,serializeHistory(h1));
 assert.throws(()=>inspectLocalHandoff(s,h3),/HANDOFF_STALE/);assert.equal(s.getItem(LOL_HANDOFF_KEY),raw);
});
test('LoL legacy pending handoff requires explicit clear; old manual pending remains valid',()=>{
 const s=mem(),p=demoPending(h1);s.setItem(LOL_HANDOFF_KEY,p);
 assert.throws(()=>inspectLocalHandoff(s,h1),/HANDOFF_LEGACY/);
 assert.throws(()=>stage(s,h1),/HANDOFF_EXISTS/);assert.equal(s.getItem(LOL_HANDOFF_KEY),p);
 assert.equal(approvePending(h1,p,meta,true).revisions.length,2);
 discardLocalHandoff(s,p);assert.ok(stage(s,h1));
});
test('LoL malformed, oversized and modified envelopes fail closed',()=>{
 const s=mem(),r=stage(s,h1);
 for(const change of [x=>x.extra=1,x=>x.version=2,x=>x.history='{}',x=>x.pending='{}']){
 const o=JSON.parse(r);change(o);s.setItem(LOL_HANDOFF_KEY,JSON.stringify(o));assert.throws(()=>inspectLocalHandoff(s,h1))}
 s.setItem(LOL_HANDOFF_KEY,'x'.repeat(4*1024*1024+1));assert.throws(()=>inspectLocalHandoff(s,h1),/HANDOFF_SIZE/);
});
test('LoL storage write and discard must be verified',()=>{
 assert.throws(()=>stage({getItem:()=>null,setItem(){}},h1),/HANDOFF_STORAGE/);
 assert.throws(()=>discardLocalHandoff({getItem:()=> 'x',removeItem(){}},'x'),/HANDOFF_STORAGE/);
});
test('baseball rejects same snapshot rollback before staging',()=>{
 const b0=emptyBaseballHistory(),b1=approveBaseballPending(b0,demoBaseballPending(b0),meta,true),b2=approveBaseballCorrection(b1,demoBaseballCorrection(b1),meta,true),b3=approveBaseballRollback(b2,1,meta,true);
 assert.deepEqual(replayBaseballHistory(b1).current,replayBaseballHistory(b3).current);
 const p=readBaseballPending(demoBaseballPending(b1)),a=[baseballCandidateJSON(p.baseline),baseballCandidateJSON(p.candidate)];
 const pin=verifyBaseballHandoffBaseline(b1,...a);assert.equal(pin,serializeBaseballHistory(b1));
 assert.throws(()=>stageBaseballHandoff(mem(),b3,...a,pin,true),/HANDOFF_STALE/);
});
const mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
test('LoL review pins complete ledger at validation and rejects later rollback',async()=>{
 const l=mem(),s=mem(),els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};let path=null;
 l.setItem(HISTORY_KEY,serializeHistory(h1));
 const globals={localStorage:l,sessionStorage:s,document:{getElementById:get,createElement:mk},window:{location:{assign:x=>path=x}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{await import('../public/lol-review.mjs?beta32');get('local-example').handlers.click();get('validate').handlers.click();get('review-confirm').checked=true;get('review-confirm').handlers.change();assert.equal(get('review-transfer').disabled,false);
 l.setItem(HISTORY_KEY,serializeHistory(h3));get('review-transfer').handlers.click();assert.equal(path,null);assert.equal(s.getItem(LOL_HANDOFF_KEY),null);assert.match(get('review-status').textContent,/完整版本已變更/);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
test('LoL save rejects changed session payload and metadata; consumes exact draft only on success',async()=>{
 const l=mem(),s=mem(),els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)},raw=stage(s,h1);
 l.setItem(HISTORY_KEY,serializeHistory(h1));const original=l.getItem(HISTORY_KEY);
 const globals={localStorage:l,sessionStorage:s,document:{getElementById:get,createElement:mk},window:{addEventListener(){}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 get('action').value='apply';get('reviewer').value='DEMO32';get('reason').value='虛構交接審核';
 const preview=()=>{get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change()};
 try{await import('../public/lol-history.mjs?beta32');get('load-handoff').handlers.click();preview();s.setItem(LOL_HANDOFF_KEY,'wrong');get('save-action').handlers.click();assert.equal(l.getItem(HISTORY_KEY),original);
 s.setItem(LOL_HANDOFF_KEY,raw);get('load-handoff').handlers.click();preview();get('reason').value+='修正';get('save-action').handlers.click();assert.equal(l.getItem(HISTORY_KEY),original);
 preview();get('save-action').handlers.click();assert.equal(JSON.parse(l.getItem(HISTORY_KEY)).revisions.length,2);assert.equal(s.getItem(LOL_HANDOFF_KEY),null);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
