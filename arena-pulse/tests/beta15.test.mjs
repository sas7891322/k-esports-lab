import test from 'node:test';import assert from 'node:assert/strict';
import {lolDemoSeries,normalizeLolSeries,lolRegions,lolRegionCounts,selectLolRegion} from '../public/lol-core.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
import {taipeiDate,nbaPerformance,groupMatches,selectMatches} from '../public/model.mjs';
const date='2026-12-25',rows=lolDemoSeries(date),base=rows[0];
test('LoL PC scope, stable namespaces, seven groups, Taiwan dates and series units',()=>{
 assert.deepEqual(rows.map(m=>m.league),lolRegions);assert.equal(new Set(rows.map(m=>m.id)).size,7);
 assert.ok(rows.every(m=>m.date===date&&m.demo&&m.scoreUnit==='games'));assert.equal(groupMatches(rows).length,7);
 assert.equal(lolRegionCounts(rows).all,7);assert.equal(selectLolRegion(rows,'PCS').length,1);assert.throws(()=>selectLolRegion(rows,'CS2'));
});
test('BO1, BO3 and BO5 permit only valid winning scores',()=>{
 for(const bestOf of [1,3,5]){const n=(bestOf+1)/2;assert.equal(normalizeLolSeries({...base,bestOf,homeScore:n,awayScore:n-1}).winsNeeded,n);
 for(const [a,b] of [[n,n],[n+1,0],[n-1,0],[null,null],[-1,0]])assert.throws(()=>normalizeLolSeries({...base,bestOf,homeScore:a,awayScore:b}));}
 assert.throws(()=>normalizeLolSeries({...base,bestOf:2}));
});
test('scheduled and live scores fail closed; no unsupported region or source',()=>{
 for(const row of [{status:'scheduled'},{status:'live'},{source:'grid',demo:false},{sport:'football'},{league:'Dota 2'},{homeScore:1,awayScore:null}])assert.throws(()=>normalizeLolSeries({...base,...row}));
 for(const id of ['grid','pandascore','oracle'])for(const mode of ['offline-test','demo','production','live'])assert.throws(()=>assertSourceAllowed(id,mode));
});
test('LoL fixtures do not leak into NBA or real performance',()=>{assert.equal(selectMatches({sport:'lol',date:taipeiDate()}).length,7);assert.ok(selectMatches({sport:'basketball',date:taipeiDate()}).every(m=>!m.demo));assert.equal(nbaPerformance().error,false)});
test('LoL board all regions, optional filter, series detail and unsynced date',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:'#lol?date='+taipeiDate()+'&status=all'};
 globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(_a,_b,hash){location.hash=hash}}};
 try{await import('../public/app.mjs');assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,7);assert.match(app.innerHTML,/BO1／BO3／BO5/);assert.match(app.innerHTML,/虛構測試/);
 app.handlers.change({target:{id:'lol-region',value:'PCS'}});assert.equal((app.innerHTML.match(/class="match"/g)||[]).length,1);assert.match(app.innerHTML,/demo-lol-6/);
 location.hash='#match/demo-lol-1';listeners.hashchange();assert.match(app.innerHTML,/勝出所需局數/);assert.match(app.innerHTML,/不納入真實結算或績效/);assert.doesNotMatch(app.innerHTML,/（主）/);
 location.hash='#lol?date=2099-01-01&status=all';listeners.hashchange();assert.match(app.innerHTML,/尚無 LoL 資料/);
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
