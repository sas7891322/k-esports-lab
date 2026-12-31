import test from 'node:test';
import assert from 'node:assert/strict';
import {editorialQueue,editorialHandoff} from '../server/analyst-editorial-core.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';
import {gradeAnalysis} from '../public/nba-settlement.mjs';
import {filterEditorial,editorialUI} from '../public/analyst-editorial-ui.mjs';
const NOW='2026-01-01T00:00:00.000Z',LOCK='2026-01-01T01:00:00.000Z',START='2026-01-02T02:00:00.000Z',FINAL='2026-01-02T05:00:00.000Z',AFTER='2026-01-03T00:00:00.000Z',DIGEST='a'.repeat(64);
const owner={user_id:'fixture-owner',role:'admin',active:true,analyst_id:null},reviewer={...owner,user_id:'fixture-reviewer'},analyst={role:'analyst',active:true,user_id:'fixture-analyst',analyst_id:'fixture-author'};
const ID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',ID2='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const m={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'湖人',away:'勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:START,updatedAt:NOW,date:'2026-01-02',time:'10:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const final={...m,status:'final',homeScore:110,awayScore:100,updatedAt:FINAL};
const draft={schemaVersion:1,id:'editorial-fixture',matchId:m.id,source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試全文',directions:[{market:'winner',side:'home'},{market:'total',direction:'over',line:210}]};
const req=makeRequest('article',{sport:'NBA',analystId:'editorial-desk',matchStartAt:START,preparationOnly:false,draft},NOW);
const registry={schemaVersion:1,people:[],assignments:[]};
const article=approveDraft(draft,[m],{reviewDigest:DIGEST,now:NOW});
const published=confirmPublication([article],article.id,{observedAt:LOCK,deploymentRef:DIGEST.slice(0,40)},[m],LOCK)[0];
const audit=draft.directions.map((rule,i)=>({...gradeAnalysis({...rule,id:draft.id+'-'+(i+1),matchId:m.id,approved:true,publishedAt:LOCK},final),sequence:1}));
const log=[{previousCount:0,newCount:audit.length,candidateDigest:DIGEST,approvedAt:AFTER,corrections:[]}];
const data=(articles=[],events=[m],ledger=[],reviewLog=[])=>({nba:{articles,events,audit:ledger,reviewLog},football:{events:[],articles:[],ledger:[]}});
const row=(state='submitted',overrides={})=>({id:ID,owner_id:owner.user_id,request:req,state,version:2,review_note:state==='accepted'?'核對完成':null,reviewed_by:state==='accepted'?reviewer.user_id:null,updated_at:NOW,planned_publish_at:null,...overrides});
const store=(...rows)=>({list:async()=>rows,one:async id=>rows.find(r=>r.id===id)});
const list=(rows,archive=data(),now=NOW,member=reviewer)=>editorialQueue({member,store:store(...rows),data:archive,registry,now});
const hand=(r,archive=data(),now=NOW,member=reviewer,version=r.version)=>editorialHandoff({member,store:store(r),body:{id:r.id,version},data:archive,registry,now});
test('role isolation: no other draft or owner identity leakage, cannot self-review',async()=>{
 const otherDraft=row('draft',{id:ID2});let result=await list([row(),otherDraft]);assert.equal(result.rows.length,1);assert.equal(result.rows[0].editorial.canAccept,true);assert.equal(result.rows[0].owned,false);
 assert.equal('owner_id' in result.rows[0],false);assert.equal('reviewed_by' in result.rows[0],false);
 result=await list([row(),otherDraft],data(),NOW,owner);assert.equal(result.rows.length,2);assert.equal(result.rows[0].editorial.canAccept,false);assert.equal(result.rows[1].editorial.canSubmit,true);
 assert.equal((await list([row()],data(),NOW,analyst)).rows.length,0);
});
test('draft, preparation, returned, stale plan, altered kickoff and expired article states cannot accept or export',async()=>{
 let q=(await list([row('draft',{request:{...req,payload:{...req.payload,preparationOnly:true}}})],data([],[]),NOW,owner)).rows[0];assert.equal(q.editorial.stage,'preparation');assert.equal(q.editorial.canSubmit,false);
 q=(await list([row()],data([], [{...m,startAt:FINAL}]))).rows[0];assert.equal(q.editorial.stage,'blocked');assert.equal(q.editorial.canAccept,false);assert.equal(q.editorial.canReturn,true);
 q=(await list([row('submitted',{planned_publish_at:NOW})])).rows[0];assert.equal(q.editorial.canAccept,false);assert.equal(q.editorial.stage,'blocked');
 q=(await list([row()],data(),AFTER)).rows[0];assert.equal(q.editorial.stage,'blocked');assert.equal(q.editorial.canAccept,false);
 await assert.rejects(hand(row('accepted'),data(),AFTER),/HANDOFF_NOT_READY/);
});
test('fresh handoff only after independent acceptance and exact current version and reviewed schedule',async()=>{
 const r=row('accepted');let q=(await list([r])).rows[0];assert.equal(q.editorial.stage,'git-pending');assert.equal(q.editorial.canHandoff,true);assert.equal(q.editorial.evidence,undefined);assert.deepEqual((await hand(r)).request,req);
 await assert.rejects(hand(row()),/HANDOFF_NOT_READY/);await assert.rejects(hand(r,data(),NOW,reviewer,1),/STALE_VERSION/);await assert.rejects(hand(r,data(),NOW,analyst),/HANDOFF_FORBIDDEN/);
 await assert.rejects(hand(row('accepted',{reviewed_by:owner.user_id})),/HANDOFF_NOT_READY/);await assert.rejects(hand(r,data([],[])),/HANDOFF_NOT_READY/);
 q=(await list([r],data([article]))).rows[0];assert.equal(q.editorial.stage,'proof-pending');assert.equal(q.editorial.evidence,undefined);assert.equal((await hand(r,data([article]))).stage,'proof-pending');
});
test('proof requires exact article/byline, independent approval and actual pregame observed time; immutable proof cannot be exported',async()=>{
 const r=row('accepted');const q=(await list([r],data([published]),LOCK)).rows[0];assert.equal(q.editorial.stage,'published');assert.equal(q.editorial.evidence.publishedAt,LOCK);assert.equal(q.editorial.canHandoff,false);await assert.rejects(hand(r,data([published]),LOCK),/HANDOFF_NOT_READY/);
 const changed={...r,request:{...req,payload:{...req.payload,draft:{...draft,body:'其他正文'}}}};
 const wrong=(await list([changed],data([published]),LOCK)).rows[0];assert.equal(wrong.editorial.stage,'blocked');assert.equal(wrong.editorial.evidence,undefined);
 const notAccepted=(await list([row()],data([published]),LOCK)).rows[0];assert.equal(notAccepted.editorial.evidence,undefined);assert.equal(notAccepted.editorial.canAccept,false);
});
test('only reviewed settlement ledger moves to settled; final candidate is not credited',async()=>{
 const r=row('accepted');let q=(await list([r],data([published],[final]),AFTER)).rows[0];assert.equal(q.editorial.stage,'settlement-review');assert.ok(q.editorial.evidence.directions.every(d=>d.state==='review'));
 q=(await list([r],data([published],[final],audit,log),AFTER)).rows[0];assert.equal(q.editorial.stage,'settled');assert.deepEqual(q.editorial.evidence.directions.map(d=>d.state),['hit','push']);
 q=(await list([r],data([published],[final],[{...audit[0],outcome:'miss'}],log),AFTER)).rows[0];assert.equal(q.editorial.stage,'blocked');assert.equal(q.editorial.evidence,undefined);
});
test('malformed content is redacted; filters and bounded list never list invisible draft',async()=>{
 const bad=row('submitted',{request:{private:'secret'}}),result=await list([bad,row('accepted',{id:ID2})]);assert.equal(result.rows[0].request,null);assert.equal(result.rows[0].editorial.stage,'blocked');assert.equal(JSON.stringify(result).includes('secret'),false);
 assert.equal(filterEditorial(result.rows,{stage:'publish',sport:'NBA',query:'測試文章'}).length,1);assert.equal(filterEditorial(result.rows,{stage:'blocked'}).length,1);
});
test('new routes are preview-only, session-gated, and handoff is same-origin POST',async()=>{
 const origin='https://preview.example.com',env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
 const h=handlerWith({env,fetcher:()=>{throw Error('no API call')}}),url=origin+'/api/analyst-members?action=';
 assert.equal((await h(new Request(url+'editorial-queue'))).status,401);
 assert.equal((await h(new Request(url+'editorial-handoff'))).status,405);
 assert.equal((await h(new Request(url+'editorial-handoff',{method:'POST',headers:{origin:'https://bad.example','content-type':'application/json'},body:'{}'}))).status,403);
 assert.equal((await handlerWith({env:{...env,VERCEL_ENV:'production'}})(new Request(url+'editorial-queue'))).status,503);
});
class Element{constructor(tag){this.tag=tag;this.children=[];this.value='';this.handlers={};this.disabled=false;this.checked=false;}append(...n){this.children.push(...n);}replaceChildren(...n){this.children=n;}get childElementCount(){return this.children.length;}addEventListener(k,f){this.handlers[k]=f;}setAttribute(){}}
const walk=n=>[n,...(n.children??[]).flatMap(walk)];
test('mobile UI requires review note and explicit confirmation, keeps self-review unavailable, filter and reset work',async()=>{
 const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,new Element('div'));return elements.get(id);};
 globalThis.document={getElementById:get,createElement:t=>new Element(t)};
 let calls=[];try{
  const ui=editorialUI({api:async(...a)=>calls.push(a),guard:fn=>fn(),msg:()=>{},refresh:async()=>{},edit:()=>{}});
  get('editorial-filter').value='all';get('editorial-sport').value='all';
  ui.show(await list([row()]),reviewer);let nodes=walk(get('member-rows')),ok=nodes.find(n=>n.textContent==='通過覆核'),note=nodes.find(n=>n.tag==='textarea'),confirm=nodes.find(n=>n.tag==='input');
  assert.ok(ok.disabled);note.value='已核對';note.handlers.input();assert.ok(ok.disabled);confirm.checked=true;confirm.handlers.change();assert.equal(ok.disabled,false);await ok.handlers.click();assert.deepEqual(calls[0],['review',{id:ID,version:2,decision:'accepted',note:'已核對'}]);
  ui.show(await list([row()],data(),NOW,owner),owner);assert.equal(walk(get('member-rows')).some(n=>n.textContent==='通過覆核'),false);
  get('editorial-filter').value='published';get('editorial-filter').handlers.change();assert.match(get('member-rows').children[0].textContent,/沒有符合/);ui.reset();assert.equal(get('member-rows').children.length,0);
 }finally{delete globalThis.document;}
});
