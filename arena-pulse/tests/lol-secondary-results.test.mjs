import test from 'node:test';import assert from 'node:assert/strict';
import {withLolFinalResults} from '../public/lol-secondary-results-core.mjs';
import {lolSecondaryResultsSnapshot as realResults} from '../public/lol-secondary-results-data.mjs';
import {lolSeriesSnapshot as primary} from '../public/lol-series-data.mjs';
import {lolMatchDetail} from '../public/lol-match-detail-core.mjs';
import {lolBoardRows} from '../public/scoreboard-core.mjs';
import {seriesBrowseDate,savedSeries} from '../public/lol-series-core.mjs';
const now=Date.parse('2026-12-28T02:00:00+00:00'),url='https://esportsschedule.com/league-of-legends/events/world-championship-2026/';
const link={id:'trix:900269',league:'Worlds',a:'Gen.G Esports',b:'Bilibili Gaming',startUtc:'2026-11-14T19:45:00Z',date:'2026-11-15',time:'03:45',bestOf:5,sourceUrl:'https://trixcity.lol/event/worlds#m900269'};
const r={id:'ess:ad8cdb3e627140464076b623ad8b111b',league:'Worlds',a:'Bilibili Gaming',b:'Gen.G Esports',aScore:3,bScore:1,listedUtc:link.startUtc,sourceDate:'2026-11-14',localDate:link.date,localTime:link.time,observedAt:'2026-12-27T17:00:00Z',sourceUrl:url};
const saved=(rows,state='available')=>({state,results:rows});
const p=record=>({matches:record?[record]:[],archivedFinals:[],archiveStart:'2026-11-01'});
test('reversed result direction; exact same source date pair and score checks archived record without inventing BO',()=>{
 const g={...link,startUtc:null,date:null,time:null,sourceDate:r.sourceDate,status:'final',aScore:1,bScore:3,bestOf:null};
 const m=withLolFinalResults(p(g),saved([r]),now),res=m.matches[0];
 assert.equal(m.secondaryResultCoverage.matched,1);assert.equal(res.aScore,1);assert.equal(res.bScore,3);assert.equal(res.bestOf,null);assert.equal(res.startUtc,null);
 assert.equal(seriesBrowseDate(res).date,r.localDate);assert.equal(res.secondaryFinalEvidence.localTime,'03:45');
 assert.equal(g.secondaryFinalEvidence,undefined);
});
test('conflicting or ambiguous finals never overwrite primary; past elapsed time is not final',()=>{
 const g={...link,status:'final',aScore:3,bScore:2};
 const m=withLolFinalResults(p(g),saved([r]),now);assert.equal(m.secondaryResultCoverage.conflicts,1);assert.equal(m.matches[0].aScore,3);
 const dupe=withLolFinalResults(p(g),saved([r,{...r,id:'ess:00000000000000000000000000000000'}]),now);
 assert.equal(dupe.secondaryResultCoverage.matched,0);assert.equal(dupe.secondaryResultCoverage.conflicts,0);
 const pending={...link,status:'scheduled',aScore:null,bScore:null};
 assert.equal(withLolFinalResults(p(pending),saved([r]),now).matches[0].status,'scheduled');
});
test('persisted exact BO fixture can finalize and survive missing primary and source outage',()=>{
 const g={...link,status:'live',aScore:1,bScore:2,currentGame:4};const data=saved([{...r,link}]);
 let m=withLolFinalResults(p(g),data,now);assert.equal(m.secondaryResultCoverage.fallback,1);assert.equal(m.matches[0].status,'final');assert.equal(m.matches[0].bScore,3);assert.equal(m.matches[0].currentGame,null);
 assert.equal(lolMatchDetail(m,g.id,now).publication,null);
 assert.match(lolBoardRows(m,now)[0].source,/補充完賽/);
 m=withLolFinalResults(p(),saved([{...r,link}],'unavailable'),now);assert.equal(savedSeries(m)[0].id,g.id);
 assert.equal(withLolFinalResults(p({...g,aScore:2}),data,now).matches[0].status,'live');
 assert.equal(withLolFinalResults(p({...g,bestOf:3}),data,now).matches[0].status,'live');
});
test('invalid URL, record clock, winner or nonexistent link is rejected',()=>{
 for(const row of [{...r,sourceUrl:'https://elsewhere.invalid/'},{...r,observedAt:'2026-01-01'},{...r,bScore:3},{...r,localTime:'00:00'}])assert.equal(withLolFinalResults(p({...link,status:'final',aScore:1,bScore:3}),saved([row]),now).secondaryResultCoverage.available,0);
 assert.equal(withLolFinalResults(p(),saved([{...r,link:{...link,bestOf:3}}]),now).matches.length,0);
});
test('moving source snapshot never alters already saved primary final scores',()=>{
 const merged=withLolFinalResults(primary,realResults);
 const all=savedSeries(merged);for(const g of savedSeries(primary))assert.ok(all.some(x=>x.id===g.id&&x.aScore===g.aScore&&x.bScore===g.bScore));
});

