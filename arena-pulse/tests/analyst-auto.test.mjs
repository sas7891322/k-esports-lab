import test from 'node:test';
import assert from 'node:assert/strict';
import {crosscheckedNba,automaticSource} from '../server/analyst-auto-source.mjs';
import {authorizedSettlementMachine} from '../server/analyst-auto-auth.mjs';
import {run} from '../workers/analyst-auto-settlement.mjs';
import {handlerWith} from '../api/analyst-members.mjs';
import {readFileSync} from 'node:fs';
const origin='https://arena-pulse-git-analyst-center-development-zk98.vercel.app', token='7'.repeat(64);
const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development',AP_SETTLEMENT_CRON_TOKEN:token,AP_VERCEL_PREVIEW_SHARE:'synthetic-preview-share',AP_MEMBER_ENABLED:'true',AP_MEMBER_AUTH_URL:'https://example.neonauth.us-east-1.aws.neon.tech/neondb/auth',AP_MEMBER_DATA_URL:'https://example.apirest.us-east-1.aws.neon.tech/neondb/rest/v1',AP_MEMBER_ORIGIN:origin};
const request=(extra={},method='POST',url=origin)=>new Request(url+'/api/analyst-members?action=direct-auto-settlement',{method,headers:{authorization:'Bearer '+token,'content-type':'application/json',...extra},...(method==='POST'?{body:'{"cursor":null}'}:{})});
const startAt='2026-12-29T01:00:00.000Z',updatedAt='2026-12-29T04:00:00.000Z',now='2026-12-29T05:00:00.000Z';
const e={id:'bdl-nba:123',homeId:'nba-team-LAL',awayId:'nba-team-GSW',homeScore:110,awayScore:100,status:'final',startAt,updatedAt};
const data={nba:{events:[{...e,status:'scheduled',homeScore:null,awayScore:null,updatedAt:'2026-12-28T15:00:00.000Z'}]}};
const feed={snapshots:[{events:[e]}]},game={gameStatus:3,gameDateTimeUTC:startAt,homeTeam:{teamTricode:'LAL',score:110},awayTeam:{teamTricode:'GSW',score:100}},official={leagueSchedule:{gameDates:[{games:[game]}]}};
test('machine is preview only, bearer only and cannot use browser cookies',()=>{assert(authorizedSettlementMachine(request(),env,origin));for(const x of [request({cookie:'test'}),request({origin}),request({'sec-fetch-site':'same-origin'}),request({authorization:'Bearer '+ '0'.repeat(64)}),request({},'GET'),request({},'POST','https://other.invalid')])assert(!authorizedSettlementMachine(x,env,origin));assert(!authorizedSettlementMachine(request(),{...env,VERCEL_ENV:'production'},origin));});
test('automatic source must confirm exact teams, time, status and two final scores',()=>{
 assert.equal(crosscheckedNba(data,feed,official,now).data.nba.events[0].status,'final');
 for(const g of [{...game,gameStatus:2},{...game,gameDateTimeUTC:updatedAt},{...game,homeTeam:{...game.homeTeam,score:111}},{...game,homeTeam:{...game.homeTeam,teamTricode:'BOS'}}]){
  const result=crosscheckedNba(data,feed,{leagueSchedule:{gameDates:[{games:[g]}]}},now);assert.equal(result.confirmed,0);assert.equal(result.data.nba.events[0].status,'scheduled');
 }
 assert.equal(crosscheckedNba(data,feed,{leagueSchedule:{gameDates:[{games:[game,game]}]}},now).confirmed,0);
 assert.equal(crosscheckedNba(data,feed,official,startAt).confirmed,0);
});
test('daily official scoreboard is accepted as alternate crosscheck but conflicting final is held',()=>{
 const daily={scoreboard:{games:[{...game,gameDateTimeUTC:undefined,gameTimeUTC:startAt}]}};
 assert.equal(crosscheckedNba(data,feed,null,now,daily).confirmed,1);
 assert.equal(crosscheckedNba(data,feed,official,now,daily).confirmed,1);
 const bad={scoreboard:{games:[{...game,gameTimeUTC:startAt,awayTeam:{...game.awayTeam,score:101}}]}};
 assert.equal(crosscheckedNba(data,feed,official,now,bad).confirmed,0);
});
test('network failure retains original reviewed archive only',async()=>{const r=await automaticSource({now,data,fetcher:async()=>{throw Error('offline')}});assert.equal(r.source,'reviewed-archive-only');assert.equal(r.data,data);});
test('worker advances server cursor only, never transmits scores or user credentials',async()=>{
 let calls=0;
 const r=await run(env,async(url,opts)=>{
  if(opts.method==='GET'){assert.equal(url,origin+'/?_vercel_share=synthetic-preview-share');assert.equal(opts.headers.authorization,undefined);return new Response('ok',{headers:{'set-cookie':'_vercel_jwt=synthetic; Secure; HttpOnly'}});}
  assert.equal(url,origin+'/api/analyst-members?action=direct-auto-settlement');assert.equal(opts.headers.cookie,'_vercel_jwt=synthetic');
  const p=JSON.parse(opts.body);assert.deepEqual(Object.keys(p),['cursor']);calls++;
  return Response.json({scanned:1,written:calls===1?1:0,held:0,next:calls===1?{asOf:now,beforeAt:updatedAt,beforeId:'id'}:null});
 });
 assert.equal(calls,2);assert.equal(r.written,1);
 await assert.rejects(run(env,async()=>Response.json({}, {status:403})));
 await assert.rejects(run(env,async()=>new Response('ok')),/PREVIEW_AUTH_HTTP_200/);
});
test('API denies unauthenticated calls before any database or upstream connection',async()=>{const handler=handlerWith({env,openDirect:async()=>{throw Error('access denied should precede gateway')}});assert.equal((await handler(request({authorization:'invalid'}))).status,403);});
test('migration preserves authenticated manager check and keeps internal procedure closed',()=>{const sql=readFileSync(new URL('../db/analyst-direct-auto.sql',import.meta.url),'utf8');assert.match(sql,/REVOKE ALL ON FUNCTION public\.ap_direct_record_settlements_internal/);assert.match(sql,/IF p_actor IS NULL THEN RAISE EXCEPTION/);assert.match(sql,/ap_direct_record_settlements_internal\(NULL::text,p_items\)/);});

