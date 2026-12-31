import test from 'node:test';
import assert from 'node:assert/strict';
import {scoreboardState,scoreboardHref,nbaBoardRow,footballBoardRow,baseballBoardRow,lolBoardRows,visibleRows} from '../public/scoreboard-core.mjs';
import {applyNbaBoardRead} from '../public/nba-rapid-feed.mjs';
import {cardMarkup,scoreboardMarkup} from '../public/scoreboard-ui.mjs';
import {selectMatches} from '../public/model.mjs';
import {footballDisplayGames} from '../public/football-snapshot.mjs';
import {baseballSourcePacket} from '../public/baseball-source-data.mjs';
import {cpblSourcePacket} from '../public/baseball-cpbl-source-data.mjs';
import {cpblAnnouncedFixtures,withCpblAnnouncements} from '../public/cpbl-announced.mjs';
import {mlbAnnouncedFixtures,withMlbAnnouncements,mlbTimePending} from '../public/mlb-announced.mjs';
import {createScoreboardData} from '../public/scoreboard-data.mjs';
import {lolSeriesSnapshot} from '../public/lol-series-data.mjs';
const now=Date.parse('2026-12-27T13:20:00Z');
test('shared navigation keeps Taiwan date, rejects invalid values, and safely changes sport',()=>{
 const s=scoreboardState('#home?sport=football&date=2026-12-27&league=英超&status=live');
 assert.equal(s.league,'英超');assert.deepEqual(scoreboardState(scoreboardHref(s)),s);
 const changed=scoreboardState(scoreboardHref({...s,sport:'lol'}));assert.equal(changed.date,s.date);assert.equal(changed.league,'all');
 assert.deepEqual(scoreboardState('#home?sport=invalid&date=2026-02-30&league=x&status=invalid','2026-12-27'),{sport:'all',date:'2026-12-27',league:'all',status:'all'});
 assert.match(scoreboardMarkup(s,'2026-12-27'),/台灣時間 UTC\+8/);
});
test('real NBA, football, baseball and LoL use the same scoreboard card, no mock fixtures',()=>{
 const nba=selectMatches({sport:'basketball',date:'2026-12-26'}).map(m=>nbaBoardRow(m,now));assert.ok(nba.length);
 const football=footballBoardRow(footballDisplayGames.find(m=>m.time&&m.homeScore!==null),now);
 const mlb=baseballBoardRow(baseballSourcePacket.games[0],now),cpbl=baseballBoardRow(cpblSourcePacket.games[0],now);
 const lol=lolBoardRows(lolSeriesSnapshot,now).find(r=>r.date==='2027-01-16');
 for(const row of [nba[0],football,mlb,cpbl,lol]){const html=cardMarkup(row);assert.match(html,/sb-team/);assert.match(html,/sb-score/);assert.match(html,/sb-clock/);assert.match(html,/sb-progress/);assert.match(html,/sb-source/);}
 assert.deepEqual(lol.scores,[null,null]);assert.equal(mlb.kind,'final');assert.equal(cpbl.kind,'final');assert.match(cpbl.progress,/逐局加總/);
 assert.equal(nbaBoardRow({...selectMatches({sport:'basketball',date:'2026-12-26'})[0],demo:true}),null);
});
test('stale NBA and MLB are not live; absent period time is not invented',()=>{
 const m=selectMatches({sport:'basketball',date:'2026-12-26'})[0],live={...m,status:'live',stage:'第 2 節 · 02:41',updatedAt:new Date(now).toISOString(),homeScore:36,awayScore:23};
 assert.equal(nbaBoardRow(live,now).clock,'02:41');assert.match(nbaBoardRow(live,now).progress,/第 2 節/);
 assert.equal(nbaBoardRow(live,now+120000).kind,'pending');assert.match(nbaBoardRow(live,now+120000).progress,/待更新/);
 assert.equal(nbaBoardRow({...live,stage:'第 2 節 · 時間未提供'},now).clock,'時間未提供');
 const g={...baseballSourcePacket.games[0],status:'in_progress',inning:5,half:null,observedAt:new Date(now).toISOString()};
 assert.equal(baseballBoardRow(g,now).clock,'第 5 局');assert.equal(baseballBoardRow(g,now+400000).kind,'pending');assert.match(baseballBoardRow(g,now).progress,/上下半局未提供/);
});
test('source-only dates do not enter Taiwan date counts; independently matched LoL final appears once',()=>{
 const rows=lolBoardRows(lolSeriesSnapshot,now);const first=rows.find(r=>!r.exact);assert.ok(first);
 const s={sport:'lol',date:first.date,league:'all',status:'all'};
 assert.ok(!visibleRows(rows,s).some(r=>r.id===first.id));assert.ok(visibleRows(rows,s,{uncertain:true}).some(r=>r.id===first.id));
 const verified=rows.filter(r=>r.id==='trix:900269');assert.equal(verified.length,1);assert.equal(verified[0].date,'2026-11-15');assert.deepEqual(verified[0].scores,[1,3]);
 assert.ok(rows.filter(r=>r.kind==='live').length===0,'daily LoL source must not be promoted to live');
});

