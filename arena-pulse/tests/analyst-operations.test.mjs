import test from 'node:test';
import assert from 'node:assert/strict';
import {operationsReadiness} from '../server/analyst-operations-core.mjs';
import {readFileSync} from 'node:fs';
const now='2026-12-31T00:00:00.000Z',member={role:'admin',active:true,user_id:'admin',analyst_id:null};
const store={accountCapability:async()=>true};
const row=(state,opts={})=>({sport:'NBA',match:{startAt:'2026-12-30T00:00:00.000Z'},settlement:{state,reason:null},ledgerSequence:0,recordedAt:null,id:'secret',analystId:'private',...opts});
const args={member,store,now,openGateway:async()=>({})};
const history=rows=>({available:true,asOf:now,next:null,performanceRows:rows});
test('manager-only check rejects before opening gateway',async()=>{
 let opened=0;const openGateway=async()=>{opened++;};
 for(const m of [{...member,active:false},{...member,role:'analyst',analyst_id:'actual-author'},null])await assert.rejects(operationsReadiness({...args,member:m,openGateway}),/NOT_AUTHORIZED|ACCOUNT_MANAGER_REQUIRED/);
 await assert.rejects(operationsReadiness({...args,store:{accountCapability:async()=>false},openGateway}),/ACCOUNT_MANAGER_REQUIRED/);
 assert.equal(opened,0);
});
test('history checks discriminate saved, pending, review and excluded; no private row details or false heartbeat',async()=>{
 const saved='2026-12-30T03:00:00.000Z';
 const result=await operationsReadiness({...args,readHistory:async()=>history([
  row('settled',{hidden:true,ledgerSequence:1,recordedAt:saved}),
  row('review',{settlement:{state:'review',reason:'AWAITING_LEDGER'}}),
  row('pending'),row('pending',{match:{startAt:'2027-01-01T00:00:00.000Z'}}),
  row('review'),row('settled'),row('pending',{performanceExcluded:true}),
  row('pending',{sport:'football'}),row('settled',{sport:'MLB'})
 ])});
 assert.equal(result.state,'complete');assert.deepEqual(result.sports.NBA,{total:6,hidden:1,settled:1,awaitingLedger:1,review:2,startedPending:1,upcoming:1,excluded:1,lastRecordedAt:saved});
 assert.equal(result.sports.football.startedPending,1);assert.equal(result.workerHeartbeatVerified,false);
 assert.equal(result.productionApproved,false);assert.equal(result.paymentEnabled,false);
 assert.doesNotMatch(JSON.stringify(result),/secret|private|MLB/);
});
test('partial and unavailable results never show false zero totals',async()=>{
 for(const readHistory of [async()=>({...history([]),next:{}}),async()=>{throw Error('offline');},async()=>({available:false})]){
  const r=await operationsReadiness({...args,readHistory});assert.notEqual(r.state,'complete');assert.equal(r.sports,null);
 }
});
test('read-only endpoint uses existing authenticated branch gate; demo controls are separate',()=>{
 const api=readFileSync('api/analyst-members.mjs','utf8'),account=readFileSync('public/account.html','utf8');
 assert.ok(api.includes("'account-history','operations-readiness','nickname-read'"));
 assert.ok(api.indexOf("const {member,store}=await api.authenticate(cookie)")<api.indexOf("if(action==='operations-readiness')"));
 assert.match(account,/<details class="ed-panel member-spaced launch-demo"><summary>開發測試/);
 assert.match(account,/免費|不必登入或付款/);assert.match(account,/棒球及英雄聯盟.*暫緩正式分析營運/);
});
test('HTTP gate blocks anonymous/cross-site/POST and performs the single history read only for a manager',async()=>{
 const {handlerWith}=await import('../api/analyst-members.mjs'),{COOKIE,encodeSession}=await import('../server/analyst-neon-adapter.mjs');
 const origin='https://preview.example.com',env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 let enabled=false,reads=0,opens=0;
 const fetcher=async(url)=>{
  if(url.endsWith('/get-session'))return Response.json({user:{id:member.user_id}},{headers:{'set-auth-jwt':'abc.def.ghi'}});
  if(url.includes('/ap_analyst_members?'))return Response.json([member]);
  if(url.endsWith('/rpc/ap_account_capability'))return Response.json([{enabled}]);
  throw Error('unexpected provider call');
 };
 const handler=handlerWith({env,fetcher,clock:()=>now,openDirect:async()=>{opens++;return {history:async()=>{reads++;return [];}}}});
 const cookie=COOKIE+'='+encodeSession(['better-auth.session_token=opaque.value; Secure']);
 const req=(headers={},method='GET',extra='')=>handler(new Request(origin+'/api/analyst-members?action=operations-readiness'+extra,{method,headers:{'sec-fetch-site':'same-origin',...headers}}));
 assert.equal((await req()).status,401);
 assert.equal((await req({cookie,'sec-fetch-site':'cross-site'})).status,403);
 assert.equal((await req({cookie},'POST')).status,405);
 assert.equal((await req({cookie})).status,403);
 assert.equal(opens,0);
 enabled=true;
 assert.equal((await req({cookie},'GET','&unknown=1')).status,400);
 const res=await req({cookie});assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
 const data=await res.json();assert.equal(data.state,'complete');assert.equal(data.sports.NBA.total,0);assert.equal(opens,1);assert.equal(reads,1);
});
