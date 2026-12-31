// Source-only display revision. The editorial and settlement baseline is immutable.
import {openFootballPreview as base} from './openfootball-preview-data.mjs';
import {activeReview} from './openfootball-preview-core.mjs';
import {validateDate,taipeiDate} from './contract.mjs';
import {convertLocal} from './openfootball-time.mjs';
const rows=new Map(base.rows.map(r=>[r[0],r])),reviews=new Map(activeReview.checks.map(r=>[r.id,r]));
const zones=new Map(base.summaries.map(s=>[s.league,s.zone]));
const sha=x=>typeof x==='string'&&/^[a-f0-9]{40}$/.test(x);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fields=r=>r.slice(0,11);
const score=x=>x===null||Array.isArray(x)&&x.length===2&&x.every(n=>Number.isInteger(n)&&n>=0&&n<=99);
const shift=(d,n)=>{const at=new Date(d+'T12:00:00Z');at.setUTCDate(at.getUTCDate()+n);return at.toISOString().slice(0,10)};
export function footballWindow(today=taipeiDate()){validateDate(today);return{start:shift(today,-14),end:shift(today,30)}}
function checkRow(r){
 if(!Array.isArray(r)||r.length!==12)throw Error('INVALID_FOOTBALL_DISPLAY_ROW');
 const old=rows.get(r[0]);if(!old||r[1]!==old[1]||r[7]!==old[7]||r[8]!==old[8]||!Number.isInteger(r[2])||r[2]<1||r[2]>(['德甲','法甲'].includes(r[1])?34:38))throw Error('FOOTBALL_DISPLAY_IDENTITY');
 validateDate(r[3]);if(r[3]<'2026-08-01'||r[3]>'2027-06-30')throw Error('FOOTBALL_DISPLAY_SEASON');
 const t=r[4]===null?null:convertLocal(r[3],r[4],zones.get(r[1]));
 if(r[5]!== (t?.taipeiDate??null)||r[6]!== (t?.taipeiTime??null)||!score(r[9])||!score(r[10])||r[10]!==null&&(!r[9]||r[10].some((n,i)=>n>r[9][i]))||!['source-result','result-missing','time-unverified'].includes(r[11])||(r[9]!==null)!==(r[11]==='source-result'))throw Error('FOOTBALL_DISPLAY_FIELDS');
 return r;
}
function scoreAllowed(r,at){
 if(r[9]===null)return true;
 const day=taipeiDate(new Date(at));
 return r[5]===null?r[3]<day:Date.parse(r[5]+'T'+r[6]+':00+08:00')<=Date.parse(at);
}
function permits(old,r,at){
 const review=reviews.get(r[0]);
 if(review?.ft!==null&&review?.ft!==undefined)return false;
 if(old[9]!==null)return false; // no automatic rollback or correction of a preserved final
 if(!scoreAllowed(r,at)||old[4]!==null&&r[4]===null)return false;
 if(review){ // preserve all official date/time evidence, accept only first score on the same kickoff.
  if(r[9]===null||r[3]!==review.localDate||review.localTime!==null&&r[4]!==review.localTime||!equal(old.slice(0,9),r.slice(0,9)))return false;
 }
 return true;
}
export function checkFootballRevision(revision){
 if(revision===null)return null;
 if(!revision||revision.schema!=='arena-football-display-v1'||revision.scope!=='recent-14-future-30'||!sha(revision.commit)||typeof revision.observedAt!=='string'||!Number.isFinite(Date.parse(revision.observedAt))||new Date(revision.observedAt).toISOString()!==revision.observedAt||!Array.isArray(revision.rows)||revision.rows.length>rows.size||!Array.isArray(revision.held)||revision.held.length>rows.size)throw Error('INVALID_FOOTBALL_DISPLAY');
 const ids=new Set();for(const r of revision.rows){checkRow(r);if(ids.has(r[0])||!permits(rows.get(r[0]),r,revision.observedAt))throw Error('UNSAFE_FOOTBALL_DISPLAY_ROW');ids.add(r[0]);}
 const held=new Set();for(const id of revision.held){if(!rows.has(id)||held.has(id))throw Error('INVALID_FOOTBALL_HOLD');held.add(id);}
 return revision;
}
// Receives the complete hash-verified snapshot, not data from the browser.
// Window applies to new changes only; accepted old records are retained indefinitely.
export function mergeFootballRevision(prior,candidate,at){
 checkFootballRevision(prior);
 if(candidate?.source!=='openfootball'||candidate.season!==base.season||candidate.provisional!==true||candidate.settlementAllowed!==false||!sha(candidate.upstreamCommit)||candidate.rows?.length!==rows.size||candidate.observedDate!==taipeiDate(new Date(at)))throw Error('INVALID_FOOTBALL_CANDIDATE');
 if(prior&&Date.parse(at)<Date.parse(prior.observedAt))throw Error('FOOTBALL_STALE');
 const {start,end}=footballWindow(candidate.observedDate),inWindow=r=>{const d=r[5]??r[3];return d>=start&&d<=end};
 const overrides=new Map((prior?.rows??[]).map(r=>[r[0],r])),seen=new Set(),held=[];
 for(const r of candidate.rows){
  checkRow(r);const id=r[0],baseline=rows.get(id),old=overrides.get(id)??baseline;
  if(seen.has(id))throw Error('DUPLICATE_FOOTBALL_CANDIDATE');seen.add(id);
  if(equal(fields(old),fields(r)))continue;
  if(!inWindow(old)&&!inWindow(r)&&!overrides.has(id))continue;
  if(!permits(old,r,at)||!permits(baseline,r,at)){held.push(id);continue}
  if(equal(fields(r),fields(baseline)))overrides.delete(id);else overrides.set(id,r);
 }
 const next={schema:'arena-football-display-v1',scope:'recent-14-future-30',commit:candidate.upstreamCommit,observedAt:at,rows:[...overrides.values()].sort((a,b)=>a[0].localeCompare(b[0])),held:held.sort()};
 if(equal(next.rows,prior?.rows??[])&&equal(next.held,prior?.held??[]))return prior; // unchanged upstream content must not cause deploys
 return checkFootballRevision(next);
}
