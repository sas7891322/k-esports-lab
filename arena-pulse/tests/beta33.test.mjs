import test from 'node:test';import assert from 'node:assert/strict';
import {emptyHistory,approvePending,approveRollback,demoPending,replayHistory,serializeHistory,HISTORY_KEY,previewLolRestore,approveLolRestore} from '../public/lol-history-core.mjs';
import {assertHistoryUnchanged,withHistoryWriteLock,pendingHandoffStatus} from '../public/history-write-guard.mjs';
import {LOL_HANDOFF_KEY,inspectLocalHandoff,stageLocalHandoff,verifyLolHandoffBaseline} from '../public/lol-integration-core.mjs';
import {candidateJSON} from '../public/lol-import-core.mjs';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,demoBaseballPending,approveBaseballPending,serializeBaseballHistory} from '../public/baseball-history-core.mjs';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,demoFootballPending,approveFootballPending,serializeFootballHistory} from '../public/football-history-core.mjs';
const meta={reviewer:'DEMO33',reason:'虛構還原測試',at:'2026-12-26T00:00:00.000Z'};
const h0=emptyHistory(),h1=approvePending(h0,demoPending(h0),meta,true),h2=approvePending(h1,demoPending(h1),meta,true),h3=approveRollback(h2,1,meta,true);
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('LoL restore is read-only until explicitly confirmed; original metadata retained',()=>{
 const p=previewLolRestore(h0,serializeHistory(h2));assert.equal(p.added.length,2);assert.deepEqual(p.next,h2);assert.equal(h0.revisions.length,0);assert.throws(()=>approveLolRestore(h0,serializeHistory(h2),false),/REVIEW_REQUIRED/);assert.deepEqual(approveLolRestore(h0,serializeHistory(h2),true),h2);
});
test('LoL extension with same final snapshot still previews both historical revisions',()=>{
 assert.deepEqual(replayHistory(h1).current,replayHistory(h3).current);const p=previewLolRestore(h1,serializeHistory(h3));assert.equal(p.changes.length,0);assert.equal(p.added.length,2);assert.deepEqual(p.next,h3);
});
test('LoL restore rejects same revision, older, divergent, malformed and wrong-sport backups',()=>{
 assert.throws(()=>previewLolRestore(h1,serializeHistory(h1)),/NO_CHANGE/);assert.throws(()=>previewLolRestore(h2,serializeHistory(h1)),/BACKUP_DIVERGENCE/);
 const other=approvePending(h0,demoPending(h0),{...meta,reviewer:'OTHER'},true);assert.throws(()=>previewLolRestore(other,serializeHistory(h2)),/BACKUP_DIVERGENCE/);
 assert.throws(()=>previewLolRestore(h0,'{'));assert.throws(()=>previewLolRestore(h0,serializeBaseballHistory(emptyBaseballHistory())));
});
test('guard detects missed storage events or failed read; no storage writes',()=>{
 const l=mem();assert.doesNotThrow(()=>assertHistoryUnchanged(l,HISTORY_KEY,null));l.setItem(HISTORY_KEY,'new');assert.throws(()=>assertHistoryUnchanged(l,HISTORY_KEY,null),/STORAGE_CHANGED/);assert.throws(()=>assertHistoryUnchanged({getItem(){throw Error()}},HISTORY_KEY,null),/STORAGE_ERROR/);assert.equal(l.getItem(HISTORY_KEY),'new');
});
test('write lock runs only inside exclusive available lock, never when busy',async()=>{
 let writes=0,err;const locks={request(name,opts,fn){assert.equal(name,'arena-pulse-write:'+HISTORY_KEY);assert.deepEqual(opts,{mode:'exclusive',ifAvailable:true});return Promise.resolve().then(()=>fn({}))}};
 await withHistoryWriteLock(HISTORY_KEY,()=>writes++,e=>err=e,locks);assert.equal(writes,1);assert.equal(err,undefined);
 await withHistoryWriteLock(HISTORY_KEY,()=>writes++,e=>err=e,{request:(n,o,f)=>Promise.resolve().then(()=>f(null))});assert.equal(writes,1);assert.equal(err.message,'STORAGE_BUSY');
});
test('write lock refusal never writes; unsupported lock uses documented fallback',async()=>{
 let writes=0,error;await withHistoryWriteLock(HISTORY_KEY,()=>writes++,e=>error=e,{request:()=>Promise.reject(Error('refused'))});assert.equal(writes,0);assert.match(error.message,/refused/);
 withHistoryWriteLock(HISTORY_KEY,()=>writes++,()=>{},null);assert.equal(writes,1);
});
test('pending handoff indicator recognizes ready, stale, legacy, malformed and missing',()=>{
 const s=mem(),status=h=>pendingHandoffStatus(s,LOL_HANDOFF_KEY,h,inspectLocalHandoff);
 assert.equal(status(h1).state,'empty');const p=JSON.parse(demoPending(h1)),a=[candidateJSON(p.baseline),candidateJSON(p.candidate)];stageLocalHandoff(s,h1,...a,verifyLolHandoffBaseline(h1,...a),true);assert.equal(status(h1).state,'ready');assert.equal(status(h3).state,'stale');s.setItem(LOL_HANDOFF_KEY,demoPending(h1));assert.equal(status(h1).state,'stale');s.setItem(LOL_HANDOFF_KEY,'wrong');assert.equal(status(h1).state,'invalid');
});
const mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
function ui(key,initial){
 const l=mem(),s=mem(),els=new Map(),listeners={},get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};if(initial!==null)l.setItem(key,initial);
 const globals={localStorage:l,sessionStorage:s,document:{getElementById:get,createElement:mk},window:{addEventListener(k,f){listeners[k]=f}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 get('action').value='restore';return {l,s,get,listeners,clean(){for(const k of Object.keys(globals))delete globalThis[k]},preview(text){get('payload').value=text;get('preview-action').handlers.click()},confirm(){get('action-confirm').checked=true;get('action-confirm').handlers.change()},save(){return get('save-action').handlers.click()}};
}
test('LoL restore UI requires preview and confirmation; modified payload rejected and valid backup restores',async()=>{
 const t=ui(HISTORY_KEY,serializeHistory(h1));try{await import('../public/lol-history.mjs?beta33-restore');assert.equal(t.get('meta-block').hidden,true);
 t.preview(serializeHistory(h2));assert.equal(t.get('save-action').disabled,true);t.save();assert.equal(t.l.getItem(HISTORY_KEY),serializeHistory(h1));
 t.confirm();t.get('payload').value=serializeHistory(h3);t.save();assert.equal(t.l.getItem(HISTORY_KEY),serializeHistory(h1));t.preview(serializeHistory(h3));t.confirm();t.save();assert.equal(t.l.getItem(HISTORY_KEY),serializeHistory(h3));assert.match(t.get('history-status').textContent,/V3/);
 }finally{t.clean()}
});
for(const [sport,key,base,backup] of [
 ['lol',HISTORY_KEY,serializeHistory(h1),serializeHistory(h2)],
 ['baseball',BASEBALL_HISTORY_KEY,null,serializeBaseballHistory(approveBaseballPending(emptyBaseballHistory(),demoBaseballPending(emptyBaseballHistory()),meta,true))],
 ['football',FOOTBALL_HISTORY_KEY,null,serializeFootballHistory(approveFootballPending(emptyFootballHistory(),demoFootballPending(emptyFootballHistory()),meta,true))]
]){
 test(sport+' detects an unobserved external version change before preview and disables writes',async()=>{
  const t=ui(key,base);try{await import('../public/'+sport+'-history.mjs?beta33-stale');t.l.setItem(key,backup);t.preview(backup);assert.equal(t.get('preview-action').disabled,true);assert.equal(t.get('save-action').disabled,true);assert.match(t.get('history-status').textContent,/其他分頁/);assert.equal(t.l.getItem(key),backup)}finally{t.clean()}
 });
 test(sport+' storage event invalidates existing confirmation before save',async()=>{
  const t=ui(key,base);try{await import('../public/'+sport+'-history.mjs?beta33-event');t.preview(backup);t.confirm();assert.equal(t.get('save-action').disabled,false);t.listeners.storage({key:null});assert.equal(t.get('save-action').disabled,true);t.save();assert.equal(t.l.getItem(key),base)}finally{t.clean()}
 });
}
