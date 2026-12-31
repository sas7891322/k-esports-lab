import test from 'node:test';
import assert from 'node:assert/strict';
import {FOOTBALL_HANDOFF_KEY,readLocalFootballHistory,stageFootballHandoff,inspectFootballHandoff,discardFootballHandoff,verifyFootballHandoffBaseline} from '../public/football-integration-core.mjs';
import {footballAdminHref,footballAdminReturn,footballAdminSibling} from '../public/football-history-navigation.mjs';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,demoFootballPending,readFootballPending,approveFootballPending,approveFootballCorrection,approveFootballRollback,demoFootballCorrection,serializeFootballHistory,replayFootballHistory} from '../public/football-history-core.mjs';
import {footballCandidateJSON} from '../public/football-import-core.mjs';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const h0=emptyFootballHistory(),meta={reviewer:'DEMO26',reason:'虛構資料測試',at:'2026-12-26T00:00:00.000Z'};
const args=h=>{const p=readFootballPending(demoFootballPending(h));return [footballCandidateJSON(p.baseline),footballCandidateJSON(p.candidate)]};
const pin=h=>verifyFootballHandoffBaseline(h,...args(h));
const stage=(s,h)=>stageFootballHandoff(s,h,...args(h),pin(h),true);
const h1=approveFootballPending(h0,demoFootballPending(h0),meta,true);
test('handoff requires confirmation, neither creates local history nor approves',()=>{
 const s=mem(),l=mem();assert.throws(()=>stageFootballHandoff(s,h0,...args(h0),pin(h0),false),/REVIEW_REQUIRED/);
 assert.equal(s.getItem(FOOTBALL_HANDOFF_KEY),null);stage(s,h0);
 assert.equal(inspectFootballHandoff(s,h0).preview.after.length,5);assert.deepEqual(readLocalFootballHistory(l),h0);assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),null);
});
test('full revision baseline rejects rollback to identical snapshot',()=>{
 const s=mem();stage(s,h1);
 const h2=approveFootballCorrection(h1,demoFootballCorrection(h1),meta,true),h3=approveFootballRollback(h2,1,meta,true);
 assert.deepEqual(replayFootballHistory(h1).current,replayFootballHistory(h3).current);
 assert.throws(()=>inspectFootballHandoff(s,h3),/HANDOFF_STALE/);
 assert.throws(()=>stageFootballHandoff(mem(),h3,...args(h1),pin(h1),true),/HANDOFF_STALE/);
});
test('different draft cannot overwrite, exact discard only',()=>{
 const s=mem(),raw=stage(s,h0);assert.equal(stage(s,h0),raw);
 assert.throws(()=>stage(s,h1),/HANDOFF_EXISTS/);assert.throws(()=>discardFootballHandoff(s,'other'),/HANDOFF_CHANGED/);
 assert.equal(s.getItem(FOOTBALL_HANDOFF_KEY),raw);discardFootballHandoff(s,raw);assert.throws(()=>inspectFootballHandoff(s,h0),/HANDOFF_EMPTY/);
});
test('malformed or edited envelopes fail closed',()=>{
 const s=mem(),raw=stage(s,h0);
 for(const edit of [o=>o.version=2,o=>o.extra=true,o=>o.history='bad',o=>o.pending='{}']){
  const o=JSON.parse(raw);edit(o);s.setItem(FOOTBALL_HANDOFF_KEY,JSON.stringify(o));assert.throws(()=>inspectFootballHandoff(s,h0));
 }
 s.setItem(FOOTBALL_HANDOFF_KEY,'x'.repeat(4*1024*1024+1));assert.throws(()=>inspectFootballHandoff(s,h0),/HANDOFF_SIZE/);
});
test('stage checks actual baseline and storage failures',()=>{
 const s=mem();assert.throws(()=>stageFootballHandoff(s,h1,...args(h0),pin(h1),true),/BASELINE_MISMATCH/);
 const l=mem();l.setItem(FOOTBALL_HISTORY_KEY,'bad');assert.throws(()=>readLocalFootballHistory(l));
 assert.throws(()=>stage({getItem:()=>null,setItem:()=>{}},h0),/HANDOFF_STORAGE/);
});
test('three navigation contexts preserved and hostile query sanitized',()=>{
 for(const tab of ['schedule','analysis','performance']){
  const href=footballAdminHref('review','2026-12-26','final','義甲',tab),q=href.split('?')[1];
  assert.equal(footballAdminSibling('history',q),href.replace('review','history'));
  assert.equal(footballAdminReturn(q),'/#football'+(tab==='schedule'?'':'-'+tab)+'?date=2026-12-26&status=final&league='+encodeURIComponent('義甲'));
 }
 assert.equal(footballAdminReturn('date=bad&status=evil&league=bad&tab=https://evil.example','2026-12-26'),'/#football?date=2026-12-26&status=all');
 assert.throws(()=>footballAdminHref('https://evil.example','2026-12-26','all','all'));
});
test('same tab review to history: second confirmation, altered handoff rejected, exact successful save consumes draft',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)},l=mem(),s=mem();let destination='';
 for(const [key,value] of Object.entries({localStorage:l,sessionStorage:s,document:{getElementById:get,createElement:mk},window:{addEventListener(){}},location:{search:'?date=2026-12-26&status=final&league=英超&tab=performance',assign(x){destination=x}}}))Object.defineProperty(globalThis,key,{value,configurable:true});
 try{
  await import('../public/football-review.mjs');get('local-example').handlers.click();get('validate').handlers.click();get('review-transfer').handlers.click();assert.equal(destination,'');
  get('review-confirm').checked=true;get('review-confirm').handlers.change();get('review-transfer').handlers.click();assert.match(destination,/football-history.html.*tab=performance/);
  assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),null);const raw=s.getItem(FOOTBALL_HANDOFF_KEY);
  get('action').value='apply';get('reviewer').value='DEMO26';get('reason').value='虛構資料測試';
  await import('../public/football-history.mjs');assert.equal(get('payload').value,'');get('load-handoff').handlers.click();get('payload').value+=' ';get('payload').handlers.input();get('preview-action').handlers.click();assert.equal(get('save-action').disabled,true);get('load-handoff').handlers.click();get('preview-action').handlers.click();
  assert.equal(get('save-action').disabled,true);get('save-action').handlers.click();assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),null);
  get('action-confirm').checked=true;get('action-confirm').handlers.change();s.setItem(FOOTBALL_HANDOFF_KEY,'bad');get('save-action').handlers.click();assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),null);
  s.setItem(FOOTBALL_HANDOFF_KEY,raw);get('load-handoff').handlers.click();get('preview-action').handlers.click();get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();
  assert.match(get('history-status').textContent,/V1/);assert.equal(s.getItem(FOOTBALL_HANDOFF_KEY),null);assert.equal(readLocalFootballHistory(l).revisions.length,1);
 }finally{for(const k of ['localStorage','sessionStorage','document','window','location'])delete globalThis[k]}
});
