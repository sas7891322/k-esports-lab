import test from 'node:test';import assert from 'node:assert/strict';
import {mutate,normalizeOwnRequest,assertMember,validateAction} from '../server/analyst-member-core.mjs';
import {config,encodeSession,decodeSession,sessionCookie,COOKIE,adapter} from '../server/analyst-neon-adapter.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
const NOW='2026-01-01T01:00:00.000Z',START='2026-01-02T02:00:00.000Z',ID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const author={user_id:'fixture-a',role:'analyst',analyst_id:'fixture-author',active:true};
const other={user_id:'fixture-b',role:'analyst',analyst_id:'other-author',active:true};
const admin={user_id:'fixture-reviewer',role:'admin',analyst_id:null,active:true};
const req=makeRequest('article',{sport:'NBA',analystId:author.analyst_id,matchStartAt:START,preparationOnly:false,draft:{schemaVersion:1,id:'test-nba',matchId:'bdl-nba:123',source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'}]}},NOW);
const ready=()=>({state:'ready'}),prep=()=>({state:'preparation'});
const fixture=()=>{let row=null;return {one:async id=>id===row?.id?structuredClone(row):null,insert:async body=>{row={...body,id:ID,review_note:null,reviewed_by:null};return structuredClone(row)},patch:async(id,ver,body)=>{assert.equal(id,row.id);assert.equal(ver,row.version);row={...row,...body};return structuredClone(row)}}};
const doAction=(store,member,action,body,check=ready)=>mutate({action,body,member,store,now:NOW,check});
const save=(store,member=author)=>doAction(store,member,'save',{id:null,version:null,request:req});
const change={id:ID,version:1};
const env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:'https://preview.example.com'};
const origin=env.AP_MEMBER_ORIGIN,call=(handler,action,body,headers={})=>handler(new Request(origin+'/api/analyst-members?action='+action,{method:body===undefined?'GET':'POST',headers:{'sec-fetch-site':'same-origin',...(body===undefined?{}:{'content-type':'application/json',origin}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}));
test('gateway is disabled on default, production and other branches or non-Neon endpoints',()=>{
 assert.equal(config({}),null);assert.ok(config(env));for(const overrides of [{VERCEL_ENV:'production'},{VERCEL_GIT_COMMIT_REF:'main'},{AP_MEMBER_AUTH_URL:'https://untrusted.example.com/auth'},{AP_MEMBER_ORIGIN:'http://preview.example.com'}])assert.equal(config({...env,...overrides}),null);
});
test('cookie wrapper accepts only valid provider session cookie with secure attributes',()=>{
 const opaque=encodeSession(['__Secure-better-auth.session_token=abc.def; Secure; HttpOnly']);
 assert.equal(decodeSession(COOKIE+'='+opaque),'__Secure-better-auth.session_token=abc.def');
 assert.match(sessionCookie(opaque),/HttpOnly; Secure; SameSite=Strict/);assert.match(sessionCookie(),/Max-Age=0/);
 assert.equal(decodeSession(COOKIE+'='+opaque+'; '+COOKIE+'='+opaque),null);
 assert.throws(()=>encodeSession(['foo=bar; Secure']),/SESSION_UNAVAILABLE/);
 const bad=Buffer.from('better-auth.session_token=abc; injected=x').toString('base64url');assert.equal(decodeSession(COOKIE+'='+bad),null);
});
test('active server membership and exact owner required; no user supplied role or publish data',()=>{
 assert.throws(()=>assertMember({...author,active:false}),/NOT_AUTHORIZED/);
 assert.throws(()=>normalizeOwnRequest(other,req,NOW,ready),/AUTHOR_MISMATCH/);
 assert.throws(()=>normalizeOwnRequest(admin,req,NOW,ready),/ANALYST_ONLY/);
 assert.throws(()=>normalizeOwnRequest(author,{...req,role:'admin'},NOW,ready),/INVALID_PUBLIC_REQUEST/);
 assert.throws(()=>normalizeOwnRequest(author,{...req,payload:{...req.payload,draft:{...req.payload.draft,body:'目前本金 123'}}},NOW,ready),/INVALID_PUBLIC_REQUEST/);
 assert.throws(()=>validateAction('save',{id:null,version:null,request:req,role:'admin'}),/INVALID_ACTION/);
});
test('save, submit, return, revise, resubmit and separate admin acceptance; nothing becomes published',async()=>{
 const store=fixture();let row=await save(store);assert.equal(row.state,'draft');
 await assert.rejects(doAction(store,other,'save',{...change,request:req}),/AUTHOR_MISMATCH/);
 await assert.rejects(doAction(store,author,'review',{...change,decision:'accepted',note:'不允許'}),/REVIEW_FORBIDDEN/);
 row=await doAction(store,author,'submit',change);assert.equal(row.state,'submitted');
 await assert.rejects(doAction(store,author,'save',{id:ID,version:2,request:req}),/DRAFT_LOCKED/);
 row=await doAction(store,admin,'review',{id:ID,version:2,decision:'returned',note:'修訂公開摘要'});assert.equal(row.state,'returned');
 row=await doAction(store,author,'save',{id:ID,version:3,request:req});assert.equal(row.state,'draft');assert.equal(row.review_note,null);
 row=await doAction(store,author,'submit',{id:ID,version:4});assert.equal(row.state,'submitted');
 row=await doAction(store,admin,'review',{id:ID,version:5,decision:'accepted',note:'公開交接覆核通過'});assert.equal(row.state,'accepted');assert.equal(row.version,6);assert.equal(row.reviewed_by,admin.user_id);assert.equal(row.publishedAt,undefined);
 await assert.rejects(doAction(store,author,'save',{id:ID,version:6,request:req}),/DRAFT_LOCKED/);
});
test('cross-device stale versions, expired source and preparation-only block submission',async()=>{
 const store=fixture();await save(store);
 await assert.rejects(doAction(store,author,'submit',{id:ID,version:2}),/STALE_VERSION/);
 await assert.rejects(doAction(store,author,'submit',change,prep),/NEEDS_VERIFIED_SCHEDULE/);
 await assert.rejects(doAction(store,author,'submit',change,()=>({state:'expired'})),/REQUEST_NOT_ELIGIBLE/);
 const p={...req,payload:{...req.payload,preparationOnly:true}};await doAction(store,author,'save',{...change,request:p},ready);
 await assert.rejects(doAction(store,author,'submit',{id:ID,version:2},ready),/NEEDS_VERIFIED_SCHEDULE/);
});
test('admin cannot accept source-stale request; return still available',async()=>{
 const store=fixture();await save(store);await doAction(store,author,'submit',change);
 await assert.rejects(doAction(store,admin,'review',{id:ID,version:2,decision:'accepted',note:'覆核'},()=>({state:'expired'})),/REQUEST_NOT_ELIGIBLE/);
 assert.equal((await doAction(store,admin,'review',{id:ID,version:2,decision:'returned',note:'已開賽'})).state,'returned');
});
test('disabled status is safe and no requests hit any provider',async()=>{
 let calls=0;const handler=handlerWith({env:{},fetcher:()=>{calls++;}});
 assert.deepEqual(await (await call(handler,'status')).json(),{enabled:false});const result=await call(handler,'login',{email:'test@example.invalid',password:'test'});assert.equal(result.status,503);assert.equal(calls,0);
});
test('same-origin, unauthenticated, method and provider validation before any write',async()=>{
 const handler=handlerWith({env,fetcher:()=>{throw Error('must not call');}});
 assert.equal((await call(handler,'login',{email:'test@example.invalid',password:'x'},{origin:'https://attacker.example'})).status,403);
 assert.equal((await call(handler,'list')).status,401);
 assert.equal((await call(handler,'submit')).status,405);
 assert.equal((await call(handler,'login',{email:'test@example.invalid',password:'x',role:'admin'})).status,401);
});
test('provider responses are authenticated and role fetched server-side; session/JWT not returned',async()=>{
 const fetcher=async(url,opts)=>{
  if(url.endsWith('/sign-in/email')){assert.equal(opts.headers.origin,origin);return new Response('{}',{headers:{'set-cookie':'__Secure-better-auth.session_token=opaque.value; Secure; HttpOnly'}});}
  if(url.endsWith('/get-session')){assert.equal(opts.headers.cookie,'__Secure-better-auth.session_token=opaque.value');return Response.json({user:{id:author.user_id}},{headers:{'set-auth-jwt':'abc.def.ghi'}});}
  assert.match(url,/ap_analyst_members/);assert.equal(opts.headers.authorization,'Bearer abc.def.ghi');return Response.json([author]);
 };
 const handler=handlerWith({env,fetcher});const result=await call(handler,'login',{email:'test@example.invalid',password:'fixture'});
 assert.equal(result.status,200);assert.deepEqual(await result.json(),{role:'analyst',analystId:author.analyst_id});assert.match(result.headers.get('set-cookie'),/HttpOnly/);assert.doesNotMatch(result.headers.get('set-cookie'),/abc\.def\.ghi/);
});
test('provider identity mismatch refuses authorization even if fake session claims role',async()=>{
 const api=adapter(config(env),async(url)=>url.endsWith('/get-session')?Response.json({user:{id:author.user_id,role:'admin'}},{headers:{'set-auth-jwt':'abc.def.ghi'}}):Response.json([admin]));
 await assert.rejects(api.authenticate('better-auth.session_token=x'),/NOT_AUTHORIZED/);
});


test('owner password setup is disabled everywhere other than the explicitly configured Preview',async()=>{
 let calls=0;const fetcher=()=>{calls++;throw Error('unreachable')};
 const h=handlerWith({env,fetcher});
 assert.equal((await call(h,'password-code',{email:'owner@example.invalid'})).status,503);
 assert.equal(calls,0);
 const h2=handlerWith({env:{...env,VERCEL_ENV:'production',AP_MEMBER_RECOVERY_EMAIL:'owner@example.invalid'},fetcher});
 assert.equal((await call(h2,'password-code',{email:'owner@example.invalid'})).status,503);assert.equal(calls,0);
});
test('owner recovery has explicit address allowlist, preserves enumeration-safe response and same-origin gate',async()=>{
 let calls=[];const fetcher=async(url,opts)=>{calls.push({url,method:opts.method,body:JSON.parse(opts.body)});return Response.json({success:true})};
 const h=handlerWith({env:{...env,AP_MEMBER_RECOVERY_EMAIL:'owner@example.invalid'},fetcher});
 assert.deepEqual(await (await call(h,'status')).json(),{enabled:true,recovery:true});
 assert.equal((await call(h,'password-code',{email:'other@example.invalid'})).status,200);assert.equal(calls.length,0);
 assert.equal((await call(h,'password-code',{email:'owner@example.invalid'},{origin:'https://evil.example'})).status,403);assert.equal(calls.length,0);
 assert.equal((await call(h,'password-code',{email:'OWNER@EXAMPLE.INVALID'})).status,200);assert.equal(calls.length,1);assert.match(calls[0].url,/email-otp\/request-password-reset$/);
 assert.deepEqual(calls[0].body,{email:'owner@example.invalid'});
});
test('password setup forwards only exact fields and valid inputs to the Neon password-reset OTP endpoint',async()=>{
 let calls=[];const fetcher=async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return Response.json({success:true})};
 const h=handlerWith({env:{...env,AP_MEMBER_RECOVERY_EMAIL:'owner@example.invalid'},fetcher});
 const b={email:'owner@example.invalid',otp:'123456',password:'not-a-real-password'};
 for(const bad of [{...b,email:'else@example.invalid'},{...b,otp:'abcd'},{...b,password:'short'},{...b,role:'admin'}])assert.equal((await call(h,'password-setup',bad)).status,400);assert.equal(calls.length,0);
 const res=await call(h,'password-setup',b);assert.equal(res.status,200);assert.deepEqual(await res.json(),{ok:true});assert.match(res.headers.get('set-cookie'),/Max-Age=0/);assert.equal(calls.length,1);assert.match(calls[0].url,/email-otp\/reset-password$/);assert.deepEqual(calls[0].body,b);
});
