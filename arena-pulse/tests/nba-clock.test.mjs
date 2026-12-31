import test from 'node:test';
import assert from 'node:assert/strict';
import {readGameClock,gamePeriod,summarizeClockRows,invalidClockShape} from '../core/nba-clock.mjs';
import {collectAuto} from '../core/nba-auto-client.mjs';
import {normalizeGame} from '../core/nba-season-client.mjs';
import {checkFeed,createFeed} from '../public/nba-feed-core.mjs';
const now=Date.parse('2026-12-27T02:00:00Z'),at=new Date(now).toISOString();
const game=(time,extra={})=>({id:123,date:'2026-12-27',season:2026,datetime:'2026-12-27T01:00:00Z',home_team:{id:1,full_name:'Boston Celtics'},visitor_team:{id:2,full_name:'Atlanta Hawks'},home_team_score:18,visitor_team_score:16,status:'1st Qtr',period:1,time,postseason:false,...extra});
test('explicit clock formats preserve source precision with no inference',()=>{
 for(const [input,remaining,seconds,kind] of [[' 4:45 ','4:45',285,'colon'],['02:00','02:00',120,'colon'],['0:00','0:00',0,'colon'],['53.4','0:53.4',53.4,'decimalSeconds'],['PT9M24.00S','9:24.00',564,'duration'],['PT12M','12:00',720,'duration'],['PT0.5S','0:00.5',.5,'duration'],['Q1 4:45','4:45',285,'periodClock'],['4:45 - 1st','4:45',285,'periodClock'],['1st Quarter: 4:45','4:45',285,'periodClock'],['4:5','4:05',245,'colon'],['04:45.123','4:45.12',285.123,'colon']]){
  assert.deepEqual(readGameClock(game(input),'live'),{remaining,seconds,kind});
 }
});
test('missing, blank, unsupported and untrusted or out-of-range values remain absent',()=>{
 for(const [value,kind] of [[undefined,'missing'],[null,'missing'],['  ','blank'],['Final','invalidFormat'],['7:00 pm ET','invalidFormat'],[53,'invalidFormat'],['12:60','invalidFormat'],['13:00','outOfRange'],['PT1H','invalidFormat'],['PT13M','outOfRange'],['60.0','outOfRange'],['3:00abc','invalidFormat'],['PT','invalidFormat'],['4:45 - 2nd','invalidFormat'],['4:45 pm','invalidFormat'],['Q1','invalidFormat']]){
  assert.deepEqual(readGameClock(game(value),'live'),{remaining:null,seconds:null,kind});
 }
 assert.equal(readGameClock(game('5:00',{period:5}),'live').seconds,300);
 assert.equal(readGameClock(game('5:00.01',{period:5}),'live').kind,'outOfRange');
 assert.equal(readGameClock(game('1:00',{period:0}),'live').kind,'invalidPeriod');
 assert.equal(gamePeriod('1'),null);
 assert.equal(readGameClock(game('0:00',{status:'Halftime',period:2}),'live').kind,'halftime');
 assert.equal(readGameClock(game('2:00'),'final').kind,'notLive');
});
test('one existing response fixes scoreboard and archive clock together and aggregates no raw values',async()=>{
 let requests=0;const rows=[game('PT4M45S'),game('53.4',{id:124}),game(null,{id:125}),game('unlikely-private-untrusted-value',{id:126}),game('',{id:127}),game('12:00',{id:128,status:'Halftime',period:2})];
 const packet=await collectAuto({key:'fixture-key',confirmedFree:true,includeSeasonRows:true,clock:()=>now,fetcher:async()=>{requests++;return new Response(JSON.stringify({data:rows,meta:{per_page:100,next_cursor:null}}))}});
 assert.equal(requests,1);
 const actual=packet.snapshots.flatMap(s=>s.events);
 assert.equal(actual.find(g=>g.externalId==='123').stage,'第 1 節 · 4:45');
 assert.equal(actual.find(g=>g.externalId==='124').stage,'第 1 節 · 0:53.4');
 assert.equal(actual.find(g=>g.externalId==='125').stage,'第 1 節 · 時間未提供');
 assert.equal(actual.find(g=>g.externalId==='128').stage,'中場休息');
 assert.equal(packet.seasonRows.find(g=>g.id===123).clock,'4:45');
 assert.equal(packet.seasonRows.find(g=>g.id===128).clock,null);
 assert.equal(packet.clockHealth.live,6);
 assert.equal(packet.clockHealth.withClock,2);
 assert.equal(packet.clockHealth.counts.duration,1);
 assert.equal(packet.clockHealth.counts.decimalSeconds,1);
 assert.equal(packet.clockHealth.counts.missing,1);
 assert.equal(packet.clockHealth.counts.invalidFormat,1);
 assert.equal(packet.clockHealth.invalidShapes.otherString,1);
 assert.equal(packet.clockHealth.counts.blank,1);
 assert.equal(packet.clockHealth.counts.halftime,1);
 assert.ok(!JSON.stringify(packet.clockHealth).includes('unlikely-private-untrusted-value'));
 assert.ok(!JSON.stringify(packet).includes('fixture-key'));
 assert.doesNotThrow(()=>checkFeed(createFeed(packet.snapshots),{now}));
 assert.equal(normalizeGame(game('PT5M30S'),2026,at).clock,'5:30');
});

test('only fixed invalid shape labels, no raw values or period mismatch accepted',()=>{
 for(const [input,shape] of [[42,'numericValue'],[{},'otherType'],['42','integerString'],['1st Qtr','periodOnly'],['TBD','sentinel'],['5:00 XYZ','explicitClockText'],['99:00:00','colonLike'],['PT1H','durationLike'],['do-not-publish-raw','otherString']])assert.equal(invalidClockShape(input),shape);
 assert.equal(readGameClock(game('2OT 1:15',{period:6}),'live').remaining,'1:15');
 assert.equal(readGameClock(game('2OT 1:15',{period:5}),'live').remaining,null);
 assert.equal(readGameClock(game('12:00.001'),'live').remaining,null);
});
