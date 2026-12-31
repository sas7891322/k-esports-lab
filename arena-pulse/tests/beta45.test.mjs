import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {unifiedAccess,wrapUnifiedInputs,prepareUnified,confirmedUnifiedExport,publicationOverview,unifiedKind} from '../public/unified-publication-core.mjs';
import {unifiedData} from '../public/unified-publication-data.mjs';
import {selectDemoScenario,MEMBER_DEMO_KEY} from '../public/member-core.mjs';
import {parseHandoff} from '../public/handoff-core.mjs';
import {readFootballBatch} from '../public/football-batch-core.mjs';
import {approveDraft} from '../public/article-core.mjs';
const actual=unifiedData(),historical=JSON.parse(readFileSync(new URL('./fixtures/beta8-nba-schedule.json',import.meta.url),'utf8')),ctx={...actual,nbaEvents:[...actual.nbaEvents.filter(e=>e.date!==historical.date),...historical.events]},pre='2026-12-25T12:00:00.000Z',post='2026-12-26T12:00:00.000Z';
const nba={schemaVersion:1,id:'fixture-nba',matchId:'bdl-nba:21717864',source:'analysis-center',category:'general',audience:'public',title:'Fixture NBA',summary:'Synthetic only',body:'Not actual analysis.',directions:[{market:'winner',side:'home'}]};
const football={id:'fixture-football',matchId:'of-2026-27-es-RMA-GET',source:'analysis-center',title:'Fixture football',summary:'Synthetic only',body:'Not actual analysis.',direction:'draw'};
const held={id:'fixture-baseball',matchId:'pending-external-id',source:'analysis-center',league:'MLB',title:'Fixture hold',summary:'Not analysis',body:'No verified source'};
const lol={...held,id:'fixture-lol',league:'LCK'};
const pack=(entries)=>JSON.stringify({kind:unifiedKind,entries});
const mixed=pack([{sport:'basketball',draft:nba},{sport:'football',draft:football}]);
const storage=role=>{const m=new Map(),s={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};selectDemoScenario(s,role);return s};
test('unified role gate: edit and review separated from inspect, guest and other roles blocked',()=>{
 for(const role of ['guest','active','entitlementReviewer','entitlementOperator'])assert.deepEqual(unifiedAccess(storage(role)),{id:role,edit:false,review:false,inspect:false});
 for(const [role,k] of [['editor','edit'],['reviewer','review'],['admin','inspect']])assert.equal(unifiedAccess(storage(role))[k],true);
 const s=storage('editor');s.setItem(MEMBER_DEMO_KEY,'bad');assert.equal(unifiedAccess(s).edit,false);
});
test('single native files and native batches adapt to same explicit mixed preview; native output accepted by existing parsers',()=>{
 const inputs=[JSON.stringify(nba),JSON.stringify(football)],raw=wrapUnifiedInputs(inputs),p=prepareUnified(raw,ctx,pre);
 assert.equal(p.exportable,true);assert.equal(p.held,0);assert.equal(p.rows.length,2);assert.deepEqual(p.rows.map(r=>r.league),['NBA','西甲']);
 const a=parseHandoff(p.formats.basketball,ctx.nbaEvents,[],pre),b=readFootballBatch(p.formats.football,ctx.footballEvents,[],pre);
 assert.deepEqual(a.articles,[nba]);assert.deepEqual(b.articles,[football]);
 assert.equal(prepareUnified(wrapUnifiedInputs([p.formats.basketball,p.formats.football]),ctx,pre).canonical,p.canonical);
 assert.equal(prepareUnified(mixed,ctx,pre).previewKey,p.previewKey);
});
test('all four scopes recognized but real-source holds prevent all native export; MLB/CPBL and LoL held only',()=>{
 const raw=pack([{sport:'basketball',draft:nba},{sport:'football',draft:football},{sport:'baseball',draft:held},{sport:'baseball',draft:{...held,id:'cpbl',league:'CPBL'}},{sport:'lol',draft:lol}]);
 const p=prepareUnified(raw,ctx,pre);assert.equal(p.held,3);assert.equal(p.rows.length,5);assert.equal(p.exportable,false);assert.deepEqual(p.formats,{});
 assert.ok(p.rows.filter(r=>r.held).every(r=>r.match===null));
 assert.throws(()=>confirmedUnifiedExport(storage('reviewer'),'review',raw,p.previewKey,true,ctx,pre,'basketball'),/SOURCE_HOLD/);
 assert.throws(()=>prepareUnified(pack([{sport:'baseball',draft:{...held,matchId:'demo-baseball-1'}}]),ctx,pre),/INVALID_HELD/);
 assert.throws(()=>prepareUnified(pack([{sport:'lol',draft:{...lol,league:'MLB'}}]),ctx,pre),/INVALID_HELD/);
});
test('mixed batch fails closed on duplicate article IDs across sports, unknown source, stale kickoff and malformed fields',()=>{
 for(const entries of [[{sport:'basketball',draft:nba},{sport:'football',draft:{...football,id:nba.id}}],[{sport:'football',draft:{...football,source:'demo'}}],[{sport:'lol',draft:{...lol,body:''}}],[{sport:'dota',draft:football}],[{sport:'basketball',draft:{...nba,matchId:football.matchId}}]])assert.throws(()=>prepareUnified(pack(entries),ctx,pre));
 assert.throws(()=>prepareUnified(mixed,ctx,post),/NOT_PRE_GAME/);
 assert.throws(()=>wrapUnifiedInputs([' '.repeat(262145)]),/INPUT_SIZE/);
 assert.throws(()=>wrapUnifiedInputs(Array(21).fill(JSON.stringify(nba))),/INPUT_SIZE/);
 assert.throws(()=>prepareUnified(pack(Array.from({length:11},(_,i)=>({sport:'football',draft:{...football,id:'f-'+i}}))),ctx,pre));
 const approved=approveDraft(nba,ctx.nbaEvents,{reviewDigest:'a'.repeat(64),now:pre});assert.throws(()=>prepareUnified(pack([{sport:'football',draft:{...football,id:nba.id}}]),{...ctx,nbaArticles:[approved]},pre),/DUPLICATE/);
});
test('confirmed native export validates exact preview, sport, identity, kickoff and updated source match facts',()=>{
 const p=prepareUnified(mixed,ctx,pre),s=storage('reviewer');
 assert.equal(confirmedUnifiedExport(s,'review',mixed,p.previewKey,true,ctx,pre,'basketball'),p.formats.basketball);
 assert.equal(confirmedUnifiedExport(s,'review',mixed,p.previewKey,true,ctx,pre,'football'),p.formats.football);
 assert.throws(()=>confirmedUnifiedExport(s,'review',mixed,p.previewKey,false,ctx,pre,'football'),/CONFIRM/);
 assert.throws(()=>confirmedUnifiedExport(s,'review',mixed,p.previewKey,true,ctx,post,'football'),/NOT_PRE_GAME/);
 assert.throws(()=>confirmedUnifiedExport(s,'review',mixed,p.previewKey,true,{...ctx,footballRevision:'changed'},pre,'football'),/STALE/);
 assert.throws(()=>confirmedUnifiedExport(s,'review',mixed,p.previewKey,true,{...ctx,footballEvents:ctx.footballEvents.map(m=>m.id===football.matchId?{...m,home:'changed'}:m)},pre,'football'),/STALE/);
 selectDemoScenario(s,'admin');assert.throws(()=>confirmedUnifiedExport(s,'review',mixed,p.previewKey,true,ctx,pre,'football'),/DENIED/);
});
test('completed NBA cannot enter pregame export even with historical clock',()=>assert.throws(()=>prepareUnified(mixed,actual,pre),/NOT_PRE_GAME/));
test('overview reads real snapshots with isolated stats, held sources remain zero truth not fake zero percent, no aggregate rate',()=>{
 const rows=publicationOverview(actual,post),by=Object.fromEntries(rows.map(r=>[r.sport,r]));
 assert.equal(by.basketball.events,32);assert.equal(by.basketball.final,29);assert.equal(by.basketball.eligible,3);assert.equal(by.basketball.performance.rate,null);
 assert.equal(by.football.events,1752);assert.equal(by.football.final,53);assert.equal(by.football.revision,'beta48-r2');assert.equal(by.football.performance.rate,null);assert.equal(by.football.leagues.reduce((n,r)=>n+r.events,0),1752);
 for(const s of ['baseball','lol']){assert.equal(by[s].events,0);assert.equal(by[s].state,'source-hold');assert.equal(by[s].performance,null);assert.ok(by[s].leagues.every(l=>l.events===0&&l.performance===null))}
 const invalid=publicationOverview({...actual,nbaHistory:null},post);assert.equal(invalid[0].state,'invalid');assert.equal(invalid[0].events,null);assert.equal(invalid.find(r=>r.sport==='football').events,1752);
});
test('unified report uses legacy per-sport dataset only; no browser write or new external service',()=>{
 const html=readFileSync('public/unified-publication.html','utf8'),js=readFileSync('public/unified-publication.mjs','utf8'),app=readFileSync('public/app.mjs','utf8');
 assert.match(html,/noindex,nofollow,noarchive/);assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|localStorage|innerHTML|indexedDB|sendBeacon/);
 for(const f of ['lolPerformanceBlock','baseballPerformanceBlock']){const line=app.split('\n').find(l=>l.startsWith('function '+f));assert.match(line,/0 場/);assert.doesNotMatch(line,/footballSnapshotGames/)}
});
