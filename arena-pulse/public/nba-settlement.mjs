// Pure NBA post-game facts and editorial analysis grading. No wagers, transactions or network.
import {normalizeEvent} from './contract.mjs';
const side=v=>v==='home'||v==='away';
const half=v=>Number.isFinite(v)&&Number.isSafeInteger(v*2)&&Math.abs(v)<=1000;
const code=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v);
const time=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
function checkedEvent(raw){
 if(raw?.autoDisplay===true||raw?.settlementAllowed===false)throw Error('UNVERIFIED_NBA_EVENT');
 const e=normalizeEvent(raw);
 if(e.source!=='bdl-nba'||e.demo||e.sport!=='basketball'||e.league!=='NBA')throw Error('UNVERIFIED_NBA_EVENT');
 return e;
}
export function resultFacts(raw){
 const e=checkedEvent(raw);
 if(e.status!=='final'||e.homeScore===e.awayScore||e.updatedAt<e.startAt)return null;
 const total=e.homeScore+e.awayScore,margin=e.homeScore-e.awayScore;
 if(!Number.isSafeInteger(total)||!Number.isSafeInteger(margin))throw Error('INVALID_FINAL_SCORE');
 return Object.freeze({matchId:e.id,winner:margin>0?'home':'away',winnerName:margin>0?e.home:e.away,homeScore:e.homeScore,awayScore:e.awayScore,total,margin:Math.abs(margin),homeMargin:margin,observedAt:e.updatedAt,
  revision:JSON.stringify([e.id,e.homeId,e.awayId,e.startAt,e.homeScore,e.awayScore])});
}
export function normalizeAnalysis(raw){
 if(!raw||!code(raw.id)||typeof raw.matchId!=='string'||!/^bdl-nba:[A-Za-z0-9_-]+$/.test(raw.matchId)||raw.approved!==true||!time(raw.publishedAt))throw Error('INVALID_APPROVED_ANALYSIS');
 const {id,matchId,publishedAt,market}=raw;let rule;
 if(market==='winner'&&side(raw.side))rule={side:raw.side};
 else if(market==='spread'&&side(raw.side)&&half(raw.line))rule={side:raw.side,line:raw.line};
 else if(market==='total'&&['over','under'].includes(raw.direction)&&half(raw.line)&&raw.line>=0)rule={direction:raw.direction,line:raw.line};
 else if(market==='team_total'&&side(raw.side)&&['over','under'].includes(raw.direction)&&half(raw.line)&&raw.line>=0)rule={side:raw.side,direction:raw.direction,line:raw.line};
 else if(market==='margin'&&side(raw.side)&&Number.isSafeInteger(raw.min)&&Number.isSafeInteger(raw.max)&&raw.min>=1&&raw.max>=raw.min)rule={side:raw.side,min:raw.min,max:raw.max};
 else throw Error('INVALID_ANALYSIS_RULE');
 return Object.freeze({id,matchId,publishedAt,market,...rule});
}
const compare=n=>n>0?'hit':n<0?'miss':'push';
export function gradeAnalysis(raw,event){
 const a=normalizeAnalysis(raw);
 if(!event)return {state:'pending',reason:'MATCH_MISSING'};
 const e=checkedEvent(event);
 if(a.matchId!==e.id)throw Error('MATCH_MISMATCH');
 if(a.publishedAt>=e.startAt)return {state:'review',reason:'NOT_PRE_GAME'};
 if(['cancelled','abandoned','postponed','suspended','unknown','delayed'].includes(e.status))return {state:'review',reason:'MATCH_STATUS_REVIEW'};
 if(e.status!=='final')return {state:'pending',reason:'NOT_FINAL'};
 const f=resultFacts(e);
 if(!f)return {state:'review',reason:'INVALID_FINAL'};
 let outcome;
 const selected=a.side==='home'?f.homeScore:f.awayScore,opponent=a.side==='home'?f.awayScore:f.homeScore;
 switch(a.market){
  case'winner':outcome=a.side===f.winner?'hit':'miss';break;
  case'spread':outcome=compare((selected-opponent)*2+a.line*2);break;
  case'total':outcome=compare((f.total-a.line)*(a.direction==='over'?2:-2));break;
  case'team_total':outcome=compare((selected-a.line)*(a.direction==='over'?2:-2));break;
  case'margin':outcome=a.side===f.winner&&f.margin>=a.min&&f.margin<=a.max?'hit':'miss';break;
 }
 return Object.freeze({state:'settled',outcome,matchId:e.id,analysisId:a.id,rule:JSON.stringify(a),resultRevision:f.revision,resultObservedAt:f.observedAt});
}
// Append-only audit ledger. Same result and rule produce no new row; corrections must
// explicitly identify the exact result revision. The returned current list excludes held cases.
export function reconcileSettlements(records,events,prior=[],{reviewedCorrections={}}={}){
 if(!Array.isArray(records)||!Array.isArray(events)||!Array.isArray(prior))throw Error('INVALID_LEDGER_INPUT');
 const eventMap=new Map(),last=new Map(),analysisIds=new Set(),audit=[...prior],current=[],held=[];
 for(const raw of events){const e=checkedEvent(raw);if(eventMap.has(e.id))throw Error('DUPLICATE_EVENT');eventMap.set(e.id,e);}
 for(const p of prior){
  const prev=last.get(p.analysisId);
  if(p.state!=='settled'||!code(p.analysisId)||!['hit','miss','push'].includes(p.outcome)||typeof p.rule!=='string'||typeof p.resultRevision!=='string'||!time(p.resultObservedAt)||p.sequence!==(prev?.sequence??0)+1||(prev&&(prev.rule!==p.rule||prev.resultObservedAt>=p.resultObservedAt||prev.resultRevision===p.resultRevision)))throw Error('INVALID_LEDGER');
  last.set(p.analysisId,p);
 }
 for(const raw of records){
  const a=normalizeAnalysis(raw);if(analysisIds.has(a.id))throw Error('DUPLICATE_ANALYSIS');analysisIds.add(a.id);
  const old=last.get(a.id);if(old&&old.rule!==JSON.stringify(a))throw Error('ANALYSIS_RULE_CHANGED');
  const next=gradeAnalysis(raw,eventMap.get(a.matchId));
  if(next.state!=='settled'){held.push({analysisId:a.id,...next});continue;}
  if(old){
   if(next.resultObservedAt<old.resultObservedAt){held.push({analysisId:a.id,state:'review',reason:'STALE_RESULT'});continue;}
   if(next.resultRevision===old.resultRevision){current.push(old);continue;}
   if(next.resultObservedAt===old.resultObservedAt||!Object.hasOwn(reviewedCorrections,a.id)||reviewedCorrections[a.id]!==next.resultRevision){held.push({analysisId:a.id,state:'review',reason:'CORRECTION_REVIEW_REQUIRED'});continue;}
  }
  const entry=Object.freeze({...next,sequence:(old?.sequence??0)+1});audit.push(entry);current.push(entry);
 }
 if([...last.keys()].some(id=>!analysisIds.has(id)))throw Error('MISSING_PRIOR_ANALYSIS');
 return Object.freeze({audit:Object.freeze(audit),current:Object.freeze(current),held:Object.freeze(held)});
}
export function summarizeSettlements(current){
 const counts={hit:0,miss:0,push:0},ids=new Set();
 for(const entry of current){if(entry.state!=='settled'||!Object.hasOwn(counts,entry.outcome)||ids.has(entry.analysisId))throw Error('INVALID_CURRENT_SETTLEMENT');ids.add(entry.analysisId);counts[entry.outcome]++;}
 const decided=counts.hit+counts.miss;
 return Object.freeze({...counts,decided,winRate:decided?counts.hit/decided:null});
}
