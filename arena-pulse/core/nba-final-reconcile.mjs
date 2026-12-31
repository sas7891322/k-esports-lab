// Operator-side reconciliation only. No network, writes, settlement, or credentials.
import {validatePreview} from '../public/nba-live-view-core.mjs';
import {validateHistory,mergeHistory} from '../public/nba-archive.mjs';
import {nbaTeamName} from '../public/nba-teams.mjs';
const fail=code=>{throw Error(code)};
const score=v=>Number.isSafeInteger(v)&&v>=0&&v<=500;
export function reconcileFinalPreview(history,evidence,{now=Date.now()}={}){
 if(evidence?.schema!=='nba-official-review-v1'||!/^https:\/\/github\.com\/sas7891322\/arena-pulse\/actions\/runs\/\d+$/.test(evidence.recordUrl??''))fail('REVIEW_EVIDENCE_REQUIRED');
 const packet=validatePreview(evidence.packet,{now});
 if(packet.kind!=='provider-candidate'||packet.date!==evidence.date||packet.frames.length<2)fail('PROVIDER_SAMPLES_REQUIRED');
 const before=validateHistory(history),old=before.find(x=>x.date===packet.date),f=packet.frames.at(-1),prior=packet.frames.at(-2);
 if(!old||old.events.length===0||f.rows.length!==old.events.length||prior.rows.length!==old.events.length||!Array.isArray(evidence.official)||evidence.official.length!==old.events.length)fail('INCOMPLETE_REVIEW');
 const rows=new Map(f.rows.map(x=>[x.id,x])),priorRows=new Map(prior.rows.map(x=>[x.id,x]));
 const refs=new Set();
 const events=old.events.map(e=>{
  const r=rows.get(e.id),p=priorRows.get(e.id),checks=evidence.official.filter(x=>x.id===e.id),c=checks[0];
  if(!r||!p||checks.length!==1||r.status!=='final'||p.status!=='final'||c?.status!=='final'||!score(r.homeScore)||!score(r.awayScore)||r.homeScore===r.awayScore||r.homeScore!==p.homeScore||r.awayScore!==p.awayScore||r.homeScore!==c.homeScore||r.awayScore!==c.awayScore)fail('FINAL_SCORE_NOT_CONFIRMED');
  if(e.startAt!==r.startAt||r.startAt!==p.startAt||nbaTeamName(r.home)!==e.home||nbaTeamName(r.away)!==e.away||r.home!==c.home||r.away!==c.away||Date.parse(f.observedAt)<=Date.parse(e.startAt))fail('EVENT_IDENTITY_MISMATCH');
  let u;try{u=new URL(c.url)}catch{fail('OFFICIAL_REFERENCE_REQUIRED')}
  if(u.origin!=='https://www.nba.com'||!u.pathname.startsWith('/game/')||refs.has(c.url))fail('OFFICIAL_REFERENCE_REQUIRED');
  refs.add(c.url);
  return {...e,status:'final',homeScore:r.homeScore,awayScore:r.awayScore,updatedAt:f.observedAt};
 });
 return {history:mergeHistory(before,{...old,syncedAt:f.observedAt,events}),date:old.date,count:events.length,observedAt:f.observedAt,autoSettlement:false};
}
