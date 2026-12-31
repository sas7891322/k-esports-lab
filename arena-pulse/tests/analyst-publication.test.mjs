import test from 'node:test';
import assert from 'node:assert/strict';
import {mutate,validatePlan} from '../server/analyst-member-core.mjs';
import {publicationCatalog} from '../server/analyst-publication-core.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
const NOW='2026-12-29T07:06:00.000Z',START='2027-01-03T14:00:00.000Z',PLAN='2027-01-03T12:00:00.000Z',ID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const manager={role:'admin',active:true,analyst_id:null,user_id:'fixture-manager'},reviewer={...manager,user_id:'fixture-reviewer'};
const request=makeRequest('article',{sport:'NBA',analystId:'editorial-desk',matchStartAt:START,preparationOnly:false,draft:{schemaVersion:1,id:'fixture-publication',matchId:'bdl-nba:123',source:'analysis-center',category:'general',audience:'public',title:'測試',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'}]}},NOW);
function fixture(enabled=true){let row;return {accountCapability:async()=>enabled,one:async()=>structuredClone(row),insert:async b=>{row={id:ID,...b};return structuredClone(row)},patch:async(id,ver,b)=>{assert.equal(ver,row.version);row={...row,...b};return structuredClone(row)}};}
const run=(store,member,action,body,now=NOW,check=()=>({state:'ready'}))=>mutate({store,member,action,body,now,check});
const save={id:null,version:null,request,plannedPublishAt:PLAN};
test('only actual manager capability can create desk article; cannot impersonate a different author',async()=>{
 await assert.rejects(run(fixture(false),manager,'save',save),/ANALYST_ONLY/);
 await assert.rejects(run(fixture(),manager,'save',{...save,request:{...request,payload:{...request.payload,analystId:'other-author'}}}),/AUTHOR_MISMATCH/);
 const row=await run(fixture(),manager,'save',save);assert.equal(row.planned_publish_at,PLAN);assert.equal(row.owner_id,manager.user_id);assert.equal(row.state,'draft');
});
test('plan is optional, exact ISO, future and strictly before kickoff',()=>{
 assert.equal(validatePlan(null,request,NOW),null);assert.equal(validatePlan(PLAN,request,NOW),PLAN);
 for(const bad of [NOW,START,'2027-01-03T12:00:00+00:00','bad',12])assert.throws(()=>validatePlan(bad,request,NOW),/INVALID_PUBLICATION_PLAN/);
});
test('desk submission requires independent review, locks plan and cannot be published by API',async()=>{
 const store=fixture();await run(store,manager,'save',save);
 await assert.rejects(run(store,manager,'submit',{id:ID,version:2}),/STALE_VERSION/);
 await assert.rejects(run(store,manager,'submit',{id:ID,version:1},PLAN),/INVALID_PUBLICATION_PLAN/);
 await store.patch(ID,1,{planned_publish_at:'2027-01-03T12:00:00+00:00'});
 const submitted=await run(store,manager,'submit',{id:ID,version:1});assert.equal(submitted.state,'submitted');
 await assert.rejects(run(store,manager,'review',{id:ID,version:2,decision:'accepted',note:'不得自審'}),/REVIEW_FORBIDDEN/);
 const accepted=await run(store,reviewer,'review',{id:ID,version:2,decision:'accepted',note:'獨立覆核'});assert.equal(accepted.state,'accepted');assert.equal(accepted.publishedAt,undefined);
});
test('preparation-only desk article saves but cannot submit',async()=>{
 const store=fixture();await run(store,manager,'save',{...save,request:{...request,payload:{...request.payload,preparationOnly:true}}});
 await assert.rejects(run(store,manager,'submit',{id:ID,version:1}),/NEEDS_VERIFIED_SCHEDULE/);
});
test('catalog is capability-gated, real future reviewed schedules only, no fabricated stats',async()=>{
 await assert.rejects(publicationCatalog({member:manager,store:fixture(false),now:NOW}),/ANALYST_ONLY/);
 const result=await publicationCatalog({member:manager,store:fixture(),now:NOW});assert.equal(result.authorId,'editorial-desk');
 assert.ok(result.matches.filter(m=>['NBA','football'].includes(m.sport)).every(m=>m.startAt>NOW&&!m.preparationOnly));assert.ok(result.sports.includes('NBA'));
 assert.ok(result.matches.filter(m=>['MLB','CPBL','LoL'].includes(m.sport)).every(m=>m.preparationOnly));assert.equal(result.readiness.CPBL.kickoffKnown,0);
 assert.equal(result.stats.rate,null);assert.equal(result.stats.articles,0);
 const unavailable=await publicationCatalog({member:manager,store:fixture(),now:NOW,includeFeed:true,feedReader:async()=>{throw Error('offline')}});
 assert.equal(unavailable.feedState,'unavailable');assert.deepEqual(unavailable.matches,result.matches);
});
test('new read routes cannot call provider without session, are disabled in production',async()=>{
 const origin='https://preview.example.com',env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 const h=handlerWith({env,fetcher:()=>{throw Error('must not call')}});
 for(const action of ['publication-catalog','publication-feed']){assert.equal((await h(new Request(origin+'/api/analyst-members?action='+action))).status,401);assert.equal((await handlerWith({env:{...env,VERCEL_ENV:'production'}})(new Request(origin+'/api/analyst-members?action='+action))).status,503);}
});
