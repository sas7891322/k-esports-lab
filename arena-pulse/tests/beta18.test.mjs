import test from 'node:test';import assert from 'node:assert/strict';
import {lolRoute,lolRouteRegion,lolReturnRoute,localBaseline,verifyLolHandoffBaseline,stageLocalHandoff,inspectLocalHandoff,discardLocalHandoff,LOL_HANDOFF_KEY} from '../public/lol-integration-core.mjs';
import {emptyHistory,approvePending,replayHistory,serializeHistory,HISTORY_KEY,demoPending} from '../public/lol-history-core.mjs';
import {demoLolImport,exportLolReview,candidateJSON} from '../public/lol-import-core.mjs';
import {nbaPerformance,selectMatches,taipeiDate,listArticles} from '../public/model.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
const sample=demoLolImport(),meta={reviewer:'TEST18',reason:'虛構整合測試',at:'2026-12-26T00:00:00.000Z'};
const stage=(store,h=emptyHistory(),base=sample.baseline,candidate=sample.candidate,confirmed=true)=>stageLocalHandoff(store,h,base,candidate,verifyLolHandoffBaseline(h,base,candidate),confirmed);
const mem=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
test('region route persists date and status, rejects unknown scope, encodes international region',()=>{
 const d='2026-12-26',href=lolRoute(d,'final','國際賽');assert.match(href,/region=%/);assert.equal(lolRouteRegion(href),'國際賽');
 assert.equal(lolRouteRegion('#lol?region=MLB'),'all');assert.equal(lolRouteRegion('#basketball?region=PCS'),'all');
 assert.throws(()=>lolRoute(d,'all','CS2'));assert.equal(lolReturnRoute('#match/demo-lol-1?status=final&region=LCK',d),lolRoute(d,'final','LCK'));
});
test('handoff staged only after confirmation; no local history changed; exact pending only',()=>{
 const store=mem(),before=emptyHistory();assert.throws(()=>stage(store,before,sample.baseline,sample.candidate,false),{message:'REVIEW_REQUIRED'});
 const p=stage(store);assert.equal(JSON.parse(JSON.parse(p).pending).publication,'not-approved-not-published');
 assert.equal(store.getItem(HISTORY_KEY),null);assert.equal(inspectLocalHandoff(store,before).preview.changes.length,2);
 assert.equal(replayHistory(before).current.length,0);
});
test('staged handoff never overwrites different outstanding data; exact discard',()=>{
 const store=mem(),p=stage(store),h=approvePending(emptyHistory(),JSON.parse(p).pending,meta,true);
 const next=JSON.parse(demoPending(h));assert.throws(()=>stage(store,h,candidateJSON(next.baseline),candidateJSON(next.candidate)),{message:'HANDOFF_EXISTS'});
 assert.throws(()=>discardLocalHandoff(store,'wrong'),{message:'HANDOFF_CHANGED'});assert.equal(store.getItem(LOL_HANDOFF_KEY),p);
 discardLocalHandoff(store,p);assert.equal(store.getItem(LOL_HANDOFF_KEY),null);
});
test('transfer revalidates current baseline, malformed data and provider flags',()=>{
 const store=mem(),p=stage(store),h=approvePending(emptyHistory(),JSON.parse(p).pending,meta,true);
 assert.throws(()=>inspectLocalHandoff(store,h),{message:'HANDOFF_STALE'});
 store.setItem(LOL_HANDOFF_KEY,JSON.stringify({...JSON.parse(p),pending:JSON.stringify({...JSON.parse(JSON.parse(p).pending),source:'grid'})}));assert.throws(()=>inspectLocalHandoff(store,emptyHistory()),{message:'PENDING_ONLY'});
 store.setItem(LOL_HANDOFF_KEY,'bad');assert.throws(()=>inspectLocalHandoff(store,emptyHistory()),{message:'HANDOFF_INVALID'});
});
test('local baseline reads replayed version only; malformed storage is rejected',()=>{
 const store=mem();assert.equal(JSON.parse(localBaseline(store)).events.length,0);
 const p=exportLolReview(sample.baseline,sample.candidate,true),h=approvePending(emptyHistory(),p,meta,true);store.setItem(HISTORY_KEY,serializeHistory(h));
 assert.deepEqual(JSON.parse(localBaseline(store)).events,replayHistory(h).current);
 store.setItem(HISTORY_KEY,'{}');assert.throws(()=>localBaseline(store),{message:'INVALID_HISTORY'});
});
test('local audit does not leak into public model, articles, NBA performance or provider permissions',()=>{
 const before=nbaPerformance(),d=taipeiDate(),publicBefore=selectMatches({sport:'lol',date:d});
 const h=approvePending(emptyHistory(),exportLolReview(sample.baseline,sample.candidate,true),meta,true);assert.equal(replayHistory(h).current.length,2);
 assert.deepEqual(selectMatches({sport:'lol',date:d}),publicBefore);assert.equal(publicBefore.length,7);assert.ok(publicBefore.every(x=>x.demo));assert.deepEqual(nbaPerformance(),before);
 assert.ok(listArticles().every(a=>!a.matchId.includes('lol')));
 for(const id of ['grid','pandascore','oracle'])assert.throws(()=>assertSourceAllowed(id,'production'));
});
test('integrated LoL pages preserve date and region, and display explicit inactive analysis/performance',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};
 globalThis.document={querySelector:s=>s==='#app'?app:nav};const d=taipeiDate();globalThis.location={hash:lolRoute(d,'all','PCS')};
 globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(_a,_b,hash){location.hash=hash}}};
 try{await import('../public/app.mjs');assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,1);assert.match(app.innerHTML,/版本管理/);assert.match(app.innerHTML,/region=PCS/);
 app.handlers.change({target:{id:'lol-region',value:'LCK'}});assert.match(location.hash,/region=LCK/);
 location.hash='#match/demo-lol-1?status=final&region=LCK';listeners.hashchange();assert.match(app.innerHTML,/status=final&region=LCK/);assert.match(app.innerHTML,/LoL 真實分析發布尚未啟用/);
 location.hash='#lol-analysis?date='+d+'&status=final&region=LCK';listeners.hashchange();assert.match(app.innerHTML,/LoL 真實分析發布尚未啟用/);assert.match(app.innerHTML,/region=LCK/);assert.doesNotMatch(app.innerHTML,/NBA 結算資料準備狀態/);
 location.hash='#lol-performance?date='+d+'&status=final&region=LCK';listeners.hashchange();assert.match(app.innerHTML,/尚未啟用/);assert.match(app.innerHTML,/命中率<strong>—/);assert.doesNotMatch(app.innerHTML,/NBA 結算資料準備狀態/);
 location.hash='#performance';listeners.hashchange();assert.match(app.innerHTML,/NBA 結算資料準備狀態/);
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
test('review page explicit handoff action holds pending and only navigates after confirmed',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)};const session=mem(),storage=mem();
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:session});Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});let path=null;
 globalThis.document={getElementById:get,createElement:mk};globalThis.window={location:{assign:x=>{path=x}}};
 try{await import('../public/lol-review.mjs');get('sample').handlers.click();get('validate').handlers.click();get('review-transfer').handlers.click();assert.equal(path,null);get('review-confirm').checked=true;get('review-confirm').handlers.change();get('review-transfer').handlers.click();assert.equal(path,'/lol-history.html');assert.equal(JSON.parse(JSON.parse(session.getItem(LOL_HANDOFF_KEY)).pending).publication,'not-approved-not-published');assert.equal(storage.getItem(HISTORY_KEY),null);
 }finally{delete globalThis.document;delete globalThis.window;delete globalThis.sessionStorage;delete globalThis.localStorage}
});
test('history page incoming handoff needs preview and confirmation before saving, then clears exact pending',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)};const session=mem(),storage=mem();
 stage(session);
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:session});Object.defineProperty(globalThis,'localStorage',{configurable:true,value:storage});
 globalThis.document={getElementById:get,createElement:mk};globalThis.window={addEventListener(){}};get('action').value='apply';get('reviewer').value='TEST18';get('reason').value='虛構交接審核';
 try{await import('../public/lol-history.mjs');get('load-handoff').handlers.click();assert.match(get('history-status').textContent,/已載入/);assert.equal(get('save-action').disabled,true);assert.equal(storage.getItem(HISTORY_KEY),null);get('preview-action').handlers.click();assert.equal(get('save-action').disabled,true);get('action-confirm').checked=true;get('action-confirm').handlers.change();get('save-action').handlers.click();assert.match(get('history-status').textContent,/V1/);assert.equal(session.getItem(LOL_HANDOFF_KEY),null);assert.ok(storage.getItem(HISTORY_KEY));
 }finally{delete globalThis.document;delete globalThis.window;delete globalThis.sessionStorage;delete globalThis.localStorage}
});
