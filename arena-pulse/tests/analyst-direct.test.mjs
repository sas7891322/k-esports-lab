import test from 'node:test';import assert from 'node:assert/strict';
import {directEligibility,directPublish,directFeed,directStatus,directHide} from '../server/analyst-direct-core.mjs';
import {directConfig,directGateway} from '../server/analyst-direct-gateway.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {projectDirectory} from '../public/analyst-directory-core.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
const now='2026-12-29T10:00:00.000Z',start='2026-12-30T12:00:00.000Z',id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',pid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const member={user_id:'a',role:'analyst',active:true,analyst_id:'test-author'},manager={user_id:'m',role:'admin',active:true,analyst_id:null};
const match={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'湖人',away:'勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:now,date:'2026-12-30',time:'20:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const request=makeRequest('article',{sport:'NBA',analystId:member.analyst_id,matchStartAt:start,preparationOnly:false,draft:{schemaVersion:1,id:'direct-fixture',matchId:match.id,source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'}]}},now);
const data={nba:{articles:[],events:[match],audit:[],reviewLog:[]},football:{events:[],articles:[],ledger:[]}};
const registry={schemaVersion:1,people:[{id:'test-author',name:'測試分析師',initials:'TA',bio:'測試公開署名',sports:['NBA'],registeredAt:'2026-01-01T00:00:00.000Z'}],assignments:[]};
const row={id,owner_id:member.user_id,request,state:'draft',version:1,reviewed_by:null};
const receipt={id:pid,request_id:id,request_version:1,published_at:now};
const args={member,now,data,registry,body:{id,version:1}};
function fixture(r=row){
 const store={one:async()=>r,accountCapability:async()=>true};let rows=[],writes=0,pubs=[];
 const gateway={status:async()=>rows,publish:async(actor,requestId,version,req,m)=>{assert.equal(actor,r.owner_id);assert.equal(req.payload.analystId,member.analyst_id);assert.equal(requestId,id);assert.equal(version,1);writes++;rows=[{...receipt,analyst_id:member.analyst_id,sport:'NBA',title:request.payload.draft.title,hidden_at:null}];pubs=[{id:pid,analyst_id:member.analyst_id,sport:'NBA',draft:req.payload.draft,match_snapshot:m,published_at:now,request_sha:'a'.repeat(64)}];return [receipt];},feed:async()=>pubs,hide:async(actor,i,reason)=>{assert.equal(actor,'m');assert.equal(i,pid);assert.equal(reason,'下架原因');rows[0].hidden_at=now;pubs=[];return [{id:pid,hidden_at:now}];}};
 return {store,gateway,get writes(){return writes}};
}
test('approved author independently publishes draft without reviewer, public immediately and bound by database receipt',async()=>{
 const f=fixture(),p=await directPublish({...args,...f});assert.equal(p.published,true);assert.equal(p.publication.id,pid);assert.equal(f.writes,1);
 const response=await directFeed({gateway:f.gateway,now,data,registry});assert.equal(response.rows.length,1);
 const a=response.rows[0];assert.equal(a.title,'測試文章');assert.equal(a.publicationKind,'direct');assert.equal(a.analystId,'test-author');assert.equal(a.directions[0].state,'pending');assert.equal(a.owner_id,undefined);assert.equal(a.request_id,undefined);
 assert.equal(projectDirectory(registry,{rows:[],errors:[],directRows:response.rows},now).rows[0].analystId,'test-author');
 assert.deepEqual(await directPublish({...args,...f,now:start}),p);assert.equal(f.writes,1);
});
test('rejects cross-author, stale, preparation, returned and expired draft; refuses injected time',async()=>{
 for(const [r,override,error] of [[{...row,owner_id:'another'},{},/DIRECT_FORBIDDEN/],[{...row,version:2},{},/STALE_VERSION/],[{...row,state:'returned'},{},/DIRECT_NOT_READY/],[{...row,request:{...request,payload:{...request.payload,preparationOnly:true}}},{},/DIRECT_NOT_READY/],[row,{now:start},/DIRECT_NOT_READY/],[row,{body:{id,version:1,publishedAt:now}},/INVALID_ACTION/]]){const f=fixture(r);await assert.rejects(directPublish({...args,...f,...override}),error);assert.equal(f.writes,0);}
 assert.equal(directEligibility(request,now,{...data,nba:{...data.nba,events:[{...match,startAt:'2026-12-30T13:00:00.000Z'}]}},registry),null);
});
test('manager moderation is separate and hides the public content without deleting history',async()=>{
 const f=fixture();await directPublish({...args,...f});
 await assert.rejects(directHide({...f,member,body:{id:pid,reason:'下架原因'}}),/DIRECT_FORBIDDEN/);
 await directHide({...f,member:manager,body:{id:pid,reason:'下架原因'}});
 assert.equal((await directFeed({...f,now,data,registry})).rows.length,0);
 assert.equal((await directStatus({...f,member:manager})).publications[0].hiddenAt,now);
 assert.equal((await directPublish({...args,...f})).hidden,true);
});
test('invalid public timestamp or conflicting feed fails closed; no synthetic performance',async()=>{
 const f=fixture();await directPublish({...args,...f});const good=(await f.gateway.feed())[0];
 await assert.rejects(directFeed({gateway:{feed:async()=>[{...good,published_at:start}]},now:start,data,registry}),/DIRECT_UNCONFIRMED/);
 await assert.rejects(directFeed({gateway:{feed:async()=>[good,good]},now,data,registry}),/DIRECT_UNCONFIRMED/);
});
test('gateway role and branch fixed, four parameterized queries, missing credential disabled',async()=>{
 const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_DIRECT_DATABASE_URL:'postgresql://ap_direct_gateway:synthetic@ep-fixture.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'};
 assert.ok(directConfig(env));assert.equal(directConfig({...env,VERCEL_ENV:'production'}),null);assert.equal(directConfig({...env,AP_DIRECT_DATABASE_URL:env.AP_DIRECT_DATABASE_URL.replace('ap_direct_gateway','neondb_owner')}),null);
 const calls=[];const g=await directGateway(env,async()=>({query:async(s,p)=>{calls.push([s,p]);return [];}}));await g.publish('a',id,1,request,{});await g.feed();await g.status('a');await g.hide('m',pid,'理由');assert.equal(calls.length,4);assert.ok(calls[0][0].includes('$1'));assert.equal(calls[0][1][0],'a');
 const origin='https://preview.example.com',config={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 const h=handlerWith({env:config,fetcher:()=>{throw Error('no API call')},openDirect:async()=>({feed:async()=>[]})});
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=direct-public-feed'))).status,200);
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=direct-publish',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{}'}))).status,401);
 assert.equal((await handlerWith({env:{...config,VERCEL_ENV:'production'}})(new Request(origin+'/api/analyst-members?action=direct-public-feed'))).status,503);
});
test('direct database integration is closed outside the one named preview and rejects incomplete or broader credentials',()=>{
 const base={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_DIRECT_DATABASE_URL:'postgresql://ap_direct_gateway:synthetic@ep-fixture.c-6.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'};
 assert.ok(directConfig(base));
 for(const patch of [{VERCEL_ENV:'production'},{VERCEL_ENV:'development'},{VERCEL_GIT_COMMIT_REF:'main'},{VERCEL_GIT_COMMIT_REF:'nba-live-30s-staging'},{VERCEL_GIT_COMMIT_REF:undefined},{AP_DIRECT_DATABASE_URL:undefined},{AP_DIRECT_DATABASE_URL:base.AP_DIRECT_DATABASE_URL.replace('sslmode=require','sslmode=disable')},{AP_DIRECT_DATABASE_URL:base.AP_DIRECT_DATABASE_URL.replace('/neondb?','/other?')},{AP_DIRECT_DATABASE_URL:base.AP_DIRECT_DATABASE_URL.replace('ap_direct_gateway','neondb_owner')},{AP_DIRECT_DATABASE_URL:'postgresql://ap_direct_gateway:synthetic@example.invalid/neondb?sslmode=require'}])assert.equal(directConfig({...base,...patch}),null);
});
test('guest can inspect the public feed from an address-bar navigation, but private and cross-site routes remain locked',async()=>{
 const origin='https://preview.example.com',config={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 const nav={'sec-fetch-site':'none','sec-fetch-mode':'navigate','sec-fetch-dest':'document'},h=handlerWith({env:config,openDirect:async()=>({feed:async()=>[]})});
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=direct-public-feed',{headers:nav}))).status,200);
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=direct-public-feed',{headers:{'sec-fetch-site':'none'}}))).status,200);
 // Hosting access cookies do not make the public API depend on an analyst login or an Auth API call.
 const guest=handlerWith({env:config,fetcher:()=>{throw Error('public reader must never query auth');},openDirect:async()=>({feed:async()=>[]})});
 assert.deepEqual(await (await guest(new Request(origin+'/api/analyst-members?action=direct-public-feed',{headers:{'sec-fetch-site':'same-origin',cookie:'__Host-ap-members=invalid; preview-access=synthetic'}}))).json(),{available:true,limited:false,rows:[]});
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=list',{headers:nav}))).status,403);
 assert.equal((await h(new Request(origin+'/api/analyst-members?action=direct-public-feed',{headers:{...nav,'sec-fetch-site':'cross-site'}}))).status,403);
 assert.equal((await h(new Request('https://other.example.com/api/analyst-members?action=direct-public-feed',{headers:nav}))).status,403);
 const no=handlerWith({env:config,openDirect:async()=>null});const r=await no(new Request(origin+'/api/analyst-members?action=direct-public-feed',{headers:nav}));assert.deepEqual(await r.json(),{available:false,rows:[],reason:'DIRECT_CONFIGURATION_PENDING'});
 const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_DIRECT_DATABASE_URL:'postgresql://ap_direct_gateway:synthetic@ep-fixture.c-6.ap-southeast-1.aws.neon.tech/neondb?sslmode=require'};
 const g=await directGateway(env,async()=>({query:async()=>{throw Object.assign(new Error('secret upstream information'),{code:'28P01'});}}));await assert.rejects(g.feed(),e=>e.message==='DIRECT_CONNECTION_AUTH'&&e.status===503);
});

