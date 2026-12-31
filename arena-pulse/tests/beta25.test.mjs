import test from 'node:test';import assert from 'node:assert/strict';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,readFootballPending,previewFootballPending,approveFootballPending,previewFootballCorrection,approveFootballCorrection,previewFootballRollback,approveFootballRollback,previewFootballRestore,restoreFootballHistory,replayFootballHistory,serializeFootballHistory,parseFootballHistory,demoFootballPending,demoFootballCorrection,loadFootballBaseline,MAX_FOOTBALL_REVISIONS} from '../public/football-history-core.mjs';
import {demoFootballImport,exportFootballReview,footballCandidateJSON} from '../public/football-import-core.mjs';
import {footballAdminHref,footballAdminReturn,footballAdminSibling} from '../public/football-history-navigation.mjs';
import {nbaPerformance,selectMatches,listArticles,taipeiDate} from '../public/model.mjs';
import {HISTORY_KEY as LOL_KEY} from '../public/lol-history-core.mjs';
import {BASEBALL_HISTORY_KEY} from '../public/baseball-history-core.mjs';
const m={reviewer:'TEST25',reason:'虛構版本驗收',at:'2026-12-26T00:00:00.000Z'},empty=emptyFootballHistory(),pending=demoFootballPending(empty);
const apply=(h=empty)=>approveFootballPending(h,demoFootballPending(h),m,true);
const modify=(s,f)=>{const x=JSON.parse(s);f(x);return JSON.stringify(x)};
const snapshot=h=>replayFootballHistory(h).current;
const mem=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
test('V0 exact empty baseline and confirmation; five-league initial fixture review',()=>{
 const p=previewFootballPending(empty,pending);assert.equal(p.before.length,0);assert.equal(p.after.length,5);assert.equal(p.changes.length,5);assert.ok(p.changes.every(c=>c.type==='new'));
 assert.throws(()=>approveFootballPending(empty,pending,m,false),/REVIEW_REQUIRED/);
 const s=demoFootballImport();assert.throws(()=>previewFootballPending(empty,exportFootballReview(s.baseline,s.candidate,true)),/BASELINE_MISMATCH/);
 const h=apply();assert.equal(h.revisions.length,1);assert.equal(snapshot(h).length,5);assert.deepEqual(snapshot(empty),[]);
});
test('pending result independently recomputed; bad publication, summary, duplicate rows and unknown fields rejected',()=>{
 for(const f of [p=>p.source='football-data',p=>p.publication='approved',p=>p.merged[0].homeScore=99,p=>p.summary.total=99,p=>p.summary.duplicates=999,p=>p.candidate.push(p.candidate[0]),p=>p.candidate[0].unexpected=true])assert.throws(()=>readFootballPending(modify(pending,f)));
});
test('stale baseline rejected; valid later schedule update keeps other games',()=>{
 const h=apply(),p=demoFootballPending(h);assert.throws(()=>previewFootballPending(h,pending),/BASELINE_MISMATCH/);assert.equal(previewFootballPending(h,p).changes.length,1);const n=approveFootballPending(h,p,m,true);assert.equal(n.revisions.length,2);assert.equal(snapshot(n).length,5);
});
test('single final score correction changes goals, preserves identity and half-time validity',()=>{
 const h=apply(),c=demoFootballCorrection(h),p=previewFootballCorrection(h,c);assert.equal(p.changes.length,1);const d=p.changes[0];assert.equal(d.previous.homeScore,1);assert.equal(d.next.homeScore,2);assert.deepEqual(d.next.halfTime,d.previous.halfTime);
 assert.throws(()=>approveFootballCorrection(h,c,m,false),/REVIEW_REQUIRED/);const n=approveFootballCorrection(h,c,m,true);assert.equal(snapshot(n).find(e=>e.status==='final').homeScore,2);
 const old=d.previous;assert.throws(()=>previewFootballCorrection(h,footballCandidateJSON([{...old,updatedAt:'2027-03-15T18:00:00Z'}])),/NO_CHANGE/);
});
test('correction cannot change fixture identity, season, round, kickoff, half-time existence or create impossible score',()=>{
 const h=apply(),c=demoFootballCorrection(h);
 for(const f of [d=>d.events[0].home='測試隊新',d=>d.events[0].round=25,d=>d.events[0].season='2027-28',d=>d.events[0].startAt='2027-03-15T10:01:00Z',d=>d.events[0].homeScore=0,d=>d.events[0].halfTime=null,d=>d.events[0].updatedAt='2027-03-15T12:15:00Z'])assert.throws(()=>previewFootballCorrection(h,modify(c,f)));
 const a=snapshot(h).find(e=>e.status==='scheduled');assert.throws(()=>previewFootballCorrection(h,footballCandidateJSON([a])),/FINAL_ONLY/);
});
test('known halftime correction allowed; ordinary terminal update still rejected',()=>{
 const h=apply(),a=snapshot(h).find(e=>e.status==='final'),b={...a,updatedAt:'2027-03-15T18:00:00Z',halfTime:{home:0,away:1}};
 assert.equal(previewFootballCorrection(h,footballCandidateJSON([b])).changes.length,1);
 assert.throws(()=>exportFootballReview(footballCandidateJSON(snapshot(h)),footballCandidateJSON([b]),true),/TERMINAL_CORRECTION/);
});
test('rollback appends revision preserves old score; V0 rollback, no-op and future reject',()=>{
 const h=apply(),n=approveFootballCorrection(h,demoFootballCorrection(h),m,true);assert.equal(previewFootballRollback(n,1).after.find(e=>e.status==='final').homeScore,1);
 assert.throws(()=>approveFootballRollback(n,1,m,false),/REVIEW_REQUIRED/);
 const r=approveFootballRollback(n,1,m,true);assert.equal(r.revisions.length,3);assert.equal(replayFootballHistory(r).snapshots[2].find(e=>e.status==='final').homeScore,2);assert.equal(snapshot(r).find(e=>e.status==='final').homeScore,1);
 assert.throws(()=>previewFootballRollback(r,1),/NO_CHANGE/);assert.throws(()=>previewFootballRollback(r,3),/INVALID_TARGET/);
 assert.equal(snapshot(approveFootballRollback(r,0,m,true)).length,0);
});
test('backup verifies chain, exact prefix, confirms restore and rejects divergent older files',()=>{
 const h=apply(),n=approveFootballCorrection(h,demoFootballCorrection(h),m,true),r=approveFootballRollback(n,1,m,true),s=serializeFootballHistory(r);
 assert.deepEqual(parseFootballHistory(s),r);assert.throws(()=>restoreFootballHistory(empty,s,false),/REVIEW_REQUIRED/);
 assert.deepEqual(restoreFootballHistory(empty,s,true),r);assert.deepEqual(restoreFootballHistory(h,s,true),r);
 const p=previewFootballRestore(h,s);assert.equal(p.changes.length,0);assert.equal(p.added.length,2);
 assert.throws(()=>previewFootballRestore(r,serializeFootballHistory(h)),/BACKUP_DIVERGENCE/);
 const other=approveFootballPending(empty,pending,{...m,reviewer:'OTHER'},true);assert.throws(()=>previewFootballRestore(other,s),/BACKUP_DIVERGENCE/);
 assert.throws(()=>previewFootballRestore(r,s),/NO_CHANGE/);
 for(const f of [x=>x.revisions[1].parent=0,x=>x.revisions[1].candidate[0].homeScore=0,x=>x.revisions[2].target=2,x=>x.revisions[0].reason='x',x=>x.initial=[],x=>x.revisions[1].at='2025-01-01T00:00:00.000Z'])assert.throws(()=>parseFootballHistory(modify(s,f)));
});
test('history limits, metadata guard, malformed storage fail closed',()=>{
 const storage=mem();assert.deepEqual(JSON.parse(loadFootballBaseline(storage)).events,[]);const h=apply();storage.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h));assert.deepEqual(JSON.parse(loadFootballBaseline(storage)).events,snapshot(h));storage.setItem(FOOTBALL_HISTORY_KEY,'bad');assert.throws(()=>loadFootballBaseline(storage));
 let n=h;while(n.revisions.length<MAX_FOOTBALL_REVISIONS)n=apply(n);assert.throws(()=>apply(n),/HISTORY_LIMIT/);assert.throws(()=>parseFootballHistory(' '.repeat(2*1024*1024+1)),/HISTORY_SIZE/);
 assert.throws(()=>approveFootballPending(empty,pending,{...m,reviewer:'a b'},true),/REVIEW_METADATA/);assert.throws(()=>approveFootballPending(h,demoFootballPending(h),{...m,at:'2025-01-01T00:00:00.000Z'},true),/REVIEW_TIME_REGRESSION/);
});
test('football history isolated from public demo, baseball/LoL storage, NBA and articles',()=>{
 const d=taipeiDate(),f=selectMatches({sport:'football',date:d}),b=selectMatches({sport:'baseball',date:d}),l=selectMatches({sport:'lol',date:d}),p=nbaPerformance(),articles=listArticles(),storage=mem();
 storage.setItem(LOL_KEY,'unchanged');storage.setItem(BASEBALL_HISTORY_KEY,'unchanged');const h=apply();storage.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h));assert.equal(storage.getItem(LOL_KEY),'unchanged');assert.equal(storage.getItem(BASEBALL_HISTORY_KEY),'unchanged');assert.deepEqual(selectMatches({sport:'football',date:d}),f);assert.deepEqual(selectMatches({sport:'baseball',date:d}),b);assert.deepEqual(selectMatches({sport:'lol',date:d}),l);assert.deepEqual(nbaPerformance(),p);assert.deepEqual(listArticles(),articles);
});
test('navigation preserves date/status/league on review/history; malformed query safe',()=>{
 const u=footballAdminHref('history','2026-12-26','pending','義甲');const q=u.split('?')[1];assert.equal(footballAdminSibling('review',q),u.replace('history','review'));assert.equal(footballAdminReturn(q),'/#football?date=2026-12-26&status=pending&league='+encodeURIComponent('義甲'));
 assert.equal(footballAdminReturn('date=x&status=unsafe&league=MLS','2026-12-26'),'/#football?date=2026-12-26&status=all');assert.throws(()=>footballAdminHref('evil','2026-12-26'));
});
test('browser controller requires preview/confirmation, saves correction, rollback, restore and stops stale writer',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)},storage=mem(),listeners={};
 Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true});globalThis.document={getElementById:get,createElement:mk};globalThis.window={addEventListener(k,f){listeners[k]=f}};
 get('action').value='apply';get('reviewer').value='DEMO25';get('reason').value='虛構測試審核';
 const save=()=>{get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click()};
 try{
  await import('../public/football-history.mjs');get('load-example').handlers.click();get('preview-action').handlers.click();assert.equal(get('save-action').disabled,true);get('save-action').handlers.click();assert.equal(storage.getItem(FOOTBALL_HISTORY_KEY),null);
  save();assert.match(get('history-status').textContent,/V1/);
  get('action').value='correct';get('action').handlers.change();get('load-correction').handlers.click();get('preview-action').handlers.click();save();assert.match(get('history-status').textContent,/V2/);
  get('action').value='rollback';get('action').handlers.change();get('rollback-target').value='1';get('preview-action').handlers.click();save();assert.match(get('history-status').textContent,/V3/);
  const saved=storage.getItem(FOOTBALL_HISTORY_KEY),hist=parseFootballHistory(saved);assert.equal(snapshot(hist).find(e=>e.status==='final').homeScore,1);
  const extended=approveFootballPending(hist,demoFootballPending(hist),{...m,at:hist.revisions.at(-1).at},true);
  get('action').value='restore';get('action').handlers.change();get('payload').value=serializeFootballHistory(extended);get('preview-action').handlers.click();assert.equal(get('save-action').disabled,true);save();assert.match(get('history-status').textContent,/V4/);
  get('action').value='apply';get('action').handlers.change();get('load-example').handlers.click();get('preview-action').handlers.click();get('reason').value='異動未驗證';get('reason').handlers.input();assert.equal(get('save-action').disabled,true);
  get('preview-action').handlers.click();storage.setItem(FOOTBALL_HISTORY_KEY,'external change');save();assert.match(get('history-status').textContent,/其他分頁/);assert.equal(storage.getItem(FOOTBALL_HISTORY_KEY),'external change');assert.equal(get('preview-action').disabled,true);
 }finally{delete globalThis.document;delete globalThis.window;delete globalThis.localStorage}
});
