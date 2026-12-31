import test from 'node:test';
import assert from 'node:assert/strict';
import inbox from '../server/analyst-daily-inbox.json' with {type:'json'};
import {dailyInbox,dailyImportToken} from '../server/analyst-daily-inbox-core.mjs';
import {validateDaily} from '../public/nba-public-daily-core.mjs';
import {createFeed} from '../public/nba-feed-core.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
const lock='2026-01-01T08:00:00.000Z',now='2026-01-01T10:00:00.000Z',start='2026-01-02T02:00:00.000Z';
const nba={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'洛杉磯湖人',away:'金州勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:lock,date:'2026-01-02',time:'10:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const entry={time:'10:00',away:'GSW',home:'LAL',category:'general',title:'測試文章',summary:'測試摘要',body:'測試正文',primary:{market:'winner',side:'home'},secondary:{market:'total',direction:'under',line:220.5}};
const raw={schemaVersion:1,kind:'arena-pulse-nba-public-daily',audience:'public',date:'2026-01-02',lockedAt:lock,entries:[entry]};
const manager={role:'admin',active:true,analyst_id:null,user_id:'test-manager'};
const data=(events=[])=>({nba:{events,articles:[],audit:[],reviewLog:[]},football:{events:[],articles:[],ledger:[]}});
const feed=createFeed([{schemaVersion:1,source:'bdl-nba',date:nba.date,syncedAt:now,events:[nba]}]);
function fixture(enabled=true,initial=[]){let rows=[...initial],calls=0;return {accountCapability:async()=>enabled,ownRows:async()=>rows,insertMany:async batch=>{calls++;rows=rows.concat(batch.map((x,i)=>({...x,id:'test-'+i})));return rows.slice(-batch.length)},get calls(){return calls;},get rows(){return rows;}};}
const run=(store,overrides={})=>dailyInbox({store,member:manager,now,raw,data:data(),feedReader:async()=>feed,check:()=>({state:'preparation'}),...overrides});
test('committed server-only inbox remains strict public schema, independent of future build date',()=>{if(inbox!==null)assert.doesNotThrow(()=>validateDaily(inbox,inbox.lockedAt));});
test('only authorized station manager can read inbox or import; private fields rejected',async()=>{
 await assert.rejects(run(fixture(false)),/DAILY_MANAGER_ONLY/);
 await assert.rejects(run(fixture(),{member:{...manager,role:'analyst',analyst_id:'test-author'}}),/DAILY_MANAGER_ONLY/);
 for(const rawBad of [{...raw,private:{}},{...raw,entries:[{...entry,body:'私人投注資料'}]}])await assert.rejects(run(fixture(),{raw:rawBad}),/DAILY_INBOX_INVALID/);
 assert.throws(()=>dailyImportToken({token:'a'.repeat(64),owner:'fake'}),/INVALID_ACTION/);
});
test('real-matched unreviewed source generates preparation draft only; batch insert at most once and no publication proof',async()=>{
 const store=fixture(),p=await run(store);
 assert.equal(p.canImport,true);assert.equal(p.preparationOnly,true);assert.equal(p.rows[0].state,'review');assert.equal(p.performance.published,0);
 assert.equal(store.calls,0);const saved=await run(store,{importToken:p.token});assert.equal(saved.created,1);assert.equal(store.calls,1);
 assert.deepEqual(store.rows[0].request.payload.draft.directions,[entry.primary,entry.secondary]);assert.equal(store.rows[0].request.payload.draft.id,'nba-public-20260102-123');assert.equal(store.rows[0].request.payload.preparationOnly,true);assert.equal(store.rows[0].state,'draft');assert.equal(store.rows[0].publishedAt,undefined);
 await assert.rejects(run(store,{importToken:p.token}),/DAILY_INBOX_CHANGED/);
 const next=await run(store);assert.equal(next.canImport,false);assert.equal(next.savedCount,1);assert.equal(store.calls,1);
});
test('reviewed source permits draft only; match conflicts, missing batch members and past kickoff block entire import',async()=>{
 const store=fixture(),ready=await run(store,{data:data([nba]),check:()=>({state:'ready'})});assert.equal(ready.preparationOnly,false);assert.equal(ready.canImport,true);
 const missing=await run(store,{raw:{...raw,entries:[{...entry,time:'10:01'}]}});assert.equal(missing.canImport,false);
 const extra={...nba,id:'bdl-nba:124',externalId:'124',homeId:'nba-team-BOS',awayId:'nba-team-CLE',startAt:'2026-01-02T03:00:00.000Z',time:'11:00'};
 const partial=await run(store,{data:data([nba,extra]),check:()=>({state:'ready'})});assert.equal(partial.omitted.length,1);assert.equal(partial.canImport,false);
 const elapsed=await run(store,{now:start});assert.equal(elapsed.canImport,false);
 assert.equal(store.calls,0);
});
test('existing manually edited article is not overwritten, even with another ID',async()=>{
 const other={id:'existing',owner_id:manager.user_id,version:3,state:'returned',request:{operation:'article',payload:{sport:'NBA',draft:{id:'custom-id',matchId:nba.id,title:'我的修改'}}}};
 const store=fixture(true,[other]),r=await run(store);assert.equal(r.savedCount,1);assert.equal(r.canImport,false);assert.equal(store.rows[0].request.payload.draft.title,'我的修改');assert.equal(store.calls,0);
});
test('provider unavailable cannot create unverified fictitious match; empty inbox safe',async()=>{
 const store=fixture(),res=await run(store,{feedReader:async()=>{throw Error('offline')}});assert.equal(res.canImport,false);assert.equal(res.feedState,'unavailable');
 assert.equal((await run(store,{raw:null})).status,'empty');
});
test('daily endpoints require existing authenticated same-origin preview session',async()=>{
 const origin='https://preview.example.com',env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 const h=handlerWith({env,fetcher:()=>{throw Error('must not call')}});
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=daily-inbox'))).status,401);
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=daily-save-batch',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({token:'a'.repeat(64)})}))).status,401);
 assert.equal((await handlerWith({env:{...env,VERCEL_ENV:'production'}})(new Request(origin+'/api/analyst-members?action=daily-inbox'))).status,503);
});