test('same-origin Vercel share handshake forwards only Vercel cookies without changing method or request',async()=>{
 let calls=0;
 const r=await run(env,async(url,opts)=>{
   calls++;
   if(calls===1){assert.equal(url,origin+'/?_vercel_share=synthetic-preview-share');assert.equal(opts.method,'GET');return new Response(null,{status:307,headers:{location:origin+'/','set-cookie':'_vercel_jwt=synthetic; Secure; HttpOnly'}});}
   if(calls===2){assert.equal(url,origin+'/');assert.equal(opts.method,'GET');assert.equal(opts.headers.cookie,'_vercel_jwt=synthetic');return new Response('ok');}
   assert.equal(url,origin+'/api/analyst-members?action=direct-auto-settlement');assert.equal(opts.method,'POST');assert.equal(opts.headers.cookie,'_vercel_jwt=synthetic');
   return Response.json({scanned:1,written:0,held:0,next:null});
 });
 assert.equal(r.scanned,1);assert.equal(calls,3);
 assert(authorizedSettlementMachine(request({cookie:'_vercel_jwt=synthetic'}),env,origin));
 assert(!authorizedSettlementMachine(request({cookie:'_vercel_jwt=synthetic; __Host-ap-members=invalid'}),env,origin));
 await assert.rejects(run(env,async()=>new Response(null,{status:307,headers:{location:'https://unrelated.invalid/'}})),/UNEXPECTED_PREVIEW_REDIRECT/);
});
