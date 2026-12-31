import test from 'node:test';
import assert from 'node:assert/strict';
import {footballDisplayGames,footballDisplayById,footballSnapshotState} from '../public/football-snapshot.mjs';
import {OPENLIGA_LEAGUES,openLigaTeam,parseOpenLigaRows,validateOpenLigaRecord,mergeOpenLigaRecord} from '../public/football-openliga.mjs';
import {integrityDisplay} from '../public/football-integrity.mjs';
import {sportScoreEvidence,readSportScoreTeam} from '../public/football-sportscore.mjs';
import {checkFootballBoard,footballBoardGames} from '../public/football-worker-feed.mjs';
import {collectOpenLiga} from '../workers/football-live/openliga.mjs';
import {FootballBoard} from '../workers/football-live/worker.mjs';
const now=Date.parse('2026-12-27T11:00:00Z'),stamp=new Date(now).toISOString(),m=footballDisplayById('of-2026-27-en-HUL-LIV');
const fixtureRows=key=>{
 const l=OPENLIGA_LEAGUES[key],ids=Object.keys(l.teams).map(Number),idFor=id=>ids.find(n=>openLigaTeam(key,n)===id);
 return footballDisplayGames.filter(x=>x.league===l.league).map((x,i)=>({matchID:1000+i,leagueId:l.id,leagueSeason:2026,leagueShortcut:key,team1:{teamId:idFor(x.homeId)},team2:{teamId:idFor(x.awayId)},group:{groupOrderID:x.round},matchDateTimeUTC:x.startAt?new Date(x.startAt).toISOString():x.sourceDate+'T15:00:00Z',matchIsFinished:x.id===m.id,matchResults:x.id===m.id?[{resultTypeKind:'HalfTime',pointsTeam1:0,pointsTeam2:0},{resultTypeKind:'After90Minutes',pointsTeam1:1,pointsTeam2:1}]:[]}));
};
const rows=fixtureRows('pl'),result=parseOpenLigaRows(rows,'pl',footballDisplayGames,now).find(x=>x.id===m.id);
const sportRow={competition_slug:'english-premier-league',home_slug:'hull-city',away_slug:'liverpool',time:new Date(m.startAt).toISOString(),url:'/football/match/sample/abc123def456/',status:'finished',status_text:'Finished',home_score:1,away_score:1};
const primary=sportScoreEvidence(m,{sport:'football',team:{slug:'hull-city'},matches:[sportRow]},now).candidate;
test('fixed real provider IDs bind exactly 38 existing teams; complete synthetic season is strict, no fake 0:0 or logo import',()=>{
 for(const [key,l] of Object.entries(OPENLIGA_LEAGUES)){
  const raw=fixtureRows(key),source=parseOpenLigaRows(raw,key,footballDisplayGames,now);
  assert.equal(source.length,l.count);assert.equal(new Set(source.flatMap(x=>[x.homeId,x.awayId])).size,Object.keys(l.teams).length);
  assert.equal(source.filter(x=>x.status==='final').length,key==='pl'?1:0);
  assert.throws(()=>parseOpenLigaRows(raw.slice(1),key,footballDisplayGames,now));
  assert.throws(()=>parseOpenLigaRows([{...raw[0],team1:{teamId:999999}},...raw.slice(1)],key,footballDisplayGames,now));
  assert.throws(()=>parseOpenLigaRows([raw[1],...raw.slice(1)],key,footballDisplayGames,now));
 }
 assert.deepEqual(result,{...result,homeScore:1,awayScore:1});
 assert.equal(validateOpenLigaRecord(m,{...result,providerHomeId:370},now),null);
 assert.equal(validateOpenLigaRecord(m,{...result,time:'00:00'},now),null);
});
test('missing history automatically fills independently and does not settle; real identity and kickoff required',()=>{
 const filled=integrityDisplay(m,null,null,null,result);assert.equal(filled.homeScore,1);assert.equal(filled.status,'final');assert.equal(filled.footballIntegrity.scoreState,'single');
 assert.equal(filled.settlementAllowed,false);assert.equal(filled.scoreChecked,false);assert.equal(footballSnapshotState(filled,now).kind,'final');
 assert.equal(integrityDisplay(m,primary,null,null,result).footballIntegrity.scoreState,'agreed');
 const conflicting=integrityDisplay(m,primary,null,null,{...result,homeScore:2});assert.equal(conflicting.homeScore,1);assert.equal(conflicting.footballIntegrity.scoreState,'conflict');
 const wrong=integrityDisplay(m,null,null,null,{...result,startAt:'2026-12-28T17:30:00.000Z'});assert.equal(wrong.homeScore,null);assert.equal(wrong.footballIntegrity.scoreState,'conflict');
 const changed=mergeOpenLigaRecord(result,{...result,homeScore:3,observedAt:new Date(now+60000).toISOString()});assert.equal(changed.homeScore,1);assert.equal(changed.revision.homeScore,3);
 assert.deepEqual(mergeOpenLigaRecord(result,{...result,status:'unknown',homeScore:null,awayScore:null}),result);
 assert.equal(integrityDisplay(m,null,null,null,changed).footballIntegrity.scoreState,'conflict');
});
test('separate source packet validates scope and applies fallback without overriding SportScore storage',()=>{
 const p={schema:'arena-football-board-v1',source:'SportScore',scope:m.date,from:m.date,to:m.date,generatedAt:stamp,lastPollAt:stamp,callsToday:1,savedFinals:0,state:'ok',records:[],openliga:[result],openligaStatus:{pl:{checkedAt:stamp,state:'ok'}}};
 const checked=checkFootballBoard(p,m.date,now);assert.equal(checked.openliga[0].providerId,result.providerId);
 assert.throws(()=>checkFootballBoard({...p,openliga:[result,result]},m.date,now));
 const display=footballBoardGames(new Map(),{from:m.date,to:m.date},new Map(),new Map(),new Map([[m.id,result]])).find(x=>x.id===m.id);assert.equal(display.homeScore,1);
});
test('initial fetch only once, cheap round marker polling, cached unchanged group; no paid endpoint',async()=>{
 const calls=[],fetcher=async u=>{calls.push(u);let body=rows;if(u.includes('getlastchangedate'))body='2026-12-27T10:00:00';else if(/\/2026\/\d+$/.test(u))body=rows.filter(x=>x.group.groupOrderID===Number(u.split('/').at(-1)));return new Response(JSON.stringify(body))};
 const first=await collectOpenLiga('pl',null,now,fetcher);assert.equal(calls.length,1);assert.ok(first.rows.length<380);assert.ok(first.rows.find(x=>x.id===m.id)?.status==='final');
 const next=await collectOpenLiga('pl',first,now+3600000,fetcher);assert.equal(calls.length,3);
 const again=await collectOpenLiga('pl',{...next,cursor:0},now+7200000,fetcher);assert.equal(calls.length,4);assert.equal(again.rows.length,next.rows.length);
 await readSportScoreTeam(m,async u=>{assert.equal(new URL(u).searchParams.get('limit'),'30');return new Response('{}')});
});
test('isolated ODbL export contains only the separate source, no SportScore data or analysis',async()=>{
 const storage={get:async key=>key==='openliga-v1:pl'?{source:'OpenLigaDB',license:'ODbL-1.0',key:'pl',rows:[result],checkedAt:stamp,markers:{abc:1},cursor:1}:null};
 const w=new FootballBoard({storage},{FOOTBALL_FREE_PLAN_CONFIRMED:'yes'});
 const res=await w.fetch(new Request('https://internal.invalid/source/openliga/pl.json'));assert.equal(res.status,200);
 const json=await res.json();assert.equal(json.license,'ODbL-1.0');assert.deepEqual(json.rows,[result]);assert.equal(json.markers,undefined);assert.equal(json.records,undefined);
});
