import test from 'node:test';
import assert from 'node:assert/strict';
import {roomStatus,groupRooms} from '../public/community-room-status.mjs';
import {staffSubject,publicMember,resolveCommunityMember,finalizeStaff,verifiedStaff} from '../server/community-unified-auth.mjs';
const now=Date.parse('2027-01-01T12:00:00Z'),r={id:'one',starts_at:'2027-01-02T00:00:00Z',settlement_state:'unverified'};
test('rooms distinguish real match state from settlement; no fictitious final',()=>{
 const group=groupRooms([r,{...r,id:'two',starts_at:'2027-01-01T11:00:00Z',score_snapshot:{status:'live',observedAt:'2027-01-01T11:59:00Z'}},{...r,id:'three',starts_at:'2026-12-31T11:00:00Z',score_snapshot:{status:'final'}},{...r,id:'four',settlement_state:'verified'},{...r,id:'five',starts_at:'2027-01-01T11:00:00Z'}],now);
 assert.deepEqual(group.active.map(x=>x.id),['two','one']);assert.equal(group.pending.length,2);assert.equal(group.settled.length,1);
 assert.equal(roomStatus({...r,starts_at:'2026-12-31T00:00:00Z'},now).label,'賽況待確認');
});
test('ordinary cookie cannot confer staff identity; anonymous no DB call',async()=>{
 const env={VERCEL_ENV:'production'},req=new Request('https://k-esports-lab.vercel.app/api/community?action=session');
 assert.equal(await resolveCommunityMember(req,()=>{throw Error('anonymous db')},env),null);
 const withCookie=new Request(req.url,{headers:{cookie:'__Host-ap-community='+'a'.repeat(64)}});
 const member=await resolveCommunityMember(withCookie,async()=>[{id:'member',username:'reader',role:'member'}],env);assert.equal(publicMember(member).accountRole,'member');assert.equal(member.staffSubject,undefined);
 assert.equal(await resolveCommunityMember(new Request(req.url,{headers:{cookie:'__Host-ap-members=invalid; __Host-ap-community='+'a'.repeat(64)}}),()=>{throw Error('invalid credential must not use another account')},env),null);
});
test('staff mapping hash is stable and a changed mapping blocks writes',async()=>{
 assert.equal(staffSubject('verified-id').length,64);assert.equal(staffSubject('verified-id'),staffSubject('verified-id'));assert.notEqual(staffSubject('different-id'),staffSubject('verified-id'));
 assert.equal(await finalizeStaff(async()=>[{ok:false}],{id:'old',staffSubject:staffSubject('verified-id')}),false);
 assert.equal(await finalizeStaff(()=>{throw Error('no staff privileges')},{id:'member'}),true);
});

test('verified staff role derives only from Neon membership and manager RPC',async()=>{
 const env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_REPO_OWNER:'sas7891322',VERCEL_GIT_REPO_SLUG:'k-esports-lab',AP_KEL_MIGRATION_ENABLED:'true',AP_KEL_PRODUCTION_APPROVED:'true',AP_MEMBER_ENABLED:'true',AP_COMMUNITY_PRODUCTION_ENABLED:'true',DATABASE_URL:'postgresql://fixture:fixture@ep-fixture.us-east-1.aws.neon.tech/neondb?sslmode=require',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:'https://k-esports-lab.vercel.app'};
 const cookie=Buffer.from('__Secure-better-auth.session_token=opaque.value').toString('base64url'),req=new Request(env.AP_MEMBER_ORIGIN+'/api/community?action=session',{headers:{cookie:'__Host-ap-members='+cookie}});
 const auth=active=>async url=>{
  if(url.endsWith('/get-session'))return Response.json({user:{id:'fixture-admin',role:'admin'}},{headers:{'set-auth-jwt':'abc.def.ghi'}});
  if(url.includes('/ap_analyst_members?'))return Response.json([{user_id:'fixture-admin',role:'admin',analyst_id:null,active}]);
  if(url.endsWith('/rpc/ap_account_capability'))return Response.json([{enabled:true}]);
  throw Error('unexpected auth request');
 };
 const staff=await verifiedStaff(req,env,auth(true));assert.equal(staff.accountRole,'admin');assert.equal(staff.role,'moderator');assert.equal(staff.subject,staffSubject('fixture-admin'));
 assert.equal(await verifiedStaff(req,env,auth(false)),null);
});