test('compact scoreboard retains pending and league filters, source and date details',()=>{
 const s=scoreboardState('#home?sport=football&date=2026-12-27&league=英超&status=pending');
 const html=scoreboardMarkup(s,'2026-12-27');
 assert.match(html,/sb-more-filters" data-active="true"/);
 assert.match(html,/待更新／異動/);
 assert.match(html,/id="sb-league"/);
 assert.match(html,/sb-date-panel/);
 assert.match(html,/比分與時間為來源取樣，不自行倒數/);
 const match=selectMatches({sport:'basketball',date:'2026-12-26'})[0];
 const card=cardMarkup(nbaBoardRow(match,now));
 assert.match(card,/<\/a><details class="sb-card-info"/);
 assert.match(card,/來源與更新時間/);
 assert.match(card,/BALLDONTLIE/);
});

test('NBA rapid rejection does not block a valid backup; status uses accepted packet only',()=>{
 const rapid={observedAt:'2026-12-26T00:00:00.000Z'},backup={observedAt:'2026-12-27T00:00:00.000Z'};
 const seen=[];
 const r=applyNbaBoardRead({packet:rapid,fallbackPacket:backup},p=>{seen.push(p);if(p===rapid)throw Error('STALE_SNAPSHOT');return true});
 assert.deepEqual(seen,[rapid,backup]);assert.equal(r.accepted,backup);assert.equal(r.changed,true);assert.equal(r.usedBackup,true);assert.equal(r.primaryRejected,true);
 const safe=applyNbaBoardRead({packet:backup,fallbackPacket:rapid},p=>{assert.equal(p,backup);return false});
 assert.equal(safe.accepted,backup);assert.equal(safe.changed,false);
 const offline=applyNbaBoardRead({packet:rapid,fallbackPacket:backup},()=>{throw Error('unavailable')});assert.equal(offline.accepted,null);assert.equal(offline.changed,false);
});

test('CPBL announced dates render without invented times or scores and actual feed overrides exact matchup',()=>{
 assert.equal(cpblAnnouncedFixtures.length,8);
 assert.equal(cpblAnnouncedFixtures.filter(g=>g.date==='2027-03-28').length,3);
 const announced=cpblAnnouncedFixtures[0],row=baseballBoardRow(announced,now);
 assert.equal(row.kind,'scheduled');assert.equal(row.exact,true);assert.equal(row.time,null);assert.deepEqual(row.scores,[null,null]);assert.equal(row.clock,'時間待公布');
 assert.ok(!cardMarkup(row).includes('00:00'));
 assert.equal(baseballBoardRow(announced,Date.parse('2027-03-28T12:00:00Z')).kind,'pending');
 const actual={...announced,id:'actual-provider-only',announcementOnly:false,status:'final',homeScore:4,awayScore:3};
 const merged=withCpblAnnouncements([actual],'2027-03-28');
 assert.equal(merged.length,8);assert.ok(merged.some(g=>g.id===actual.id));assert.ok(!merged.some(g=>g.id===announced.id));
 const s={sport:'baseball',date:'2027-03-27',league:'CPBL',status:'scheduled'};
 assert.equal(visibleRows([row],s).length,1);
});

test('verified MLB opening matchups use Taiwan time only when explicitly published',()=>{
 assert.equal(mlbAnnouncedFixtures.length,47);
 const fixed=withMlbAnnouncements([],now),pending=mlbTimePending([],now);
 assert.equal(fixed.length,41);assert.equal(pending.length,6);
 assert.equal(fixed.filter(g=>g.date==='2027-03-25').length,1);
 assert.equal(fixed.filter(g=>g.date==='2027-03-26').length,12);
 assert.equal(fixed.filter(g=>g.date==='2027-03-27').length,5);
 assert.equal(fixed.filter(g=>g.date==='2027-03-28').length,13);
 assert.equal(fixed.filter(g=>g.date==='2027-03-29').length,10);
 assert.equal(new Set(mlbAnnouncedFixtures.map(g=>g.id)).size,47);
 assert.equal(new Set(mlbAnnouncedFixtures.filter(g=>g.announcedDate==='2027-03-27').flatMap(g=>[g.homeId,g.awayId])).size,30);
 assert.ok(mlbAnnouncedFixtures.every(g=>g.homeScore===null&&g.awayScore===null&&g.inning===null));
 assert.ok(pending.every(g=>g.date===null&&g.time===null&&g.startAt===null&&baseballBoardRow(g,now)===null));
 const first=fixed[0],row=baseballBoardRow(first,now);
 assert.equal(first.startAt,'2027-03-25T00:10:00.000Z');assert.equal(row.clock,'08:10');
 assert.equal(row.league,'MLB');assert.deepEqual(row.scores,[null,null]);assert.match(row.progress,/開幕週公告/);
 assert.equal(baseballBoardRow(first,Date.parse(first.startAt)+1).kind,'pending');
 assert.equal(withMlbAnnouncements([],Date.parse(first.startAt)+1)[0].status,'unknown');
 const board=createScoreboardData();
 assert.equal(board.rows({sport:'baseball',date:'2027-03-26'},now).filter(g=>g.league==='MLB').length,12);
});
test('real MLB feed replaces announcement by Eastern day, home/away and season, never by guessed time',()=>{
 const first=mlbAnnouncedFixtures[0];
 const actual={...first,id:'bdl-mlb:99999',announcementOnly:false,source:'BALLDONTLIE MLB',startAt:'2027-03-25T01:10:00Z',date:'2027-03-25',time:'09:10'};
 const merged=withMlbAnnouncements([actual],now);
 assert.equal(merged.length,41);assert.ok(!merged.some(x=>x.id===first.id));
 const nextDay={...actual,startAt:'2027-03-26T01:10:00Z',date:'2027-03-26'};
 assert.equal(withMlbAnnouncements([nextDay],now).length,42);
 const pending=mlbTimePending([],now)[0],resolved={...pending,announcementOnly:false,id:'bdl-mlb:99998',startAt:'2027-03-25T20:15:00Z',date:'2027-03-26',time:'04:15'};
 assert.equal(mlbTimePending([resolved],now).length,5);
 assert.ok(!withMlbAnnouncements([],now).some(x=>x.id===pending.id));
});


test('live filter retains last confirmed live games without promoting stale scores to live',()=>{
 const m=selectMatches({sport:'basketball',date:'2026-12-26'})[0],live={...m,status:'live',stage:'第 2 節 · 02:41',updatedAt:new Date(now).toISOString(),homeScore:36,awayScore:23};
 const row=nbaBoardRow(live,now+120000),scheduled=nbaBoardRow({...m,status:'scheduled',homeScore:null,awayScore:null},now+120000);
 const s={sport:'basketball',date:m.date,league:'all',status:'live'};
 assert.equal(row.kind,'pending');assert.equal(row.lastLive,true);assert.equal(visibleRows([row,scheduled],s).length,1);assert.match(cardMarkup(row),/待更新/);assert.doesNotMatch(cardMarkup(row),/sb-clock live/);
});
