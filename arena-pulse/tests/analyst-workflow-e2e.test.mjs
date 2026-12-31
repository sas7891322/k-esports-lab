// Offline only: synthetic identities, public matches and Memory DB, no real sockets.
import test from 'node:test';
import assert from 'node:assert/strict';
import {handlerWith} from '../api/analyst-members.mjs';
import {directEligibility} from '../server/analyst-direct-core.mjs';
import {crosscheckedNba} from '../server/analyst-auto-source.mjs';
import {run} from '../workers/analyst-auto-settlement.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
import {readFileSync} from 'node:fs';

const origin='https://arena-pulse-git-analyst-center-development-zk98.vercel.app';
const token='8'.repeat(64),env={AP_MEMBER_ENABLED:'true',VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_MEMBER_AUTH_URL:'https://ep-fixture.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://ep-fixture.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin,AP_SETTLEMENT_CRON_TOKEN:token,AP_VERCEL_PREVIEW_SHARE:'fixture-only'};
const before='2026-12-28T23:00:00.000Z',start='2026-12-29T01:00:00.000Z',end='2026-12-29T04:00:00.000Z',after='2026-12-29T05:00:00.000Z';
const rid='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',pid='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const author={user_id:'writer',role:'analyst',analyst_id:'fixture-writer',active:true},other={user_id:'other',role:'analyst',analyst_id:'fixture-other',active:true},manager={user_id:'manager',role:'admin',analyst_id:null,active:true};
const match={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'湖人',away:'勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:before,date:'2026-12-29',time:'09:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const baseline={nba:{events:[match],articles:[],audit:[],reviewLog:[]},football:{events:[],articles:[],ledger:[]}};
const registry={schemaVersion:1,people:[author,other].map((m,i)=>({id:m.analyst_id,name:'離線分析師'+i,initials:'FX',bio:'合成測試資料',sports:['NBA'],registeredAt:'2026-01-01T00:00:00.000Z'})),assignments:[]};
const req=makeRequest('article',{sport:'NBA',analystId:author.analyst_id,matchStartAt:start,preparationOnly:false,draft:{schemaVersion:1,id:'workflow-fixture',matchId:match.id,source:'analysis-center',category:'general',audience:'public',title:'合成流程驗證',summary:'僅離線測試',body:'不是真實賽事分析。',directions:[{market:'winner',side:'home'},{market:'spread',side:'away',line:10},{market:'total',direction:'over',line:211.5}]}},before);
const response=(data,status=200)=>Response.json(data,{status});

function fixture(){
 let now=before,data=baseline,row=null,pub=null,writes=0,granted=true,partial=false;
 const people=new Map([[author.user_id,author],[other.user_id,other],[manager.user_id,manager]]);
 const fetcher=async(url,opts)=>{
  const u=new URL(url),path=u.pathname;
  if(u.hostname===new URL(env.AP_MEMBER_AUTH_URL).hostname){
   if(path.endsWith('/sign-in/email')){const b=JSON.parse(opts.body),id=b.email.split('@')[0];if(!people.has(id))return response({},401);return new Response('{}',{headers:{'set-cookie':'__Secure-better-auth.session_token='+id+'; Secure; HttpOnly'}});}
   if(path.endsWith('/get-session')){const id=opts.headers.cookie.split('=')[1];return Response.json({user:{id}},{headers:{'set-auth-jwt':id+'.fixture.jwt'}});}
   if(path.endsWith('/sign-out'))return response({});
  }
  assert.equal(u.origin,new URL(env.AP_MEMBER_DATA_URL).origin);
  const id=opts.headers.authorization.split(' ')[1].split('.')[0],member=people.get(id);
  assert.ok(member);
  if(path.endsWith('/ap_analyst_members'))return response([{...member,active:id==='writer'?granted:true}]);
  if(path.endsWith('/rpc/ap_account_capability'))return response([{enabled:member.role==='admin'}]);
  if(path.endsWith('/ap_analyst_requests')){
   if(opts.method==='POST'){const b=JSON.parse(opts.body);assert.equal(b.owner_id,id);row={...b,id:rid,review_note:null,reviewed_by:null,updated_at:now};return response([row]);}
   if(opts.method==='PATCH'){assert.equal(id,row.owner_id);assert.equal(u.searchParams.get('version'),'eq.'+row.version);assert.equal(pub,null,'published request must be immutable');row={...row,...JSON.parse(opts.body),updated_at:now};return response([row]);}
   // Simulated database RLS: no other analyst may read another person's draft.
   return response(row&&(id===row.owner_id||member.role==='admin'&&row.state!=='draft')?[row]:[]);
  }
  throw Error('unexpected synthetic provider request');
 };
 const gateway={
  status:async id=>pub&&(id===author.user_id||id===manager.user_id)?[{id:pid,request_id:rid,request_version:row.version,analyst_id:author.analyst_id,sport:'NBA',title:req.payload.draft.title,published_at:pub.published_at,hidden_at:pub.hidden?now:null}]:[],
  publish:async(actor,id,v,request,snapshot)=>{
   assert.equal(actor,author.user_id);assert.equal(id,rid);assert.equal(v,row.version);assert.deepEqual(request,row.request);assert.equal(pub,null);
   pub={id:pid,analyst_id:author.analyst_id,sport:'NBA',draft:request.payload.draft,match_snapshot:snapshot,published_at:now,request_sha:'a'.repeat(64),hidden:false,cursor_at:now.replace('.000Z','.000000Z'),ledger:null};
   return [{id:pid,request_id:rid,request_version:v,published_at:now}];
  },
  feed:async()=>pub&&!pub.hidden?[pub]:[],
  nicknames:async()=>[],
  history:async()=>partial?Array.from({length:101},(_,i)=>({...pub,id:'bbbbbbbb-bbbb-4bbb-8bbb-'+String(999-i).padStart(12,'0'),draft:{...pub.draft,id:'fixture-history-'+i,matchId:'bdl-nba:'+(1000+i)},match_snapshot:{...pub.match_snapshot,id:'bdl-nba:'+(1000+i)},ledger:null})):pub?[pub]:[],
  recordAutoSettlements:async items=>{assert.equal(items.length,1);const x=items[0];assert.equal(x.publicationId,pid);assert.equal(x.expectedSequence,0);assert.equal(pub.ledger,null);writes++;
   pub.ledger={sequence:1,requestSha:x.requestSha,source:x.source,revision:x.revision,observedAt:x.observedAt,finalScore:x.finalScore,outcomes:x.outcomes,recordedAt:now};return [{publication_id:pid,sequence:1,recorded:true}];
  },
  recordSettlements:async()=>{throw Error('manual manager write not needed')},
  hide:async(actor,id)=>{assert.equal(actor,manager.user_id);assert.equal(id,pid);pub.hidden=true;return [{id,hidden_at:now}]}
 };
 const handler=handlerWith({env,fetcher,clock:()=>now,centerData:()=>data,directoryRegistry:registry,check:(r,t)=>({state:directEligibility(r,t,data,registry)?'ready':'expired'}),openDirect:async()=>gateway,autoSource:async({now:t,data:original})=>{
  const score={...match,status:'final',homeScore:110,awayScore:100,updatedAt:end};
  const official={leagueSchedule:{gameDates:[{games:[{gameStatus:3,gameDateTimeUTC:start,homeTeam:{teamTricode:'LAL',score:110},awayTeam:{teamTricode:'GSW',score:100}}]}]}};
  const checked=crosscheckedNba(original,{snapshots:[{events:[score]}]},official,t);
  return {...checked,source:'official-confirmed'};
 }});
 async function call(action,body,headers={}){
  return handler(new Request(origin+'/api/analyst-members?action='+action,{method:body===undefined?'GET':'POST',headers:{'sec-fetch-site':'same-origin',...(body===undefined?{}:{origin,'content-type':'application/json'}),...headers},...(body===undefined?{}:{body:JSON.stringify(body)})}));
 }
 async function login(user){const r=await call('login',{email:user+'@example.invalid',password:'synthetic-only'});assert.equal(r.status,200);assert.match(r.headers.get('set-cookie'),/HttpOnly; Secure; SameSite=Strict/);return {cookie:r.headers.get('set-cookie').split(';')[0]};}
 const worker=()=>run(env,async(url,opts)=>opts.method==='GET'?new Response('ok',{headers:{'set-cookie':'_vercel_jwt=fixture; Secure; HttpOnly'}}):handler(new Request(url,opts)));
 return {call,login,worker,closeAndVerify(){now=after;data={...baseline,nba:{...baseline.nba,events:[{...match,status:'final',homeScore:110,awayScore:100,updatedAt:end}]}}},advance(){now=after},suspend(){granted=false},resume(){granted=true},setPartial(){partial=true},get writes(){return writes},get publication(){return pub}};
}

test('end-to-end preview API: member login, immutable publication, machine settlement, history and moderation',async()=>{
 const f=fixture();
 assert.equal((await f.call('publication-catalog')).status,401);
 const a=await f.login('writer'),b=await f.login('other'),m=await f.login('manager');
 assert.equal((await f.call('session',undefined,a)).status,200);
 f.suspend();assert.equal((await f.call('session',undefined,a)).status,403);f.resume();
 let r=await f.call('save',{id:null,version:null,request:req},a);assert.equal(r.status,200);assert.equal((await r.json()).row.version,1);
 assert.equal((await f.call('direct-publish',{id:rid,version:1},b)).status,403);
 assert.equal((await f.call('direct-publish',{id:rid,version:2},a)).status,409);
 r=await f.call('direct-publish',{id:rid,version:1},a);assert.equal(r.status,200);assert.equal((await r.json()).publication.id,pid);
 let page=await (await f.call('direct-history')).json();assert.equal(page.rows.length,1);assert.equal(page.rows[0].settlement.state,'pending');
 assert.equal(page.rows[0].owner_id,undefined);assert.equal(page.rows[0].request_id,undefined);assert.equal(page.performanceRows[0].body,undefined);
 assert.equal((await f.call('direct-settlement-sync',{cursor:null},a)).status,403);
 assert.equal((await f.call('direct-auto-settlement',{cursor:null},a)).status,403);
 f.advance();const first=await f.worker();assert.equal(first.written,1);assert.equal(f.writes,1);
 page=await (await f.call('direct-history')).json();assert.equal(page.rows[0].settlement.state,'settled');assert.deepEqual(page.rows[0].directions.map(d=>d.state),['hit','push','miss']);assert.equal(page.rows[0].ledgerSequence,1);
 assert.equal((await f.worker()).written,0);assert.equal(f.writes,1);
 const catalog=await (await f.call('publication-catalog',undefined,a)).json();assert.equal(catalog.historyState,'complete');assert.equal(catalog.stats.decided,2);assert.equal(catalog.stats.hit,1);assert.equal(catalog.stats.rate,0.5);
 assert.equal((await f.call('direct-hide',{id:pid,reason:'離線測試'},a)).status,403);
 assert.equal((await f.call('direct-hide',{id:pid,reason:'離線測試'},m)).status,200);
 page=await (await f.call('direct-history')).json();assert.equal(page.rows.length,0);assert.equal(page.performanceRows.length,1);assert.equal(page.performanceRows[0].ledgerSequence,1);assert.equal(page.performanceRows[0].hidden,true);assert.doesNotMatch(JSON.stringify(page),/不是真實賽事分析/);
 assert.equal((await f.call('logout',{},a)).status,200);
});

test('legacy public fallback never exposes an unrecorded verified result; member history partial cannot show a rate',async()=>{
 const f=fixture(),a=await f.login('writer');assert.equal((await f.call('save',{id:null,version:null,request:req},a)).status,200);assert.equal((await f.call('direct-publish',{id:rid,version:1},a)).status,200);
 f.closeAndVerify();
 const recent=await (await f.call('direct-public-feed')).json();assert.equal(recent.rows[0].settlement.reason,'AWAITING_LEDGER');assert.equal(recent.rows[0].finalScore,null);assert.ok(recent.rows[0].directions.every(d=>d.state==='review'&&d.candidate===null));assert.equal(f.writes,0);
 f.setPartial();const res=await f.call('publication-catalog',undefined,a);assert.equal(res.status,200);const c=await res.json();assert.equal(c.historyState,'partial');assert.equal(c.stats,null);
 const ui=readFileSync(new URL('../public/analyst-publication-ui.mjs',import.meta.url),'utf8');assert.match(ui,/查看完整公開績效/);assert.match(ui,/encodeURIComponent\(result.authorId\)/);
});
