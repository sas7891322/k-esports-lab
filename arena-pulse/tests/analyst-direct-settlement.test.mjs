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
test('NBA five markets follow locked rule and verified final with push excluded from decided',()=>{
 const r=directSettlement(base);assert.deepEqual(r.states,['hit','push','miss','hit','hit']);assert.deepEqual(r.finalScore,[110,100]);assert.equal(r.settlement.source,'nba-reviewed-archive');
});
test('non-final, postponed, missing, duplicate, changed kickoff and swapped names never graded',()=>{
 for(const [ev,state] of [[{...nba,status:'live'},'pending'],[{...nba,status:'scheduled'},'pending'],[{...nba,status:'postponed'},'review'],[{...nba,startAt:end},'review'],[{...nba,home:nba.away,away:nba.home},'review']]){
  const r=directSettlement({...base,group:{events:[ev]}});assert.equal(r.settlement.state,state);assert.equal(r.finalScore,null);assert.equal(r.states,null);
 }
 for(const events of [[],[nba,nba]])assert.equal(directSettlement({...base,group:{events}}).settlement.state,'review');
});
test('NBA demo, auto-display, settlement forbidden, future, tied and malformed results remain held',()=>{
 for(const ev of [{...nba,demo:true},{...nba,autoDisplay:true},{...nba,settlementAllowed:false},{...nba,updatedAt:'2026-12-30T00:00:00.000Z'},{...nba,updatedAt:start},{...nba,awayScore:110},{...nba,homeScore:-1}]){
  const r=directSettlement({...base,group:{events:[ev]}});assert.equal(r.settlement.state,'review');assert.equal(r.finalScore,null);
 }
 assert.equal(directSettlement({...base,verified:false}).settlement.state,'review');
});
test('football draw, home win and away loss derived from full-time confirmed official review',()=>{
 assert.deepEqual(directSettlement(fb).states,['hit']);
 assert.deepEqual(directSettlement({...fb,draft:{...f,direction:'away'}}).states,['miss']);
 const changed={...football,homeScore:2,review:{...football.review,ft:[2,1]}};
 assert.deepEqual(directSettlement({...fb,draft:{...f,direction:'home'},group:{events:[changed]}}).states,['hit']);
});
test('football unreviewed, display-only, future review, invalid refs and conflict do not settle',()=>{
 for(const ev of [{...football,scoreChecked:false},{...football,displayRevision:true},{...football,kickoffChecked:false},{...football,review:{...football.review,checked:'2026-12-30'}},{...football,review:{...football.review,refs:['https://example.invalid/fixture']}},{...football,review:{...football.review,ft:[3,1]}}]){
  assert.equal(directSettlement({...fb,group:{events:[ev]}}).settlement.state,'review');
 }
});
test('actual direct feed merges both sports and statistics without writing data or requiring per-article review',async()=>{
 const rows=(await feed([raw(nba,d),raw(football,f,'author-fixture','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb')])).rows;
 assert.equal(rows.every(r=>validDirectSettlementRow(r,now)),true);
 const model=projectDirectory(registry,{...projectCenter(data,now),directRows:rows,directComplete:true},now);
 assert.equal(model.rows.length,2);assert.deepEqual(performance(model.rows,{analystId:'author-fixture'},now),{articles:2,hit:4,miss:1,push:1,pending:0,decided:5,rate:.8,decidedMatches:2});
 assert.equal(model.rows[0].proof.startsWith('neon:'),true);assert.equal(model.rows[0].publishedAt,before);assert.equal(model.rows[0].match.status,'final');
});
test('QA publication remains visible pending but excluded from all statistics and ranking',async()=>{
 const row=(await feed([raw(nba,d,'qa-fixture')])).rows[0];assert.equal(row.performanceExcluded,true);assert.equal(row.finalScore,null);assert.equal(row.settlement.reason,'QA_EXCLUDED');
 const model=projectDirectory(registry,{...projectCenter(data,now),directRows:[row]},now);
 assert.equal(model.rows.length,1);assert.equal(countRecords(model.rows).articles,0);assert.equal(leaderboard(model,{},now).unranked.some(x=>x.person.id==='qa-fixture'),false);
});
test('incomplete feed or malformed settlement prevents misleading cumulative rank',async()=>{
 const row=(await feed([raw(nba,d)])).rows[0],projection=projectCenter(data,now);
 const limited=projectDirectory(registry,{...projection,directRows:[row],directComplete:false},now);assert.equal(scopeAvailable(limited,'NBA'),false);assert.equal(leaderboard(limited,{sport:'NBA'},now).available,false);
 const forged=projectDirectory(registry,{...projection,directRows:[{...row,finalScore:[55,2]}],directComplete:true},now);assert.equal(forged.rows.length,0);assert.equal(forged.directComplete,false);
});
test('catalog includes direct stats when complete, holds incomplete stats without blocking authoring',async()=>{
 const rows=(await feed([raw(nba,d)])).rows,member={user_id:'fixture-author-user',role:'analyst',analyst_id:'author-fixture',active:true};
 const good=await publicationCatalog({member,store:{},now,data,registry,directRows:rows});assert.equal(good.stats.decided,4);
 const partial=await publicationCatalog({member,store:{},now,data,registry,directRows:rows,directComplete:false});assert.equal(partial.stats,null);assert.deepEqual(partial.matches,good.matches);
});
test('moderation excludes a hidden article from derived results; no new performance stays behind',async()=>{
 let rows=[raw(nba,d)];const gateway={feed:async()=>rows,hide:async(_a,id)=>{rows=[];return [{id,hidden_at:now}];}};
 assert.equal((await directFeed({gateway,now,data,registry})).rows.length,1);
 await directHide({gateway,member:{user_id:'manager',role:'admin',analyst_id:null,active:true},store:{accountCapability:async()=>true},body:{id:rows[0].id,reason:'QA cleanup'}});
 assert.deepEqual((await directFeed({gateway,now,data,registry})).rows,[]);
});
