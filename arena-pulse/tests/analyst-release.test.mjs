import test from 'node:test';import assert from 'node:assert/strict';
import {releaseAction,releaseIndex,validateReceipt} from '../server/analyst-release-core.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
const NOW='2026-12-29T10:00:00.000Z',START='2026-12-30T12:00:00.000Z',ID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',RID='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const manager={user_id:'manager',role:'admin',active:true,analyst_id:null},other={...manager,user_id:'reviewer'},analyst={user_id:'author',role:'analyst',active:true,analyst_id:'other-author'};
const m={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'湖人',away:'勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:START,updatedAt:NOW,date:'2026-12-30',time:'20:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const req=makeRequest('article',{sport:'NBA',analystId:'editorial-desk',matchStartAt:START,preparationOnly:false,draft:{schemaVersion:1,id:'release-fixture',matchId:m.id,source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'}]}},NOW);
const data={nba:{articles:[],events:[m],audit:[],reviewLog:[]},football:{events:[],articles:[],ledger:[]}};
const registry={schemaVersion:1,people:[],assignments:[]};
const row={id:ID,owner_id:manager.user_id,reviewed_by:other.user_id,request:req,state:'accepted',version:3,review_note:'覆核',updated_at:NOW,planned_publish_at:null};
const raw={id:RID,request_id:ID,request_version:3,request_sha:'a'.repeat(64),confirmed_at:NOW};
const fixture=(r=row,enabled=true)=>{let receipts=[],writes=0;return {one:async()=>r,accountCapability:async()=>enabled,releaseReceipts:async()=>receipts,releaseConfirm:async(id,version)=>{assert.equal(id,ID);assert.equal(version,3);if(!receipts.length){receipts.push(raw);writes++;}return receipts[0]},get writes(){return writes}}};
const params={member:manager,now:NOW,data,registry};
const preview=(store,opts={})=>releaseAction({...params,store,action:'release-preview',body:{id:ID,version:3},...opts});
const confirm=(store,token,opts={})=>releaseAction({...params,store,action:'release-confirm',body:{id:ID,version:3,token},...opts});
test('reviewed exact pregame article preview is read-only, confirmation produces durable idempotent intent only',async()=>{
 const store=fixture(),p=await preview(store);assert.equal(p.articleId,'release-fixture');assert.equal(p.startAt,START);assert.equal(store.writes,0);
 const r=await confirm(store,p.token);assert.equal(r.published,false);assert.equal(r.stage,'confirmed-intent');assert.equal(r.receipt.id,RID);assert.equal(store.writes,1);
 assert.deepEqual(await confirm(store,p.token),r);assert.equal(store.writes,1);
 const index=await releaseIndex(manager,store);assert.equal(index.manager,true);assert.equal(index.receipts.length,1);assert.equal(index.receipts[0].id,RID);assert.equal(index.receipts[0].publishedAt,undefined);
});
test('only account manager, separate reviewer, exact version and fresh schedule can proceed',async()=>{
 for(const [r,enabled,member,code] of [[row,false,manager,/RELEASE_MANAGER_ONLY/],[row,true,analyst,/RELEASE_MANAGER_ONLY/],[{...row,state:'submitted'},true,manager,/HANDOFF_NOT_READY/],[{...row,reviewed_by:manager.user_id},true,manager,/HANDOFF_NOT_READY/],[{...row,version:4},true,manager,/STALE_VERSION/]]){
  const store=fixture(r,enabled);await assert.rejects(preview(store,{member}),code);assert.equal(store.writes,0);
 }
 const s=fixture(),p=await preview(s);await assert.rejects(confirm(s,p.token,{now:START}),/HANDOFF_NOT_READY/);assert.equal(s.writes,0);
});
test('digest binds exact content and stage; altered confirmation input fails closed',async()=>{
 const s=fixture(),p=await preview(s);await assert.rejects(confirm(s,'b'.repeat(64)),/RELEASE_STALE/);
 const changed=fixture({...row,request:{...req,payload:{...req.payload,draft:{...req.payload.draft,body:'修改後的文章'}}}});
 await assert.rejects(confirm(changed,p.token),/RELEASE_STALE/);assert.equal(changed.writes,0);
 await assert.rejects(confirm(s,p.token,{body:{id:ID,version:3,token:p.token,publishedAt:NOW}}),/INVALID_ACTION/);
});
test('unmatched receipt or expired timestamp cannot be reported as confirmed',async()=>{
 const s=fixture();s.releaseConfirm=async()=>({...raw,request_id:RID});const p=await preview(s);await assert.rejects(confirm(s,p.token),/RELEASE_UNCONFIRMED/);
 s.releaseConfirm=async()=>({...raw,confirmed_at:START});await assert.rejects(confirm(s,p.token),/RELEASE_UNCONFIRMED/);
 assert.throws(()=>validateReceipt({...raw,request_sha:'fake'}),/RELEASE_UNCONFIRMED/);
});
test('unavailable release migration does not falsely enable or block the original editorial queue',async()=>{
 assert.deepEqual(await releaseIndex(manager,{}),{available:false,manager:false,receipts:[]});
 assert.deepEqual(await releaseIndex(manager,{releaseReceipts:async()=>{throw Error('RELEASE_SERVICE_UNAVAILABLE')}}),{available:false,manager:false,receipts:[]});
 const s=fixture();const i=await releaseIndex(other,s);assert.equal(i.available,true);assert.equal(i.receipts.length,0);
});
test('release actions are PREVIEW only and session gated, POST same-origin',async()=>{
 const origin='https://preview.example.com',env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 const h=handlerWith({env,fetcher:()=>{throw Error('no API call')}});
 for(const action of ['release-preview','release-confirm']){
  const url=origin+'/api/analyst-members?action='+action;
  assert.equal((await h(new Request(url))).status,405);
  assert.equal((await h(new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}))).status,401);
  assert.equal((await h(new Request(url,{method:'POST',headers:{origin:'https://attacker.example','content-type':'application/json'},body:'{}'}))).status,403);
  assert.equal((await handlerWith({env:{...env,VERCEL_ENV:'production'}})(new Request(url,{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}))).status,503);
 }
});
