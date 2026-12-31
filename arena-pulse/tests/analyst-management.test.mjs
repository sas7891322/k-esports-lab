import test from 'node:test';import assert from 'node:assert/strict';
import {makeRequest,validateRequest,inspectRequest,requestKey,queueFrom,addToQueue,removeFromQueue,markHandoff,managementStats,maxQueueBytes} from '../public/analyst-management-core.mjs';
import {registerPerson,assignPerson,updatePerson,editorialId} from '../public/analyst-directory-core.mjs';
import {projectCenter} from '../public/analyst-center-core.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
const init='2026-01-01T00:00:00.000Z',at='2026-01-01T01:00:00.000Z',later='2026-01-01T02:00:00.000Z',proof='2026-01-01T03:00:00.000Z',start='2026-01-02T02:00:00.000Z',after='2026-01-02T03:00:00.000Z';
const person={id:'fixture-author',name:'測試作者',initials:'測',bio:'僅供測試',sports:['NBA']},other={...person,id:'other-author',name:'另一測試作者'};
const registry=registerPerson(registerPerson(analystDirectory,person,init),other,init);
const game={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'洛杉磯湖人',away:'金州勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:init,date:'2026-01-02',time:'10:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const draft={schemaVersion:1,id:'test-nba',matchId:game.id,source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'}]};
const approved=approveDraft(draft,[game],{reviewDigest:'a'.repeat(64),now:at});
const published=confirmPublication([approved],approved.id,{observedAt:proof,deploymentRef:'a'.repeat(40)},[game],proof)[0];
const data=(articles=[],events=[game])=>({nba:{articles,events,audit:[],reviewLog:[]},football:{articles:[],events:[],ledger:[]}});
const context=(r=registry,a=[],e=[game],t=later)=>{const d=data(a,e);return {registry:r,data:d,projection:projectCenter(d,t)};};
const request=(over={})=>makeRequest('article',{sport:'NBA',analystId:person.id,matchStartAt:start,preparationOnly:false,draft,...over},later);
const reg=makeRequest('register',{...person,id:'new-author',name:'新測試作者'},later);
test('profile requests use strict public-only schema and cannot grant authority',()=>{
 assert.equal(inspectRequest(reg,context(),later).state,'ready');
 for(const p of [{...person,role:'admin'},{...person,email:'example.invalid'},{...person,bio:'私人投注測試'},{...person,id:'editorial-desk'}])assert.throws(()=>makeRequest('register',p,later));
 assert.throws(()=>validateRequest({...reg,approvedAt:later},later));
 assert.equal(inspectRequest(makeRequest('register',person,later),context(),later).state,'verified');
});
test('profile updates preserve stable identity and enforce stale base',()=>{
 const original=registry.people[0],r=makeRequest('update',{...person,bio:'更新公開簡介',expected:original},later);
 assert.equal(inspectRequest(r,context(),later).state,'ready');
 const updated=updatePerson(registry,r.payload,later);assert.equal(updated.people[0].registeredAt,init);assert.equal(updated.people[0].bio,'更新公開簡介');
 assert.equal(inspectRequest(r,context(updated),later).state,'verified');
 const stale=makeRequest('update',{...person,bio:'另一次更新',expected:original},later);assert.equal(inspectRequest(stale,context(updated),later).state,'conflict');
});
test('author after assignment cannot change name or remove sport covering published work',()=>{
 const c=context(registry,[approved]),assigned=assignPerson(registry,c.projection,{sport:'NBA',articleId:draft.id,analystId:person.id},later);
 const p=assigned.people[0];assert.throws(()=>updatePerson(assigned,{...person,name:'改名',expected:p},later),/AUTHOR_NAME_LOCKED/);
 assert.throws(()=>updatePerson(assigned,{...person,sports:['football'],expected:p},later));
 assert.equal(updatePerson(assigned,{...person,bio:'新簡介',expected:p},later).assignments.length,1);
});
test('ready article preserves exact original schema and separate attribution request',()=>{
 const r=request(),v=inspectRequest(r,context(),later);assert.equal(v.state,'ready');assert.deepEqual(v.draft,draft);assert.deepEqual(v.assignment,{sport:'NBA',articleId:draft.id,analystId:person.id});
 assert.equal(inspectRequest(request({analystId:editorialId}),context(),later).assignment,null);
 assert.equal(inspectRequest(request({analystId:'unknown-author'}),context(),later).state,'conflict');
 assert.throws(()=>request({draft:{...draft,body:'目前本金 123'}}),/PRIVATE_CONTENT/);
 assert.throws(()=>request({draft:{...draft,publicationProof:{}}}));
});
test('unreviewed schedule retained as preparation only; reviewed later uses same real start',()=>{
 const r=request({preparationOnly:true});assert.equal(inspectRequest(r,context(registry,[],[]),later).state,'preparation');
 assert.equal(inspectRequest(r,context(),later).state,'ready');
 const moved={...game,startAt:'2026-01-02T04:00:00.000Z',time:'12:00'};
 assert.equal(inspectRequest(r,context(registry,[],[moved]),later).state,'conflict');
 assert.equal(inspectRequest(r,context(registry,[],[game],after),after).state,'expired');
});
test('article status is derived from actual public archive; no retroactive author changes',()=>{
 const r=request(),c=context(registry,[approved]),v=inspectRequest(r,c,later);assert.equal(v.state,'approved');assert.ok(v.assignment);
 const assigned=assignPerson(registry,c.projection,v.assignment,later);
 assert.equal(inspectRequest(r,context(assigned,[published],[game],proof),proof).state,'published');
 assert.equal(inspectRequest(r,context(registry,[published],[game],proof),proof).state,'conflict');
 assert.equal(inspectRequest(r,context(registry,[approved],[game],after),after).state,'expired');
 const changed=request({draft:{...draft,title:'不同內容'}});assert.equal(inspectRequest(changed,c,later).state,'conflict');
});
test('assignment readiness requires an approved, unpublished future article and known author',()=>{
 const r=makeRequest('assign',{sport:'NBA',articleId:draft.id,analystId:person.id},later);
 assert.equal(inspectRequest(r,context(registry,[approved]),later).state,'ready');
 assert.equal(inspectRequest(r,context(registry,[published],[game],proof),proof).state,'expired');
 const assigned=assignPerson(registry,context(registry,[approved]).projection,r.payload,later);
 assert.equal(inspectRequest(r,context(assigned,[approved]),later).state,'verified');
 assert.equal(inspectRequest(makeRequest('assign',{...r.payload,analystId:other.id},later),context(assigned,[approved]),later).state,'conflict');
});
test('queue stores only strict local requests, edits replace only explicitly and reset handoff',()=>{
 const r=request(),q=addToQueue([],r,{now:later});assert.equal(q.length,1);assert.deepEqual(queueFrom(JSON.stringify(q),later),q);
 assert.equal(addToQueue(q,r,{now:later}).length,1);
 const sent=markHandoff(q,requestKey(r));assert.equal(sent[0].handedOff,true);assert.equal(q[0].handedOff,false);
 const edit=request({draft:{...draft,title:'修改草稿'}});assert.throws(()=>addToQueue(sent,edit,{now:later}),/REQUEST_EXISTS/);
 const replaced=addToQueue(sent,edit,{replace:true,now:later});assert.equal(replaced[0].handedOff,false);assert.equal(replaced[0].request.payload.draft.title,'修改草稿');
 assert.equal(removeFromQueue(replaced,requestKey(r)).length,0);
 assert.deepEqual(queueFrom('broken',later),[]);assert.deepEqual(queueFrom(JSON.stringify([{...q[0],approved:true}]),later),[]);assert.deepEqual(queueFrom('x'.repeat(maxQueueBytes+1),later),[]);
});
test('management statistics derive only from actual reviewed rows, not saved drafts',()=>{
 const c=context(registry,[approved]);const m=managementStats(c.registry,c.projection,{},later);
 assert.equal(m.authors,2);assert.equal(m.approved,1);assert.equal(m.published,0);assert.equal(m.awaitingProof,1);assert.equal(m.stats.rate,null);
 const p=context(registry,[published],[game],proof);assert.equal(managementStats(p.registry,p.projection,{},proof).published,1);
 assert.equal(managementStats(p.registry,p.projection,{sport:'LoL'},proof).available,false);
});
