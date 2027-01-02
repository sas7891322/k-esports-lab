import test from 'node:test';
import assert from 'node:assert/strict';
import {automaticFootball} from '../server/analyst-source-stability.mjs';
import {directSettlement} from '../public/analyst-direct-settlement.mjs';
import {footballSnapshotGames} from '../public/football-snapshot.mjs';
import {sportScoreBinding,sportScoreObservation,FOOTBALL_SLUGS} from '../public/football-sportscore.mjs';
const start='2026-12-29T01:00:00.000Z',end='2026-12-29T04:00:00.000Z',now='2026-12-29T13:00:00.000Z',before='2026-12-28T23:00:00.000Z';
const opt={allowSportScoreConsensus:true};
for(const league of Object.keys(FOOTBALL_SLUGS)){
 test(league+' : exact two-source final; never count a sole or contradictory display result',()=>{
  const real=footballSnapshotGames.find(m=>m.league===league&&m.kickoffChecked&&m.status==='scheduled'&&sportScoreBinding(m.homeId)?.slug&&sportScoreBinding(m.awayId)?.slug);
  assert(real);
  const f={...real,startAt:start,date:'2026-12-29',time:'09:00',observedDate:'2026-12-28',sourceDate:'2026-12-29',status:'scheduled',homeScore:null,awayScore:null,scoreChecked:false};
  const home=sportScoreBinding(f.homeId).slug,away=sportScoreBinding(f.awayId).slug;
  const raw={competition_slug:FOOTBALL_SLUGS[league],home_slug:home,away_slug:away,time:start,url:'/football/match/fixture/abcdef123456/',status:'finished',status_text:'Finished',home_score:2,away_score:1};
  const ss=sportScoreObservation(f,{sport:'football',team:{slug:home},updated:end,matches:[raw]},Date.parse(now));
  assert(ss);
  const x={id:f.id,league,homeId:f.homeId,awayId:f.awayId,startAt:start,homeScore:2,awayScore:1,observedAt:end,status:'final'};
  const data={football:{events:[f],articles:[],ledger:[]}};
  const both={records:[ss],secondary:[x]};
  assert.equal(automaticFootball(data,[both],null,now).confirmed,0);
  assert.equal(automaticFootball(data,[{records:[ss]}],null,now,opt).confirmed,0);
  assert.equal(automaticFootball(data,[{records:[ss]},{records:[ss]}],null,now,opt).confirmed,0);
  const result=automaticFootball(data,[both],null,now,opt);
  assert.equal(result.confirmed,1);
  assert.deepEqual(result.data.football.events[0].verifiedFeed.sources,['openfootball','sportscore']);
  const snapshot=Object.fromEntries(['id','league','home','away','date','startAt','status'].map(k=>[k,f[k]]));
  const r=directSettlement({sport:'football',author:'editorial-desk',draft:{matchId:f.id,direction:'home'},snapshot,publishedAt:before,now,group:result.data.football});
  assert.deepEqual(r.states,['hit']);
  for(const bad of [{...ss,awayScore:2},{...ss,homeSlug:away},{...ss,startAt:end},{...ss,observedAt:'2026-12-29T15:00:00.000Z'}]){
   assert.equal(automaticFootball(data,[{records:[bad],secondary:[x]}],null,now,opt).confirmed,0);
  }
  assert.equal(automaticFootball(data,[{...both,holds:[{id:f.id}]}],null,now,opt).confirmed,0);
  assert.equal(automaticFootball(data,[both],[{...x,homeScore:3}],now,opt).confirmed,0);
 });
}

// Live Worker board observed 2027-01-02 23:00 Taiwan time; replay only.
// Both score sources returned 3:1 with the same verified kickoff.
test('actual Leeds vs Everton final replay (SportScore and OpenLigaDB, no OpenFootball final)',()=>{
 const f=footballSnapshotGames.find(x=>x.id==='of-2026-27-en-LEE-EVE');
 assert(f?.kickoffChecked);
 const actualNow='2027-01-02T15:00:11.348Z';
 const ss={id:f.id,providerId:'x7lm7phjdez3m2w',homeSlug:'leeds-united',awaySlug:'everton',competition:'english-premier-league',startAt:'2027-01-01T20:00:00.000Z',date:'2027-01-02',time:'04:00',status:'final',homeScore:3,awayScore:1,progress:null,observedAt:'2027-01-01T21:55:04.791Z'};
 const ol={id:f.id,league:'英超',homeId:'football-pl-2',awayId:'football-pl-11',startAt:ss.startAt,status:'final',homeScore:3,awayScore:1,observedAt:'2027-01-02T01:56:04.466Z',revision:null};
 const data={football:{events:[f],articles:[],ledger:[]}};
 const packet={records:[ss],openliga:[ol],secondary:[]};
 assert.equal(automaticFootball(data,[packet],null,actualNow).confirmed,0);
 const r=automaticFootball(data,[packet],null,actualNow,opt);
 assert.equal(r.confirmed,1);
 assert.deepEqual(r.data.football.events[0].verifiedFeed.sources,['openligadb','sportscore']);
 assert.equal(r.data.football.events[0].homeScore,3);
 assert.equal(r.data.football.events[0].awayScore,1);
});
