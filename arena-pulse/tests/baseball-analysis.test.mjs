import test from 'node:test';
import assert from 'node:assert/strict';
import {baseballReadiness,mlbArchiveAgreement,cpblArchiveAgreement,validateBaseballRules,prepareBaseballDraft,gradeBaseballRules,baseballOutcomeCandidate} from '../public/baseball-analysis-core.mjs';
import {mlbAnnouncedFixtures} from '../public/mlb-announced.mjs';
import {MLB_SOURCE,baseballDate,baseballLocalTime} from '../public/baseball-source.mjs';
import {baseballSourcePacket} from '../public/baseball-source-data.mjs';
import {cpblSourcePacket} from '../public/baseball-cpbl-source-data.mjs';
import cpblArchive from '../public/cpbl-history-data.mjs';
import cpblMaintained from '../public/cpbl-history-maintained-data.mjs';
import {combineCpblHistory} from '../public/cpbl-history-maintenance.mjs';
import {assertCpblHistory} from '../public/cpbl-history-core.mjs';
import {readFileSync} from 'node:fs';
const now='2026-12-30T12:30:00.000Z';
const packet=games=>({schema:'arena-pulse-mlb-month-v1',month:'2027-03',observedAt:now,coverage:{from:'2027-03-01',to:'2027-03-31',observedAt:now,complete:true,rejected:0},scanning:false,games});
const announcement=mlbAnnouncedFixtures.find(g=>g.startAt);
// Synthetic source row for offline verification only. No fixture is created or published.
const {announcementOnly,announcedDate,announcedTime,...rest}=announcement;
const fixture={...rest,id:'bdl-mlb:999991',observedAt:now,source:MLB_SOURCE};
const readiness=games=>baseballReadiness({now,monthPacket:packet(games)});
test('announcements never become provider fixtures, including a complete but empty scan',()=>{
 const r=readiness([]);assert.equal(r.sourceState,'checked-empty');assert.equal(r.publicationAllowed,false);
 assert.deepEqual(r.summary.MLB,{announced:47,kickoffKnown:41,matched:0,publishable:0});
 assert.deepEqual(r.summary.CPBL,{announced:8,kickoffKnown:0,matched:0,publishable:0});
 assert(r.rows.every(g=>g.providerId===null));
 assert.equal(baseballReadiness({now}).sourceState,'unavailable');
});
test('real source ID candidate must match both teams, exact kickoff and fresh observation; duplicates held',()=>{
 const r=readiness([fixture]);assert.equal(r.summary.MLB.matched,1);assert.equal(r.summary.MLB.publishable,0);
 assert.equal(readiness([fixture,fixture]).sourceState,'invalid');
 const t=new Date(Date.parse(fixture.startAt)+3600000).toISOString();
 for(const bad of [{...fixture,startAt:t,date:baseballDate(t),time:baseballLocalTime(t)},{...fixture,observedAt:'2026-12-28T00:00:00.000Z'},{...fixture,homeId:fixture.awayId,awayId:fixture.homeId}])assert.equal(readiness([bad]).summary.MLB.matched,0);
 assert.throws(()=>prepareBaseballDraft({matchId:announcement.id,title:'測試',body:'測試',rules:[{market:'winner',side:'home'}]},r,now));
 const d=prepareBaseballDraft({matchId:fixture.id,title:'離線測試',body:'測試用公開分析',rules:[{market:'winner',side:'home'}]},r,now);
 assert.equal(d.published,false);assert.equal(d.preparationOnly,true);
});
test('baseball rule parser and full-game grading handle win/loss/push and invalid inputs',()=>{
 const rules=[{market:'winner',side:'home'},{market:'spread',side:'away',line:1.5},{market:'total',direction:'under',line:5},{market:'team_total',side:'home',direction:'over',line:3.5}];
 assert.deepEqual(gradeBaseballRules(rules,3,2),['hit','hit','push','miss']);
 assert.throws(()=>gradeBaseballRules(rules,2,2));assert.throws(()=>validateBaseballRules([...rules,{market:'winner',side:'away'}]));
 assert.throws(()=>validateBaseballRules([{market:'total',direction:'over',line:3.25}]));assert.throws(()=>validateBaseballRules([{market:'winner',side:'home',odds:1.5}]));
});
const final=baseballSourcePacket.games.find(g=>g.status==='final'&&g.inning===9&&g.homeScore!==g.awayScore&&g.awayInnings.length===9&&g.homeInnings.every(Number.isInteger));
const archive=games=>({games});
test('MLB same-source archive checking rejects conflicting, duplicated, live and revised outcomes',()=>{
 assert.equal(mlbArchiveAgreement(archive([final]),archive([structuredClone(final)]),now).length,1);
 for(const altered of [{...final,homeScore:final.homeScore+1},{...final,revision:{}},{...final,status:'in_progress'},{...final,homeInnings:[]},{...final,observedAt:'2027-01-01T00:00:00.000Z'}])assert.equal(mlbArchiveAgreement(archive([final]),archive([altered]),now).length,0);
 assert.equal(mlbArchiveAgreement(archive([final]),archive([final,final]),now).length,0);
});
test('CPBL archive checks existing saved records; conflicting inning score is excluded',()=>{
 const h=combineCpblHistory(assertCpblHistory(cpblArchive),cpblMaintained);
 const a=cpblArchiveAgreement(cpblSourcePacket,h,now);
 assert.equal(h.rows.length,733);assert.equal(a.length,6);
 const g=a[0];const id=g.id.split(':')[1],seq=Number(g.id.split(':')[2]);
 const changed={...h,rows:h.rows.map(r=>r[0]===id&&r[1]===seq?[...r.slice(0,9),[99],r[10]]:r)};
 assert.equal(cpblArchiveAgreement(cpblSourcePacket,changed,now).length,5);
});
test('pre-game identity and complete final support review candidate ONLY, never counted in performance',()=>{
 const match={...final,status:'scheduled',homeScore:null,awayScore:null};
 const draft={matchId:match.id,matchStartAt:match.startAt,directions:[{market:'winner',side:'home'}]};
 const publishedAt=new Date(Date.parse(match.startAt)-3600000).toISOString();
 const input={draft,match,final,agreed:[structuredClone(final)],now,publishedAt};
 const x=baseballOutcomeCandidate(input);assert.equal(x.state,'candidate');assert.equal(x.eligibleForPerformance,false);
 for(const change of [{publishedAt:match.startAt},{match:{...match,status:'final'}},{final:{...final,inning:7}},{agreed:[final,final]},{agreed:[]},{final:{...final,homeScore:final.awayScore}}]){const r=baseballOutcomeCandidate({...input,...change});assert.equal(r.state,'review');assert.equal(r.eligibleForPerformance,false);}
});
test('preview page is read-only, linked from member workspace and noindex',()=>{
 const page=readFileSync(new URL('../public/baseball-analysis.html',import.meta.url),'utf8'),member=readFileSync(new URL('../public/analyst-members.html',import.meta.url),'utf8');
 assert.match(page,/noindex,nofollow,noarchive/);assert.match(page,/棒球發布尚未開放/);assert.doesNotMatch(page,/<form\b/);assert.match(member,/href="\/baseball-analysis.html"/);
});
