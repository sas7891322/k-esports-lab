import test from 'node:test';
import assert from 'node:assert/strict';
import {lolMatchDetail,lolMatchHref,lolMatchListHref,validLolMatchId} from '../public/lol-match-detail-core.mjs';
import {lolSeriesSnapshot as packet} from '../public/lol-series-data.mjs';
import {lolBoardRows} from '../public/scoreboard-core.mjs';
const fixture=packet.matches.find(g=>g.status==='scheduled'&&g.id==='trix:910001')??packet.matches.find(g=>g.status==='scheduled');
test('actual upcoming match selected by exact id; Taiwan date/time and BO, no fabricated score or current game',()=>{
 assert.ok(fixture);
 const now=Date.parse(fixture.startUtc)-60000,d=lolMatchDetail(packet,fixture.id,now);
 assert.equal(d.game,fixture);assert.equal(d.date,fixture.date);assert.equal(d.time,fixture.time);assert.equal(d.bestOf,fixture.bestOf);
 assert.equal(d.completedGames,null);assert.equal(d.winner,null);assert.equal(d.game.aScore,null);
 assert.match(d.progress,/未開賽/);
 const late=lolMatchDetail(packet,fixture.id,Date.parse(fixture.startUtc)+60000);
 assert.equal(late.state,'unknown');assert.equal(late.completedGames,null);
});
test('real archived final detail resolves independent match only once and includes winner and complete series wins',()=>{
 const d=lolMatchDetail(packet,'trix:900269');
 assert.ok(d);assert.equal(d.state,'final');assert.equal(d.date,'2026-11-15');assert.equal(d.bestOf,5);
 assert.equal(d.completedGames,4);assert.equal(d.winner,'Bilibili Gaming');assert.ok(d.check);
 const same=lolMatchDetail(packet,'worlds-2026-final');
 assert.equal(same.game.id,d.game.id);
 const fallback=lolMatchDetail({matches:[],archivedFinals:[]},'worlds-2026-final');
 assert.equal(fallback.winner,'Bilibili Gaming');assert.equal(fallback.date,'2026-11-15');
});
test('source-only archive dates are not converted to Taipei; invalid and unknown IDs do not select substitutes',()=>{
 const g={id:'trix:1',league:'LCK',a:'A',b:'B',sourceDate:'2027-01-01',date:null,status:'final',aScore:2,bScore:0};
 const p={matches:[],archivedFinals:[g]},d=lolMatchDetail(p,g.id);
 assert.equal(d.date,null);assert.equal(d.sourceDate,g.sourceDate);assert.equal(d.time,null);assert.equal(d.winner,'A');
 assert.match(lolMatchListHref(d,{date:'2027-01-01'}),/mode=saved/);assert.doesNotMatch(lolMatchListHref(d,{date:'2027-01-01'}),/date=/);
 for(const id of [null,'trix:','trix:9999999999999','https://example.com','<script>','trix:999999'])assert.equal(lolMatchDetail(p,id),null);
 assert.equal(validLolMatchId('trix:1'),true);
});
test('live detail uses only supplied completed wins; stale or unconfirmed state never suggests active game',()=>{
 const g={...fixture,status:'live',aScore:1,bScore:0,currentGame:null,sourcePublishedAt:'2027-01-15T15:00:00Z'};
 const p={matches:[g],archivedFinals:[]};
 let d=lolMatchDetail(p,g.id,Date.parse('2027-01-15T15:01:00Z'));assert.equal(d.completedGames,1);assert.equal(d.winner,null);assert.match(d.progress,/第 2 局待確認/);
 d=lolMatchDetail(p,g.id,Date.parse('2027-01-15T15:06:00Z'));assert.equal(d.completedGames,null);assert.match(d.progress,/目前局數待更新/);
});
test('links preserve validated date, mode and league without trusting arbitrary input or duplicating match',()=>{
 const d=lolMatchDetail(packet,fixture.id,Date.parse(fixture.startUtc)-1);
 const href=lolMatchHref(fixture.id,{date:fixture.date,league:fixture.league,mode:'future'});
 const u=new URL(href,'https://arena-pulse-omega.vercel.app');assert.equal(u.searchParams.get('match'),fixture.id);assert.equal(u.searchParams.get('date'),fixture.date);
 const back=new URL(lolMatchListHref(d,{date:fixture.date,league:fixture.league,mode:'future'}),u.origin);
 assert.equal(back.searchParams.get('match'),null);assert.equal(back.searchParams.get('mode'),'future');assert.equal(back.searchParams.get('date'),fixture.date);
 assert.equal(lolMatchHref('bad',{league:'bad'}),'/lol-schedule.html');
 assert.doesNotMatch(lolMatchHref(fixture.id,{mode:'fake',league:'evil',date:'2027-02-30'}),/fake|evil|2027-02-30/);
 const row=lolBoardRows(packet,Date.parse(fixture.startUtc)-1).find(r=>r.id===fixture.id);
 assert.equal(new URL(row.href,u.origin).searchParams.get('match'),fixture.id);
});
