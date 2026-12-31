import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {footballDisplayGames,footballDisplayById} from '../public/football-snapshot.mjs';
import {footballTeamDirectory} from '../public/football-direct-logo-sources.mjs';
import {FOOTBALL_SLUGS,sportScoreBinding,sportScoreObservation,validateSportScoreRecord,sportScoreDisplay} from '../public/football-sportscore.mjs';
import {footballReadPath,footballBoardGames,checkFootballBoard,readFootballBoard,acceptFootballBoard,restoreFootballFinals,persistFootballFinals} from '../public/football-worker-feed.mjs';
import {FootballBoard,MAX_CALLS_DAY,MAX_CALLS_TICK,planFootballTick} from '../workers/football-live/worker.mjs';
import entry from '../workers/football-live/worker.mjs';
const m=footballDisplayById('of-2026-27-en-HUL-LIV'),now=Date.parse(m.startAt)+3*3600000;
const row={competition_slug:'english-premier-league',home_slug:'hull-city',away_slug:'liverpool',time:new Date(m.startAt).toISOString(),url:'/football/match/example/abc123def456/',status:'finished',status_text:'Finished',home_score:1,away_score:1};
const packet={sport:'football',team:{slug:'hull-city'},matches:[row]};
const final=sportScoreObservation(m,packet,now);
const enabled={FOOTBALL_FREE_PLAN_CONFIRMED:'yes'};
class Storage{
 data=new Map();
 async get(k){if(Array.isArray(k))return new Map(k.filter(x=>this.data.has(x)).map(x=>[x,structuredClone(this.data.get(x))]));return structuredClone(this.data.get(k))}
 async put(k,v){if(typeof k==='object'){for(const [a,b] of Object.entries(k))this.data.set(a,structuredClone(b));return}this.data.set(k,structuredClone(v))}
}
const attempts=Object.fromEntries(footballTeamDirectory.map(t=>[sportScoreBinding(t.teamId).slug,now]));delete attempts['hull-city'];
const state={day:new Date(now).toISOString().slice(0,10),calls:0,attempts,lastPollAt:null,lastTick:0,state:'starting',savedFinals:0,nextAt:0,secondaryNextAt:now+48*3600000,openLigaSchedule:{pl:{nextAt:now+48*3600000},bl1:{nextAt:now+48*3600000}}};
const payload={schema:'arena-football-board-v1',source:'SportScore',scope:m.date,from:m.date,to:m.date,generatedAt:new Date(now).toISOString(),lastPollAt:new Date(now).toISOString(),callsToday:1,savedFinals:1,state:'ok',records:[final]};
test('same-team packet binds normalized display fields only and final remains valid beyond 14 days',()=>{assert.deepEqual(validateSportScoreRecord(m,final,now+30*864e5),final);assert.equal(sportScoreObservation(m,{...packet,updated:new Date(now-180000).toISOString().replace('.000Z','.123456+00:00')},now).observedAt,new Date(now-180000+123).toISOString());assert.equal(validateSportScoreRecord(m,{...final,homeSlug:'wrong'},now),null);assert.equal(validateSportScoreRecord(m,{...final,date:'2026-12-28'},now),null);assert.equal(validateSportScoreRecord(m,{...final,homeScore:null},now),null);assert.equal(sportScoreDisplay(m,final).settlementAllowed,false);assert.equal(sportScoreDisplay(m,final).scoreChecked,false)});
test('source local-date-only schedule may move to next Taiwan day, but not a different local date',()=>{
 const unknown=footballDisplayGames.find(x=>x.startAt===null&&x.homeScore===null&&x.date===x.sourceDate);
 assert.ok(unknown);const h=sportScoreBinding(unknown.homeId).slug,a=sportScoreBinding(unknown.awayId).slug,d=unknown.sourceDate;
 const t=d+'T20:00:00Z',r={...row,competition_slug:FOOTBALL_SLUGS[unknown.league],home_slug:h,away_slug:a,time:t,status:'upcoming',status_text:'Not started',home_score:null,away_score:null};
 // Winter England local date equals UTC; summer at 20:00 UTC is also same local day.
 const o=sportScoreObservation(unknown,{sport:'football',team:{slug:h},matches:[r]},now);
 assert.ok(o);assert.notEqual(o.date,unknown.date);const obs=new Map([[unknown.id,o]]);
 assert.ok(!footballBoardGames(obs,{from:unknown.date,to:unknown.date}).some(x=>x.id===unknown.id));
 assert.ok(footballBoardGames(obs,{from:o.date,to:o.date}).some(x=>x.id===unknown.id));
 assert.equal(sportScoreObservation(unknown,{sport:'football',team:{slug:h},matches:[{...r,time:new Date(Date.parse(t)+864e5).toISOString()}]},now),null);
});
test('display contract rejects wrong paths, duplicates, scope and excess calls, preserves own-source attribution',async()=>{
 assert.equal(footballReadPath('2026-02-30'),null);assert.equal(footballReadPath('../nba-scores.json'),null);assert.equal(footballReadPath(m.date),'/board/'+m.date+'.json');
 assert.deepEqual(checkFootballBoard(payload,m.date,now).records,[final]);
 for(const bad of [{records:[final,final]},{scope:'future'},{callsToday:5001},{source:'other'}])assert.throws(()=>checkFootballBoard({...payload,...bad},m.date,now));
 assert.deepEqual((await readFootballBoard(m.date,async(url,opts)=>{assert.ok(url.startsWith('https://arena-pulse-football-live.'));assert.equal(opts.credentials,'omit');return new Response(JSON.stringify(payload),{headers:{'content-type':'application/json'}})},now)).records,[final]);
});
test('Cron prioritizes active fixtures, bounds batch and rotates teams',()=>{const all=footballDisplayGames.filter(x=>x.date===m.date&&x.homeScore===null);const jobs=planFootballTick(all,new Map(),{},now);assert.ok(jobs.length<=MAX_CALLS_TICK);assert.equal(jobs.length,new Set(jobs.map(x=>x.slug)).size);assert.equal(planFootballTick([m],new Map([[m.id,final]]),{},now).length,0)});
test('real Worker class writes final and receipt atomically, restart and API outage preserve final',async()=>{
 const storage=new Storage();await storage.put('control-v1',state);let calls=0;
 const w=new FootballBoard({storage},enabled);await w.tick(now,async u=>{calls++;assert.equal(new URL(u).searchParams.get('slug'),'hull-city');return new Response(JSON.stringify(packet),{headers:{'content-type':'application/json'}})});
 assert.equal(calls,1);assert.equal((await storage.get('control-v1')).savedFinals,1);
 const day=await storage.get('day:'+m.date);assert.deepEqual(day,[final]);
 const restarted=new FootballBoard({storage},enabled);const response=await restarted.fetch(new Request('https://internal.invalid/board/'+m.date+'.json'));assert.equal(response.status,200);assert.deepEqual((await response.json()).records,[final]);assert.equal(calls,1);
 await restarted.tick(now+3600000,async()=>new Response('',{status:429}));assert.deepEqual(await storage.get('day:'+m.date),[final]);assert.equal((await storage.get('control-v1')).savedFinals,1);
 assert.equal((await restarted.fetch(new Request('https://internal.invalid/board/'+m.date+'.json'))).status,200);
});
test('daily budget and disabled env never call provider; public route cannot trigger a write',async()=>{
 const storage=new Storage();await storage.put('control-v1',{...state,calls:MAX_CALLS_DAY});
 const w=new FootballBoard({storage},enabled);await w.tick(now,()=>assert.fail('budget'));assert.equal((await storage.get('control-v1')).state,'daily-limit');
 const disabled=new FootballBoard({storage},{});await disabled.tick(now+60000,()=>assert.fail('disabled'));
 assert.equal((await entry.fetch(new Request('https://x.invalid/tick',{method:'POST'}),{})).status,404);
 assert.equal((await entry.fetch(new Request('https://x.invalid/board/'+m.date+'.json',{headers:{Origin:'https://wrong.invalid'}}),{})).status,403);
});
test('deployment scoped to dedicated free Worker, Cron and sqlite; no NBA or payment edits',()=>{const c=readFileSync('workers/football-live/wrangler.toml','utf8'),w=readFileSync('.github/workflows/football-live-worker-deploy.yml','utf8');assert.match(c,/name = "arena-pulse-football-live"/);assert.match(c,/FOOTBALL_FREE_PLAN_CONFIRMED = "no"/);assert.match(c,/new_sqlite_classes = \["FootballBoard"\]/);assert.match(c,/crons = \["\* \* \* \* \*"\]/);assert.match(w,/workflow_dispatch:/);assert.match(w,/inputs.confirm_free == true/);assert.doesNotMatch(w,/nba-live|BALLDONTLIE_API_KEY|git push|schedule:/)});