test('history GET uses same-origin Preview only; settlement sync is never available to guests or cross-origin',async()=>{
 const origin='https://preview.example.com',config={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 let reads=0,writes=0;const gateway={history:async()=>{reads++;return []},recordSettlements:async()=>{writes++;return []}};
 const h=handlerWith({env:config,openDirect:async()=>gateway,fetcher:()=>{throw Error('guest must not query auth');}});
 const u=origin+'/api/analyst-members?action=',nav={'sec-fetch-site':'none'};
 let r=await h(new Request(u+'direct-history',{headers:nav}));assert.equal(r.status,200);assert.equal((await r.json()).available,true);assert.equal(reads,1);
 assert.equal((await h(new Request(u+'direct-history&beforeAt=bad',{headers:nav}))).status,400);
 assert.equal((await h(new Request(u+'direct-history',{headers:{'sec-fetch-site':'cross-site'}}))).status,403);
 assert.equal((await h(new Request(u+'direct-settlement-sync'))).status,405);
 assert.equal((await h(new Request(u+'direct-settlement-sync',{method:'POST',headers:{origin:'https://other.example.com','content-type':'application/json'},body:'{"cursor":null}'}))).status,403);
 assert.equal((await h(new Request(u+'direct-settlement-sync',{method:'POST',headers:{origin,'content-type':'application/json'},body:'{"cursor":null}'}))).status,401);
 assert.equal((await handlerWith({env:{...config,VERCEL_ENV:'production'},openDirect:async()=>gateway})(new Request(u+'direct-history'))).status,503);
 assert.equal(reads,1);assert.equal(writes,0);
});
