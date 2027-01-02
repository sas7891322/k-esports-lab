// Same-origin display contract for the dedicated football Worker. Public reads never sample SportScore.
import {boundedJson} from './nba-feed-core.mjs';
import {footballDisplayById,footballDisplayGames} from './football-snapshot.mjs';
import {validateSportScoreRecord,sportScoreDisplay,mergeSportScore} from './football-sportscore.mjs';
import {taipeiDate} from './contract.mjs';
import {validateFootballSecondary,integrityDisplay} from './football-integrity.mjs';
import {validateOpenLigaRecord,mergeOpenLigaRecord} from './football-openliga.mjs';
export const FOOTBALL_WORKER='https://arena-pulse-football-live.sas7891322.workers.dev';
export const FOOTBALL_WORKER_PERIOD=60000;
export const FOOTBALL_SCHEMA='arena-football-board-v1';
export const shiftFootballDate=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export const validFootballDate=d=>typeof d==='string'&&/^202[67]-\d\d-\d\d$/.test(d)&&d>='2026-08-01'&&d<='2027-07-01'&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
export function footballReadPath(scope){
 if(validFootballDate(scope))return '/board/'+scope+'.json';
 if(['recent','future'].includes(scope))return '/window/'+scope+'.json';
 return null;
}
export function footballScope(scope,today=taipeiDate()){
 if(validFootballDate(scope))return {from:scope,to:scope};
 if(scope==='recent')return {from:shiftFootballDate(today,-14),to:shiftFootballDate(today,-1)};
 if(scope==='future')return {from:today,to:shiftFootballDate(today,30)};
 return null;
}
export function inFootballScope(m,o,range){return !!range&&((m.date>=range.from&&m.date<=range.to)||(o.date>=range.from&&o.date<=range.to))}
// Worker and website can carry different reviewed revisions of a fixture. An old local-date bucket
// must not invalidate unrelated verified results. Discard only the known displaced row; never ingest
// a cross-scope score or relax the individual identity/kickoff/score validators.
const displacedLocalBucket=(m,range)=>validFootballDate(m.sourceDate)&&m.sourceDate>=range.from&&m.sourceDate<=range.to;
const scoped=(m,o,range,error)=>{if(inFootballScope(m,o,range))return true;if(displacedLocalBucket(m,range))return false;throw Error(error)};
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
export function checkFootballBoard(packet,scope,now=Date.now()){
 const today=taipeiDate(new Date(now)),range=footballScope(scope,today);
 if(!range||!packet||packet.schema!==FOOTBALL_SCHEMA||packet.scope!==scope||packet.source!=='SportScore'||
 !stamp(packet.generatedAt)||Date.parse(packet.generatedAt)>now+120000||packet.from!==range.from||packet.to!==range.to||
 !Array.isArray(packet.records)||packet.records.length>600||!Number.isInteger(packet.callsToday)||packet.callsToday<0||packet.callsToday>5000||
 !Number.isInteger(packet.savedFinals)||packet.savedFinals<0||packet.savedFinals>1752||
 packet.lastPollAt!==null&&(!stamp(packet.lastPollAt)||Date.parse(packet.lastPollAt)>now+120000)||
 !['ok','partial','idle','backoff','daily-limit','starting','error'].includes(packet.state))throw Error('FOOTBALL_BOARD_INVALID');
 const seen=new Set(),records=[];
 // A changed local OpenFootball revision may supersede a source observation.
 for(const o of packet.records){const m=footballDisplayById(o?.id);if(!m||seen.has(o.id))throw Error('FOOTBALL_BOARD_ID');seen.add(o.id);
  if(!scoped(m,o,range,'FOOTBALL_BOARD_SCOPE'))continue;
  const checked=validateSportScoreRecord(m,o,now);if(checked)records.push(checked);
 }
 const secondary=[],holds=[],seenSecond=new Set(),seenHold=new Set();
 if(packet.secondary!==undefined&&(!Array.isArray(packet.secondary)||packet.secondary.length>600)||packet.holds!==undefined&&(!Array.isArray(packet.holds)||packet.holds.length>600))throw Error('FOOTBALL_INTEGRITY_SIZE');
 for(const o of packet.secondary??[]){const m=footballDisplayById(o?.id);if(!m||seenSecond.has(o.id))throw Error('FOOTBALL_SECONDARY_SCOPE');seenSecond.add(o.id);if(!scoped(m,o,range,'FOOTBALL_SECONDARY_SCOPE'))continue;const v=validateFootballSecondary(m,o,now);if(v)secondary.push(v)}
 for(const h of packet.holds??[]){
  const m=footballDisplayById(h?.id),candidate=h?.candidate;
  if(!m||seenHold.has(h.id)||candidate?.id!==h.id||!['schedule-change','score-conflict','identity-conflict'].includes(h.kind)||!stamp(h.firstSeen)||Date.parse(h.firstSeen)>Date.parse(candidate.observedAt))throw Error('FOOTBALL_HOLD_INVALID');
  seenHold.add(h.id);if(!scoped(m,candidate,range,'FOOTBALL_HOLD_INVALID'))continue;const v=validateSportScoreRecord(m,{...candidate,scheduleProof:'stable-provider'},now);
  if(v){const {scheduleProof,...c}=v;holds.push({kind:h.kind,id:h.id,candidate:c,firstSeen:h.firstSeen})}
 }
 const openliga=[],seenLiga=new Set();
 if(packet.openliga!==undefined&&(!Array.isArray(packet.openliga)||packet.openliga.length>600))throw Error('OPENLIGA_PACKET');
 for(const o of packet.openliga??[]){
  const m=footballDisplayById(o?.id);if(!m||seenLiga.has(o.id))throw Error('OPENLIGA_SCOPE');seenLiga.add(o.id);if(!scoped(m,o,range,'OPENLIGA_SCOPE'))continue;
  const valid=validateOpenLigaRecord(m,o,now);if(valid)openliga.push(valid);
 }
 const openligaStatus=Object.fromEntries(['pl','bl1'].map(k=>{const s=packet.openligaStatus?.[k];return [k,{checkedAt:stamp(s?.checkedAt)&&Date.parse(s.checkedAt)<=now+120000?s.checkedAt:null,state:['ok','error','starting'].includes(s?.state)?s.state:'starting'}]}));
 const secondaryCheckedAt=stamp(packet.secondaryCheckedAt)&&Date.parse(packet.secondaryCheckedAt)<=now+120000?packet.secondaryCheckedAt:null;
 return {...packet,records,secondary,holds,openliga,openligaStatus,secondaryCheckedAt,secondaryState:['ok','error','starting'].includes(packet.secondaryState)?packet.secondaryState:'starting'};
}
export async function readFootballBoard(scope,fetcher=fetch,now=Date.now()){
 const path=footballReadPath(scope);if(!path)throw Error('FOOTBALL_BAD_SCOPE');
 const r=await fetcher(FOOTBALL_WORKER+path,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
 return checkFootballBoard(await boundedJson(r,400000),scope,now);
}
export function footballBoardGames(observations,range,secondary=new Map(),holds=new Map(),liga=new Map()){
 return footballDisplayGames.map(m=>integrityDisplay(m,observations.get(m.id),secondary.get(m.id),holds.get(m.id),liga.get(m.id))).filter(m=>m.date>=range.from&&m.date<=range.to);
}
// Independent date/window reads can finish out of order. Do not let an old
// packet remove a later hold or a missing score invalidate a saved result.
const integrityWatermarks=new WeakMap();
const hasScore=r=>Number.isInteger(r?.homeScore)&&Number.isInteger(r?.awayScore);
const sameScore=(a,b)=>a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
function mergePublishedLiga(old,next){
 if(!old)return next;
 if(old.providerId!==next.providerId)return old;
 const priorTime=old.revision?.observedAt??old.observedAt;
 if(old.status==='final'&&next.status==='final'&&sameScore(old,next)&&old.startAt===next.startAt){
  if(next.revision&&next.revision.observedAt>priorTime)return {...old,revision:next.revision};
  // A durable record may keep its first observation timestamp across polls.
  if(next.observedAt<=priorTime)return old;
 }
 if(next.observedAt<=priorTime)return old;
 return mergeOpenLigaRecord(old,next);
}
export function acceptFootballIntegrity(packet,secondary,holds,liga=new Map()){
 let watermark=integrityWatermarks.get(holds);
 if(!watermark){watermark=new Map();integrityWatermarks.set(holds,watermark)}
 const records=new Map((packet.records??[]).map(o=>[o.id,o]));
 const incoming=new Map((packet.holds??[]).map(h=>[h.id,h]));
 for(const id of new Set([...records.keys(),...incoming.keys()])){
  const old=holds.get(id),next=incoming.get(id),record=records.get(id),at=packet.generatedAt;
  if(at<= (watermark.get(id)??''))continue;
  watermark.set(id,at);
  if(next){if(!old||next.candidate.observedAt>=old.candidate.observedAt)holds.set(id,next)}
  else if(old&&['ok','idle'].includes(packet.state)&&record?.observedAt>=old.candidate.observedAt)holds.delete(id);
 }
 for(const o of packet.secondary??[]){
  const old=secondary.get(o.id);
  if(!old||o.observedAt>old.observedAt&&(!hasScore(old)||hasScore(o)))secondary.set(o.id,o);
 }
 for(const o of packet.openliga??[])liga.set(o.id,mergePublishedLiga(liga.get(o.id),o));
}
export function acceptFootballBoard(packet,observations,secondary,holds,liga=new Map()){
 acceptFootballIntegrity(packet,secondary,holds,liga);
 let conflicts=0;
 for(const o of packet.records??[]){
  const old=observations.get(o.id);
  if(old&&o.observedAt<old.observedAt)continue;
  if(old?.status==='final'&&o.status==='final'&&(old.providerId!==o.providerId||old.startAt!==o.startAt||!sameScore(old,o))){
   const kind=old.providerId!==o.providerId?'identity-conflict':old.startAt!==o.startAt?'schedule-change':'score-conflict';
   const prior=holds.get(o.id);
   if(!prior||prior.candidate.observedAt<=o.observedAt)holds.set(o.id,{kind,id:o.id,candidate:o,firstSeen:prior?.kind===kind?prior.firstSeen:o.observedAt});
   conflicts++;continue;
  }
  if(old&&o.observedAt===old.observedAt)continue;
  const next=mergeSportScore(old,o);
  if(next)observations.set(o.id,next);
 }
 return {conflicts};
}

// Same public test-site cache as the existing home page. No private tracker data.
export const FOOTBALL_FINAL_KEY='arena-football-sportscore-finals-v1';
const recentFinal=(row,now)=>row?.status==='final'&&Number.isFinite(Date.parse(row.observedAt))&&now-Date.parse(row.observedAt)<14*86400000;
export function restoreFootballFinals(observations,storage,now=Date.now()){
 try{
  const raw=storage?.getItem(FOOTBALL_FINAL_KEY);
  if(!raw||raw.length>=100000)return;
  const list=JSON.parse(raw);if(!Array.isArray(list)||list.length>250)return;
  for(const row of list){
   if(!recentFinal(row,now))continue;
   const o=validateSportScoreRecord(footballDisplayById(row.id),row,now);
   if(o&&!observations.has(o.id))observations.set(o.id,o);
  }
 }catch{}
}
export function persistFootballFinals(observations,storage,now=Date.now()){
 try{
  const combined=new Map();restoreFootballFinals(combined,storage,now);
  for(const o of observations.values())if(recentFinal(o,now)&&!combined.has(o.id))combined.set(o.id,o);
  const list=[...combined.values()].sort((a,b)=>a.observedAt.localeCompare(b.observedAt)).slice(-250),raw=JSON.stringify(list);
  if(raw.length<100000&&storage?.getItem(FOOTBALL_FINAL_KEY)!==raw)storage?.setItem(FOOTBALL_FINAL_KEY,raw);
 }catch{}
}
