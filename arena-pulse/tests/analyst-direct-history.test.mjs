import test from 'node:test';
import assert from 'node:assert/strict';
import {directSettlement,validDirectSettlementRow} from '../public/analyst-direct-settlement.mjs';
import {directFeed,directHide} from '../server/analyst-direct-core.mjs';
import {projectDirectory,leaderboard,performance,scopeAvailable} from '../public/analyst-directory-core.mjs';
import {countRecords,projectCenter} from '../public/analyst-center-core.mjs';
import {publicationCatalog} from '../server/analyst-publication-core.mjs';
const start='2026-12-29T01:00:00.000Z',before='2026-12-28T23:00:00.000Z',end='2026-12-29T04:00:00.000Z',now='2026-12-29T13:00:00.000Z';
const nba={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'湖人',away:'勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:end,date:'2026-12-29',time:'09:00',status:'final',homeScore:110,awayScore:100,stage:'例行賽',demo:false};
const football={id:'of-fixture-football',source:'openfootball',sport:'football',league:'英超',home:'合成主隊',away:'合成客隊',homeId:'home-qa',awayId:'away-qa',date:'2026-12-29',sourceDate:'2026-12-29',startAt:start,status:'final',homeScore:1,awayScore:1,demo:false,kickoffChecked:true,scoreChecked:true,settlementAllowed:false,review:{kickoffChecked:true,scoreChecked:true,ft:[1,1],checked:'2026-12-29',refs:['https://www.premierleague.com/fixture-test']}};
const snap=m=>Object.fromEntries(['id','league','home','away','date','startAt','status'].map(k=>[k,k==='status'?'scheduled':m[k]]));
const d={schemaVersion:1,id:'fixture-auto',source:'analysis-center',category:'general',audience:'public',matchId:nba.id,title:'合成測試文章',summary:'合成測試摘要',body:'純功能驗證，不是實際賽事分析。',directions:[{market:'winner',side:'home'},{market:'spread',side:'away',line:10},{market:'total',direction:'over',line:211.5},{market:'team_total',side:'home',direction:'over',line:109.5},{market:'margin',side:'home',min:5,max:10}]};
const f={id:'fixture-football',source:'analysis-center',matchId:football.id,title:d.title,summary:d.summary,body:d.body,direction:'draw'};
const data={nba:{events:[nba],articles:[],audit:[],reviewLog:[]},football:{events:[football],articles:[],ledger:[]}};
const registry={schemaVersion:1,people:[{id:'author-fixture',name:'合成分析師',initials:'AF',bio:'離線測試',sports:['NBA','football'],registeredAt:'2026-01-01T00:00:00.000Z'},{id:'qa-fixture',name:'測試分析師',initials:'QA',bio:'測試用人物',sports:['NBA','football'],registeredAt:'2026-01-01T00:00:00.000Z'}],assignments:[]};
const base={sport:'NBA',author:'author-fixture',draft:d,snapshot:snap(nba),publishedAt:before,now,group:data.nba};
const fb={...base,sport:'football',draft:f,snapshot:snap(football),group:data.football};
const raw=(m,draft,author='author-fixture',id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')=>({id,analyst_id:author,sport:m.sport==='basketball'?'NBA':'football',draft,match_snapshot:snap(m),published_at:before,request_sha:'a'.repeat(64)});
const feed=async rows=>directFeed({gateway:{feed:async()=>rows},now,data,registry});
import {directHistoryPage,directSettlementSync,validateHistoryCursor} from '../server/analyst-direct-history.mjs';
const manager={user_id:'manager',role:'admin',active:true,analyst_id:null};
const store={accountCapability:async()=>true};
const rr=(m=nba,draft=d,author='author-fixture',id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa')=>({...raw(m,draft,author,id),hidden:false,cursor_at:before.replace('.000Z','.000000Z'),ledger:null});
const page=(rows,extra={})=>directHistoryPage({gateway:{history:async()=>rows},now,data,registry,...extra});
const args={member:manager,store,body:{cursor:null},now,data,registry};
const last=async r=>{let item;const gateway={history:async()=>[r],recordSettlements:async(_actor,items)=>{item=items[0];return [{publication_id:r.id,sequence:1,recorded:true}]}};assert.equal((await directSettlementSync({...args,gateway})).written,1);return {sequence:1,requestSha:item.requestSha,source:item.source,revision:item.revision,observedAt:item.observedAt,finalScore:item.finalScore,outcomes:item.outcomes,recordedAt:now};};
test('public history holds new results until manager persists exact server-derived candidate',async()=>{
 const r=rr(),p=await page([r]);assert.equal(p.awaiting,1);assert.equal(p.rows[0].settlement.reason,'AWAITING_LEDGER');assert.equal(p.performanceRows[0].ledgerSequence,0);
 const ledger=await last(r),saved=await page([{...r,ledger}]);assert.equal(saved.rows[0].settlement.state,'settled');assert.equal(saved.performanceRows[0].ledgerSequence,1);assert.equal(saved.awaiting,0);
 assert.equal(performance(saved.performanceRows,{},now).hit,3);
});
test('hidden content is never returned, but saved historical performance survives',async()=>{
 const r=rr(),ledger=await last(r),p=await page([{...r,hidden:true,ledger}]);assert.equal(p.rows.length,0);assert.equal(p.performanceRows.length,1);assert.equal(p.performanceRows[0].hidden,true);assert.equal(JSON.stringify(p).includes(d.body),false);
 const model=projectDirectory(registry,{...projectCenter(data,now),directRows:p.rows,directPerformanceRows:p.performanceRows,directComplete:true},now);assert.equal(model.directComplete,true);assert.equal(model.rows.length,0);assert.equal(performance(model.performanceRows,{},now).decided,4);
 const archived=await page([{...r,ledger}],{data:{...data,nba:{...data.nba,events:[]}}});assert.equal(archived.rows[0].settlement.state,'settled');
});
test('QA excluded and forbidden users cannot trigger durable settlement',async()=>{
 const r=rr(nba,d,'qa-fixture');assert.equal((await page([r])).awaiting,0);let writes=0;const gateway={history:async()=>[r],recordSettlements:async()=>{writes++;return []}};
 assert.equal((await directSettlementSync({...args,gateway})).written,0);assert.equal(writes,0);
 await assert.rejects(directSettlementSync({...args,gateway,member:{...manager,role:'analyst',analyst_id:'qa-fixture'}}));assert.equal(writes,0);
});
test('newer score corrections are pending until appended; stale and tampered receipts fail closed',async()=>{
 const r=rr(),ledger=await last(r),record={...r,ledger},corrected={...nba,homeScore:115,updatedAt:'2026-12-29T12:00:00.000Z'},changed={...data,nba:{...data.nba,events:[corrected]}};
 const p=await page([record],{data:changed});assert.equal(p.awaiting,1);assert.equal(p.rows[0].settlement.reason,'CORRECTION_AWAITING_LEDGER');
 const stale=await page([record],{data:{...changed,nba:{...changed.nba,events:[{...corrected,updatedAt:end}]}}});assert.equal(stale.awaiting,0);assert.equal(stale.rows[0].settlement.reason,'CORRECTION_STALE');
 await assert.rejects(page([{...r,ledger:{...ledger,outcomes:['miss','miss','miss','miss','miss']}}]));
 await assert.rejects(directSettlementSync({...args,data:changed,gateway:{history:async()=>[record],recordSettlements:async()=>[{publication_id:r.id,sequence:1,recorded:true}]}}));
});
test('100+1 page preserves exact ties and cursor, detects duplicates and invalid cursor',async()=>{
 const rows=Array.from({length:101},(_,i)=>{const m={...nba,id:'bdl-nba:'+String(999-i)};return rr(m,{...d,id:'article-'+i,matchId:m.id},'author-fixture','aaaaaaaa-aaaa-4aaa-8aaa-'+String(999-i).padStart(12,'0'));});
 const first=await page(rows);assert.equal(first.rows.length,100);assert.equal(first.next.beforeId,rows[99].id);assert.equal(first.next.beforeAt,rows[99].cursor_at);
 const second=await page(rows.slice(100),{cursor:first.next});assert.equal(second.rows.length,1);assert.equal(second.next,null);assert.equal(second.asOf,now);
 await assert.rejects(page([rows[0],rows[0]]));await assert.rejects(page([rows[0]],{cursor:first.next}));assert.throws(()=>validateHistoryCursor({...first.next,beforeAt:before},now));
});

test('auto-saved result survives older scheduled archive; automatic path never impersonates manager',async()=>{
 const {directAutoSettlementSync}=await import('../server/analyst-direct-history.mjs');
 const r=rr(),ledger=await last(r),scheduled={...nba,status:'scheduled',homeScore:null,awayScore:null,updatedAt:before};
 const staleData={...data,nba:{...data.nba,events:[scheduled]}};
 const p=await page([{...r,ledger}],{data:staleData});
 assert.equal(p.rows[0].settlement.state,'settled');
 let invoked=0;
 const result=await directAutoSettlementSync({body:{cursor:null},gateway:{history:async()=>[r],recordAutoSettlements:async items=>{invoked++;assert.equal(items[0].publicationId,r.id);return [{publication_id:r.id,sequence:1,recorded:true}]}},now,data:staleData,settlementData:data,registry});
 assert.equal(invoked,1);assert.equal(result.written,1);
});
