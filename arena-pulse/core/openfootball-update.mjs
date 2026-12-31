// Dry-run revision comparison: never writes the main data set or promotes a candidate.
import {validateDate} from '../public/contract.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const score=s=>s===null||Array.isArray(s)&&s.length===2&&s.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=99);
function index(snapshot){
 if(snapshot?.source!=='openfootball'||snapshot.season!=='2026/27'||snapshot.provisional!==true||snapshot.settlementAllowed!==false||!Array.isArray(snapshot.rows)||!/^[0-9a-f]{40}$/.test(snapshot.upstreamCommit))throw Error('INVALID_SNAPSHOT');
 validateDate(snapshot.observedDate);const map=new Map(),teams=new Set();
 for(const r of snapshot.rows){
  if(!Array.isArray(r)||r.length!==12||typeof r[0]!=='string'||map.has(r[0])||!score(r[9])||!score(r[10])||r[10]!==null&&(r[9]===null||r[10].some((n,i)=>n>r[9][i])))throw Error('INVALID_REVISION_ROW');
  validateDate(r[3]);map.set(r[0],r);teams.add(r[7]);teams.add(r[8]);
 }
 return map;
}
export function compareOpenFootballRevisions(previous,next){
 const a=index(previous),b=index(next);if(next.observedDate<previous.observedDate)throw Error('STALE_SNAPSHOT');
 const changes=[];let unchanged=0;
 for(const [id,old] of a){
  const r=b.get(id);
  if(!r){changes.push({id,flags:['missing-record'],hold:true,before:old,after:null});continue}
  if(old[1]!==r[1]||old[7]!==r[7]||old[8]!==r[8])throw Error('IDENTITY_CONFLICT');
  const flags=[];
  if(old[2]!==r[2])flags.push('round-changed');
  if(old[3]!==r[3])flags.push('date-changed');
  if(old[4]!==r[4])flags.push(old[4]===null?'time-added':r[4]===null?'time-removed':'time-changed');
  if(old[5]!==r[5]||old[6]!==r[6]){if(!flags.includes('date-changed')&&!flags.some(f=>f.startsWith('time-')))flags.push('conversion-changed')}
  if(!equal(old[9],r[9]))flags.push(old[9]===null?'score-added':r[9]===null?'score-removed':'score-corrected');
  if(!equal(old[10],r[10]))flags.push('half-score-changed');
  if(flags.length)changes.push({id,flags,hold:true,before:old,after:r});else unchanged++;
 }
 for(const [id,r] of b)if(!a.has(id))changes.push({id,flags:['new-record'],hold:true,before:null,after:r});
 if(previous.upstreamCommit===next.upstreamCommit&&changes.length)throw Error('SAME_COMMIT_MUTATION');
 return {previous:previous.upstreamCommit,next:next.upstreamCommit,unchanged,changes,held:changes.length,publishable:false,settlementAllowed:false};
}
// Explicit event-status candidate: never infer cancellation or postponement from a missing row.
// Official evidence is reviewed separately; this validates structure and holds all transitions.
const domains={'英超':['www.premierleague.com','www.chelseafc.com'],'西甲':['www.laliga.com','iaas-public-front-pro.laliga.com'],'德甲':['www.bundesliga.com','products.bundesliga.com'],'義甲':['www.legaseriea.it','images.legaseriea.it'],'法甲':['ligue1.com']};
export function stageDisruption(event,record){
 if(!event||!record||record.id!==event.id||!['postponed','cancelled','rescheduled'].includes(record.status)||event.ft!==null||record.score!==undefined)throw Error('INVALID_DISRUPTION');
 const u=new URL(record.reference);if(u.protocol!=='https:'||u.username||u.password||u.port||!domains[event.league]?.includes(u.hostname))throw Error('INVALID_OFFICIAL_REFERENCE');
 validateDate(record.observedDate);
 if(record.status==='rescheduled'){validateDate(record.localDate);if(record.localDate<'2026-08-01'||record.localDate>'2027-06-30')throw Error('INVALID_RESCHEDULED_DATE')}
 else if(record.localDate!==null)throw Error('UNCONFIRMED_NEW_DATE');
 return {id:event.id,status:record.status,localDate:record.localDate,reference:record.reference,observedDate:record.observedDate,requiresManualReview:true,publishable:false,settlementAllowed:false};
}
