import test from 'node:test';import assert from 'node:assert/strict';
import {nbaSnapshot} from '../public/nba-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {validateHistory} from '../public/nba-archive.mjs';
import {resultFacts,gradeAnalysis,reconcileSettlements,summarizeSettlements} from '../public/nba-settlement.mjs';
import {nbaPerformance} from '../public/model.mjs';
import {reviewedPerformance} from '../public/settlement-review-core.mjs';
import {publishedArticles,approvedAnalyses,settlementAudit,settlementReviewLog} from '../public/analysis-data.mjs';
const event=validateHistory([nbaSnapshot])[0].events[0];
const record={id:'offline-test',matchId:event.id,publishedAt:'2026-12-23T15:00:00.000Z',approved:true,market:'winner',side:'home'};
const make=(market,rule)=>({...record,market,...rule});
test('verified final facts match original scores, total and winner',()=>{
 const f=resultFacts(event);assert.equal(f.winnerName,'亞特蘭大老鷹');assert.equal(f.total,231);assert.equal(f.margin,27);assert.equal(f.winner,'home');
 assert.ok(validateHistory(nbaHistory).flatMap(s=>s.events).filter(e=>e.status==='final').every(e=>resultFacts(e)));
});
test('five editorial categories and exact half point boundaries, no cash',()=>{
 for(const [r,outcome] of [
  [make('winner',{side:'home'}),'hit'],[make('winner',{side:'away'}),'miss'],
  [make('spread',{side:'home',line:-27}),'push'],[make('spread',{side:'away',line:27.5}),'hit'],
  [make('total',{direction:'over',line:231}),'push'],[make('total',{direction:'under',line:231.5}),'hit'],
  [make('team_total',{side:'away',direction:'over',line:102.5}),'miss'],
  [make('margin',{side:'home',min:27,max:30}),'hit'],[make('margin',{side:'away',min:27,max:30}),'miss']
 ])assert.equal(gradeAnalysis(r,event).outcome,outcome);
 assert.throws(()=>gradeAnalysis(make('spread',{side:'home',line:-2.25}),event),/INVALID_ANALYSIS_RULE/);
});
test('missing event, not started, live, postponed, cancelled and tied final cannot settle',()=>{
 assert.equal(gradeAnalysis(record,null).state,'pending');
 for(const status of ['scheduled','live'])assert.equal(gradeAnalysis(record,{...event,status}).state,'pending');
 for(const status of ['postponed','cancelled','abandoned','unknown'])assert.equal(gradeAnalysis(record,{...event,status}).state,'review');
 assert.equal(gradeAnalysis(record,{...event,homeScore:102}).state,'review');
 assert.throws(()=>gradeAnalysis(record,{...event,demo:true}),/UNVERIFIED_NBA_EVENT/);
 assert.equal(gradeAnalysis({...record,publishedAt:event.startAt},event).reason,'NOT_PRE_GAME');
 assert.throws(()=>gradeAnalysis({...record,approved:false},event),/INVALID_APPROVED_ANALYSIS/);
});
test('same score refreshed or rerun is idempotent; duplicate IDs and modified historical rule blocked',()=>{
 const first=reconcileSettlements([record],[event]);assert.equal(first.audit.length,1);
 const next=reconcileSettlements([record],[{...event,updatedAt:'2026-12-25T00:00:00.000Z'}],first.audit);
 assert.deepEqual(next.audit,first.audit);assert.equal(next.current.length,1);
 assert.throws(()=>reconcileSettlements([record,record],[event]),/DUPLICATE_ANALYSIS/);
 assert.throws(()=>reconcileSettlements([{...record,side:'away'}],[event],first.audit),/ANALYSIS_RULE_CHANGED/);
 assert.throws(()=>reconcileSettlements([],[event],first.audit),/MISSING_PRIOR_ANALYSIS/);
});
test('score correction held until exact revision approved, audit retained and only latest counted',()=>{
 const first=reconcileSettlements([record],[event]);const corrected={...event,homeScore:100,updatedAt:'2026-12-25T00:00:00.000Z'};
 const held=reconcileSettlements([record],[corrected],first.audit);assert.equal(held.current.length,0);assert.equal(held.audit.length,1);assert.equal(held.held[0].reason,'CORRECTION_REVIEW_REQUIRED');
 const revised=reconcileSettlements([record],[corrected],first.audit,{reviewedCorrections:{[record.id]:resultFacts(corrected).revision}});
 assert.equal(revised.audit.length,2);assert.equal(revised.current[0].outcome,'miss');assert.equal(revised.current[0].sequence,2);assert.equal(first.audit[0].outcome,'hit');assert.equal(summarizeSettlements(revised.current).winRate,0);
});
test('performance denominator excludes pushes, no approved analyses means null win rate',()=>{
 const push=gradeAnalysis(make('spread',{side:'home',line:-27}),event);
 assert.equal(summarizeSettlements([push]).winRate,null);
 const actual=reviewedPerformance(publishedArticles,validateHistory(nbaHistory).flatMap(s=>s.events),settlementAudit,settlementReviewLog);
 const p=nbaPerformance();assert.equal(p.error,false);assert.equal(p.approved,approvedAnalyses.length);assert.equal(p.settled,actual.current.length);assert.deepEqual(p.summary,summarizeSettlements(actual.current));assert.equal(p.ready+p.waiting,p.matches);
});
