// Display-only reconciliation. No analysis, settlement, official-status promotion, or raw source data.
import {convertLocal} from './openfootball-time.mjs';
import {sportScoreDisplay,mergeSportScore} from './football-sportscore.mjs';
import {openLigaCompatible} from './football-openliga.mjs';
const zones={'英超':'Europe/London','西甲':'Europe/Madrid','德甲':'Europe/Berlin','義甲':'Europe/Rome','法甲':'Europe/Paris'};
const validDate=d=>typeof d==='string'&&/^202[67]-\d\d-\d\d$/.test(d)&&d>='2026-08-01'&&d<='2027-06-30'&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const stamp=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const score=v=>Number.isInteger(v)&&v>=0&&v<=99;
export function secondaryFromRow(row,observedAt,commit){
 if(!row)return null;
 return {id:row[0],league:row[1],homeId:row[7],awayId:row[8],localDate:row[3],localTime:row[4],date:row[5]??row[3],time:row[6],startAt:row[5]&&row[6]?new Date(row[5]+'T'+row[6]+':00+08:00').toISOString():null,homeScore:row[9]?.[0]??null,awayScore:row[9]?.[1]??null,observedAt,commit};
}
export function validateFootballSecondary(m,o,now=Date.now()){
 if(!m||!o||m.id!==o.id||m.league!==o.league||m.homeId!==o.homeId||m.awayId!==o.awayId||!validDate(o.localDate)||!stamp(o.observedAt)||Date.parse(o.observedAt)>now+120000||! /^[0-9a-f]{40}$/.test(o.commit??''))return null;
 let t;try{t=o.localTime===null?null:convertLocal(o.localDate,o.localTime,zones[m.league])}catch{return null}
 if(o.date!==(t?.taipeiDate??o.localDate)||o.time!==(t?.taipeiTime??null)||o.startAt!==(t?new Date(t.taipeiDate+'T'+t.taipeiTime+':00+08:00').toISOString():null))return null;
 if(!(o.homeScore===null&&o.awayScore===null)&&(!score(o.homeScore)||!score(o.awayScore)||o.startAt&&Date.parse(o.startAt)>Date.parse(o.observedAt)+120000))return null;
 return {id:o.id,league:o.league,homeId:o.homeId,awayId:o.awayId,localDate:o.localDate,localTime:o.localTime,date:o.date,time:o.time,startAt:o.startAt,homeScore:o.homeScore,awayScore:o.awayScore,observedAt:o.observedAt,commit:o.commit};
}
const sameKick=(a,b)=>!!a&&!!b&&!!a.startAt&&!!b.startAt&&Date.parse(a.startAt)===Date.parse(b.startAt);
const sameScore=(a,b)=>a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
const scored=m=>m&&Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore);
export function decideFootballObservation(m,previous,evidence,secondary,priorHold){
 if(!evidence)return {record:previous??null,hold:priorHold??null};
 const {candidate,exact}=evidence;
 if(previous?.status==='final'){
  if(candidate.providerId===previous.providerId&&candidate.status==='final'&&!sameScore(previous,candidate)){
   return {record:previous,hold:{kind:'score-conflict',id:m.id,candidate,firstSeen:candidate.observedAt}};
  }
  return {record:previous,hold:priorHold??null};
 }
 if(previous&&previous.providerId!==candidate.providerId)return {record:previous,hold:{kind:'identity-conflict',id:m.id,candidate,firstSeen:candidate.observedAt}};
 // An accepted, moved meeting can continue receiving the exact same provider identity and kickoff.
 if(previous?.scheduleProof&&sameKick(previous,candidate))return {record:mergeSportScore(previous,{...candidate,scheduleProof:previous.scheduleProof}),hold:null};
 if(exact&&(!previous||sameKick(previous,candidate)))return {record:mergeSportScore(previous,candidate),hold:null};
 // If the independent dated schedule agrees, update even an initially unbound fixture.
 // Never silently move a match that already had a live or official final result.
 const mayMove=!m.scoreChecked&&previous?.status!=='live'&&candidate.status!=='cancelled'&&candidate.status!=='abandoned';
 const dual=mayMove&&sameKick(secondary,candidate);
 const repeated=mayMove&&previous?.providerId===candidate.providerId&&priorHold?.kind==='schedule-change'&&priorHold.candidate.providerId===candidate.providerId&&sameKick(priorHold.candidate,candidate)&&Date.parse(candidate.observedAt)-Date.parse(priorHold.firstSeen)>=60000&&candidate.status!=='final';
 if(dual||repeated)return {record:mergeSportScore(previous,{...candidate,scheduleProof:dual?'dual-source':'stable-provider'}),hold:null};
 const firstSeen=priorHold?.kind==='schedule-change'&&priorHold.candidate.providerId===candidate.providerId&&sameKick(priorHold.candidate,candidate)?priorHold.firstSeen:candidate.observedAt;
 return {record:previous??null,hold:{kind:'schedule-change',id:m.id,candidate,firstSeen}};
}
export function footballIntegrity(m,record,second,hold,liga){
 const primary=record?.status==='final'&&scored(record)?record:null;
 const other=scored(second)?second:scored(m)?m:null;
 const official=m.scoreChecked===true&&scored(m);
 let scoreState=official?'official':primary||scored(m)?'single':other?'secondary-only':'none';
 if(primary&&other){
  // Date mismatch or known kickoff mismatch is not an independent confirmation.
  const compatible=primary.date===other.date&&(!primary.startAt||!other.startAt||sameKick(primary,other));
  scoreState=compatible&&sameScore(primary,other)?(official?'official':'agreed'):'conflict';
 }
 if(scored(m)&&primary&&!sameScore(m,primary)||scored(m)&&second&&scored(second)&&!sameScore(m,second)||hold?.kind==='score-conflict')scoreState='conflict';
 const ligaFinal=liga?.status==='final'&&scored(liga)?liga:null;
 const ligaCompatible=liga&&openLigaCompatible(m,liga,record);
 // Cross-source matching is by exact fixture, not names, and a compatible kickoff.
 if(ligaFinal){
  if(!ligaCompatible||liga.revision||primary&&!sameScore(primary,ligaFinal)||other&&(!sameScore(other,ligaFinal)||!openLigaCompatible(m,ligaFinal,other)))scoreState='conflict';
  else if(scoreState!=='conflict')scoreState=official?'official':primary||other?'agreed':'single';
 }
 let scheduleState=hold?.kind==='schedule-change'||hold?.kind==='identity-conflict'?'pending':record?.scheduleProof?'changed':second?.startAt&&m.startAt&&!sameKick(second,m)?'pending':record&&second&&sameKick(record,second)?'agreed':'none';
 if(liga&&!ligaCompatible&&scheduleState!=='changed')scheduleState='pending';
 else if(ligaCompatible&&record&&sameKick(liga,record)&&scheduleState==='none')scheduleState='agreed';
 return {scoreState,scheduleState,openLiga:ligaFinal?{source:'OpenLigaDB',homeScore:ligaFinal.homeScore,awayScore:ligaFinal.awayScore,observedAt:ligaFinal.observedAt,revision:ligaFinal.revision}:null,primary:primary?{homeScore:primary.homeScore,awayScore:primary.awayScore,observedAt:primary.observedAt}:null,secondary:other?{source:scored(second)?'OpenFootball':official?'官方抽查':'OpenFootball',homeScore:other.homeScore,awayScore:other.awayScore,observedAt:other.observedAt??null}:null,baseline:scored(m)?{source:official?'官方抽查':'既有 OpenFootball',homeScore:m.homeScore,awayScore:m.awayScore}:null,newDate:hold?.kind==='schedule-change'?hold.candidate.date:record?.scheduleProof?record.date:liga&&!ligaCompatible?liga.date:second?.date??null,newTime:hold?.kind==='schedule-change'?hold.candidate.time:record?.scheduleProof?record.time:liga&&!ligaCompatible?liga.time:second?.time??null,hold:hold?.kind??null};
}
export const footballScoreCheckLabel=s=>({agreed:'雙來源比分一致',conflict:'比分來源不一致 · 待核對',single:'單一來源比分 · 待核對','secondary-only':'第二來源有賽果 · 待同步',official:'官方已抽查',none:''})[s]??'';
export const footballScheduleCheckLabel=s=>({pending:'賽程異動待核對',changed:'賽程已異動',agreed:'雙來源開球一致',none:''})[s]??'';
export function integrityDisplay(m,record,second,hold,liga){
 if(m?.sport!=='football'||m.demo)return m;
 // Preserve original official/accepted OpenFootball scores; use primary when originally blank.
 let display=sportScoreDisplay(m,record);
 const integrity=footballIntegrity(m,record,second,hold,liga);
 // Missing historical result: independently identified OpenLigaDB final can fill the
 // blank, with single-source attribution. Preserve baseline or the earlier saved final
 // on disagreement. Never promote a provider observation into official/settlement data.
 if(!scored(m)&&liga?.status==='final'&&openLigaCompatible(m,liga,record)&&
   (record?.status!=='final'||!sameScore(record,liga)&&liga.observedAt<record.observedAt)){
  const {sportscore,...withoutLive}=display;
  display={...withoutLive,date:liga.date,taipeiDate:liga.date,time:liga.time,startAt:liga.startAt,status:'final',homeScore:liga.homeScore,awayScore:liga.awayScore,progress:null,openliga:liga,settlementAllowed:false,scoreChecked:false};
 }
 return {...display,footballIntegrity:integrity};
}