test('supplement-only result requires identical event ID, match ID, league, UTC and BO; later primary avoids duplicates',()=>{
 const r2={...r,league:'LCK',sourceUrl:'https://esportsschedule.com/league-of-legends/events/lck-2027-cup/',listedUtc:'2027-01-20T08:00:00Z',sourceDate:'2027-01-20',localDate:'2027-01-20',localTime:'16:00',observedAt:'2027-01-20T13:00:00Z'};
 const g={...link,id:r2.id,league:r2.league,sourceUrl:r2.sourceUrl,startUtc:r2.listedUtc,date:r2.localDate,time:r2.localTime};
 const at=Date.parse('2027-01-21T00:00:00Z'),incoming=saved([{...r2,link:g}]);
 let m=withLolFinalResults(p(),incoming,at);assert.equal(m.matches.length,1);assert.equal(m.matches[0].id,r2.id);assert.equal(m.matches[0].status,'final');assert.equal(m.matches[0].bScore,3);
 assert.equal(withLolFinalResults(p(),saved([{...r2,link:{...g,id:'ess:00000000000000000000000000000000'}}]),at).matches.length,0);
 const primary={...g,id:'trix:100001',sourceUrl:'https://trixcity.lol/event/lck-2027-cup#m100001',status:'final',aScore:1,bScore:3};
 m=withLolFinalResults(p(primary),incoming,at);assert.equal(m.matches.length,1);assert.equal(m.matches[0].id,primary.id);
});

test('quarantined fixture or conflicting result cannot recreate a final; primary final remains intact',()=>{
 const data=saved([{...r,link}]),pending={...link,status:'scheduled',aScore:null,bScore:null};
 const q={...p(pending),secondaryQuarantinedFixtureIds:[r.id]};
 let out=withLolFinalResults(q,data,now);
 assert.equal(out.matches[0].status,'scheduled');assert.equal(out.secondaryResultCoverage.quarantined,1);
 assert.equal(withLolFinalResults({...p(),secondaryQuarantinedFixtureIds:[r.id]},data,now).matches.length,0);
 const final={...link,status:'final',aScore:1,bScore:3};
 out=withLolFinalResults(p(final),{...data,quarantinedResultIds:[r.id]},now);
 assert.deepEqual(out.matches,[final]);assert.equal(out.secondaryResultCoverage.quarantined,1);
});
test('remembered result-link dispute cannot later restore a missing match',()=>{
 const data=saved([{...r,link,linkBlocked:true}]);
 const pending={...link,status:'unconfirmed',aScore:null,bScore:null,lastLiveScore:[2,1]};
 const out=withLolFinalResults(p(pending),data,now);
 assert.equal(out.matches[0].status,'unconfirmed');
 assert.equal(out.secondaryResultCoverage.conflicts,1);
 assert.equal(withLolFinalResults(p(),data,now).matches.length,0);
 const final={...link,status:'final',aScore:1,bScore:3};
 assert.equal(withLolFinalResults(p(final),data,now).secondaryResultCoverage.matched,1);
});


test('preserved unconfirmed supplemental fixture can finalize only with exact persisted BO evidence',()=>{
 const url='https://esportsschedule.com/league-of-legends/events/lck-2027-cup/',at=Date.parse('2027-01-21T00:00:00Z');
 const g={...link,id:r.id,league:'LCK',sourceUrl:url,startUtc:'2027-01-20T08:00:00Z',date:'2027-01-20',time:'16:00',status:'unconfirmed',elapsedSupplement:true,aScore:null,bScore:null};
 const row={...r,league:g.league,sourceUrl:url,listedUtc:g.startUtc,sourceDate:g.date,localDate:g.date,localTime:g.time,observedAt:'2027-01-20T13:00:00Z'};
 assert.equal(withLolFinalResults(p(g),saved([row]),at).matches[0].status,'unconfirmed');
 const m=withLolFinalResults(p(g),saved([{...row,link:g}]),at);
 assert.equal(m.matches.length,1);assert.equal(m.matches[0].status,'final');assert.equal(m.matches[0].bScore,3);
 assert.equal(withLolFinalResults(p(g),saved([{...row,link:{...g,bestOf:3}}]),at).matches[0].status,'unconfirmed');
});
