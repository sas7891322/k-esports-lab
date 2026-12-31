import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {accountAction,accountPayload} from '../server/analyst-account-core.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {COOKIE,encodeSession} from '../server/analyst-neon-adapter.mjs';
const analyst={user_id:'author-a',role:'analyst',analyst_id:'author-a',active:true},admin={user_id:'reviewer-a',role:'admin',analyst_id:null,active:true};
const open={email:' Someone@example.com ',role:'analyst',analystId:'author-b',reason:' 已核對身份 '};
const change={userId:'author-a',revision:1,role:'analyst',analystId:'author-a',active:false,reason:'暫停權限'};
const store={accountCapability:async()=>true,accountRoster:async()=>[{user_id:'author-a'}],accountHistory:async()=>[],accountMutate:async(action,args)=>({action,args})};
test('account input accepts only exact fields and validates IDs, roles, boolean, revision and reason',()=>{
 assert.deepEqual(accountPayload('account-open',open),{p_email:'someone@example.com',p_role:'analyst',p_analyst_id:'author-b',p_reason:'已核對身份'});
 for(const b of [{...open,manager:true},{...open,role:'owner'},{...open,analystId:'editorial-desk'},{...open,email:'abc'},{...open,reason:' '},{...open,role:'admin'}])assert.throws(()=>accountPayload('account-open',b),/INVALID_ACCOUNT_INPUT/);
 assert.equal(accountPayload('account-change',change).p_active,false);
 for(const b of [{...change,revision:0},{...change,active:'false'},{...change,userId:'a/b'},{...change,actor:'a'}])assert.throws(()=>accountPayload('account-change',b),/INVALID_ACCOUNT_INPUT/);
});
test('authors and unprivileged reviewers have neither roster access nor account writes',async()=>{
 let calls=0;const s={...store,accountCapability:async()=>{calls++;return false},accountMutate:async()=>{throw Error('must not write')}};
 assert.deepEqual(await accountAction({action:'account-status',member:analyst,store:s}),{enabled:false});assert.equal(calls,0);
 assert.deepEqual(await accountAction({action:'account-status',member:admin,store:s}),{enabled:false});
 for(const member of [analyst,admin])for(const action of ['account-list','account-history','account-open','account-change'])await assert.rejects(accountAction({action,member,store:s,body:open}),/ACCOUNT_MANAGER_REQUIRED/);
});
test('manager capability and limited RPC actions; no self administration',async()=>{
 assert.deepEqual(await accountAction({action:'account-status',member:admin,store}),{enabled:true});
 assert.deepEqual(await accountAction({action:'account-list',member:admin,store}),{rows:[{user_id:'author-a'}]});
 assert.deepEqual(await accountAction({action:'account-history',member:admin,store}),{rows:[]});
 const out=await accountAction({action:'account-change',member:admin,store,body:change});assert.equal(out.row.args.p_revision,1);
 await assert.rejects(accountAction({action:'account-change',member:admin,store,body:{...change,userId:admin.user_id}}),/PROTECTED_ACCOUNT/);
 await assert.rejects(accountAction({action:'account-list',member:{...admin,active:false},store}),/NOT_AUTHORIZED/);
});
const env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:'https://preview.example.com'};
const origin=env.AP_MEMBER_ORIGIN,cookie=COOKIE+'='+encodeSession(['better-auth.session_token=opaque.value; Secure']);
const request=(h,action,body,extra={})=>h(new Request(origin+'/api/analyst-members?action='+action,{method:body===undefined?'GET':'POST',headers:{cookie,'sec-fetch-site':'same-origin',...(body===undefined?{}:{'content-type':'application/json',origin}),...extra},...(body===undefined?{}:{body:JSON.stringify(body)})}));
test('gateway independently checks session, capability and same-origin then calls narrow RPC using JWT',async()=>{
 const calls=[];const fetcher=async(url,opts)=>{
  calls.push(url);if(url.endsWith('/get-session'))return Response.json({user:{id:admin.user_id}},{headers:{'set-auth-jwt':'abc.def.ghi'}});
  assert.equal(opts.headers.authorization,'Bearer abc.def.ghi');
  if(url.includes('/ap_analyst_members?'))return Response.json([admin]);
  if(url.endsWith('/rpc/ap_account_capability'))return Response.json([{enabled:true}]);
  if(url.endsWith('/rpc/ap_account_change')){assert.deepEqual(JSON.parse(opts.body),accountPayload('account-change',change));return Response.json([{user_id:change.userId,revision:2}]);}
  throw Error('unexpected');
 };
 const h=handlerWith({env,fetcher});
 assert.equal((await request(h,'account-change',change,{origin:'https://evil.example'})).status,403);assert.equal(calls.length,0);
 const res=await request(h,'account-change',change);assert.equal(res.status,200);assert.deepEqual(await res.json(),{row:{user_id:'author-a',revision:2}});
 assert.ok(calls.some(x=>x.endsWith('/rpc/ap_account_capability')));
});
test('migration uses least privilege, version conflict, manager protection and immutable audit',()=>{
 const sql=fs.readFileSync(new URL('../db/analyst-account-management.sql',import.meta.url),'utf8');
 for(const t of ['ENABLE ROW LEVEL SECURITY','SECURITY DEFINER SET search_path=\'\'','auth.user_id()','p_user_id=actor','account_revision<>p_revision','SUSPEND_BEFORE_ROLE_CHANGE','ACCOUNT_HISTORY_LOCKED','INSERT INTO public.ap_analyst_account_audit','neon_auth."user"'])assert.ok(sql.includes(t),t);
 assert.doesNotMatch(sql,/GRANT\s+(ALL|SELECT|UPDATE|INSERT|DELETE)\s+ON\s+(TABLE\s+)?(?:public\.ap_analyst_account|neon_auth)/i);
 assert.doesNotMatch(sql,/GRANT\s+USAGE\s+ON\s+SCHEMA\s+neon_auth/i);
});