test('all football views retain accepted final, quarantine corrections and ignore out-of-order partial holds',()=>{
 const observations=new Map(),secondary=new Map(),holds=new Map(),liga=new Map();
 const read=p=>acceptFootballBoard(p,observations,secondary,holds,liga);
 read(payload);assert.deepEqual(observations.get(m.id),final);
 const corrected={...final,homeScore:2,observedAt:new Date(now+60000).toISOString()};
 const latest={...payload,generatedAt:new Date(now+60000).toISOString(),records:[corrected]};
 assert.equal(read(latest).conflicts,1);assert.equal(observations.get(m.id).homeScore,1);assert.equal(holds.get(m.id).kind,'score-conflict');
 read({...payload,state:'partial',records:[]});read(payload);
 assert.equal(holds.get(m.id).kind,'score-conflict');
 const confirmation={...final,observedAt:new Date(now+120000).toISOString()};
 read({...payload,generatedAt:confirmation.observedAt,records:[confirmation]});
 assert.equal(holds.has(m.id),false);assert.equal(observations.get(m.id).homeScore,1);
 const storage=new Map(),cache={getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)};
 persistFootballFinals(observations,cache,now+120000);
 const reload=new Map();restoreFootballFinals(reload,cache,now+120000);assert.equal(reload.get(m.id).homeScore,1);
 persistFootballFinals(new Map([[m.id,corrected]]),cache,now+120000);
 const after=new Map();restoreFootballFinals(after,cache,now+120000);assert.equal(after.get(m.id).homeScore,1);
});

test('public feed allows only the exact production and analyst preview origins',async()=>{
 const production='https://arena-pulse-omega.vercel.app',preview='https://arena-pulse-git-analyst-center-development-zk98.vercel.app',path='/board/'+m.date+'.json';
 let reads=0;const env={FOOTBALL_BOARD:{idFromName:x=>x,get:()=>({fetch:async url=>{reads++;assert.equal(url,'https://internal.invalid'+path);return Response.json({ok:true})}})}};
 for(const origin of [production,preview,null]){const r=await entry.fetch(new Request('https://public.invalid'+path,{headers:origin===null?{}:{Origin:origin}}),env);assert.equal(r.status,200);assert.equal(r.headers.get('Access-Control-Allow-Origin'),origin??production);assert.equal(r.headers.get('Vary'),'Origin');assert.deepEqual(await r.json(),{ok:true})}
 for(const origin of [preview+'.example.com','https://unrelated-preview.vercel.app','null']){const r=await entry.fetch(new Request('https://public.invalid'+path,{headers:{Origin:origin}}),env);assert.equal(r.status,403);assert.equal(r.headers.get('Access-Control-Allow-Origin'),null)}
 assert.equal(reads,3);
});
