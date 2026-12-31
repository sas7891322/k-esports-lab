// Isolated, demonstration-only candidate review. Never writes the public archive.
import {normalizeLolSeries} from './lol-core.mjs';
import {assertSourceAllowed} from './sources.mjs';
export const MAX_LOL_BYTES=256*1024,MAX_LOL_ROWS=100;
const kind='arena-pulse-lol-candidate';
const keys=['externalId','league','home','away','homeId','awayId','startAt','updatedAt','status','homeScore','awayScore','bestOf'];
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(a=>Object.hasOwn(x,a));
const raw=e=>Object.fromEntries(keys.map(k=>[k,e[k]]));
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=code=>{throw Error(code)};
export function parseLolCandidate(text,{allowEmpty=false}={}){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_LOL_BYTES)fail('SIZE_LIMIT');
 let doc;try{doc=JSON.parse(text)}catch{fail('INVALID_JSON')}
 if(!exact(doc,['kind','version','source','demo','events'])||doc.kind!==kind||doc.version!==1)fail('INVALID_HEADER');
 // Untrusted document flags cannot authorize a provider.
 if(doc.source!=='demo'||doc.demo!==true)fail('SOURCE_BLOCKED');
 assertSourceAllowed(doc.source,'demo');
 if(!Array.isArray(doc.events)||doc.events.length>MAX_LOL_ROWS||(!allowEmpty&&!doc.events.length))fail('ROW_LIMIT');
 const seen=new Map();
 for(const row of doc.events){
  if(!exact(row,keys))fail('INVALID_FIELDS');
  if(!/^lol-import-[A-Za-z0-9_-]{1,60}$/.test(row.externalId)||!/^lol-test-[A-Za-z0-9_-]{1,60}$/.test(row.homeId)||!/^lol-test-[A-Za-z0-9_-]{1,60}$/.test(row.awayId))fail('INVALID_DEMO_ID');
  if([row.home,row.away].some(n=>typeof n!=='string'||!n.startsWith('測試隊')||n.trim().length<4||n.length>40))fail('INVALID_DEMO_TEAM');
  let event;try{event=normalizeLolSeries({...row,sport:'lol',source:'demo',demo:true})}catch{fail('INVALID_SERIES')}
  if(['live','final'].includes(event.status)&&event.updatedAt<event.startAt)fail('INVALID_TIME');
  const old=seen.get(event.id);if(old&&!eq(old,event))fail('DUPLICATE_CONFLICT');
  seen.set(event.id,event);
 }
 const events=[...seen.values()].sort((a,b)=>a.id.localeCompare(b.id));validateTeams(events);
 return Object.freeze({events:Object.freeze(events),duplicates:doc.events.length-events.length});
}
function validateTeams(events){
 const names=new Map(),ids=new Map();
 for(const e of events)for(const [id,name] of [[e.homeId,e.home],[e.awayId,e.away]]){
  const key=name.normalize('NFKC').trim().toLowerCase();
  if(names.has(id)&&names.get(id)!==name)fail('TEAM_ID_CONFLICT');
  if(ids.has(key)&&ids.get(key)!==id)fail('TEAM_NAME_CONFLICT');
  names.set(id,name);ids.set(key,id);
 }
}
const transitions={scheduled:['scheduled','live','final','postponed','delayed','cancelled','unknown'],live:['live','final','suspended','abandoned','delayed','unknown'],postponed:['postponed','scheduled','cancelled'],delayed:['delayed','scheduled','live','final','postponed','cancelled','suspended','abandoned'],suspended:['suspended','live','final','abandoned'],unknown:['unknown','scheduled','live','final','postponed','cancelled','delayed','suspended','abandoned'],final:['final'],cancelled:['cancelled'],abandoned:['abandoned']};
export function reviewLolCandidates(baseText,candidateText){
 const base=parseLolCandidate(baseText,{allowEmpty:true}),candidate=parseLolCandidate(candidateText);
 // Reject ambiguous team IDs or names even across files, never fuzzy-merge.
 validateTeams([...base.events,...candidate.events]);
 const merged=new Map(base.events.map(e=>[e.id,e])),changes=[];
 for(const event of candidate.events){
  const old=merged.get(event.id);
  if(!old){changes.push({type:'new',event});merged.set(event.id,event);continue}
  if(event.updatedAt<old.updatedAt)fail('STALE_REVISION');
  if(eq(old,event)){changes.push({type:'unchanged',event});continue}
  if(event.updatedAt===old.updatedAt)fail('REVISION_CONFLICT');
  if(['league','homeId','awayId','bestOf'].some(k=>old[k]!==event[k]))fail('IDENTITY_CONFLICT');
  if(!transitions[old.status].includes(event.status))fail('STATUS_REGRESSION');
  if(['final','cancelled','abandoned'].includes(old.status)&&['startAt','homeScore','awayScore'].some(k=>old[k]!==event[k]))fail('TERMINAL_CORRECTION');
  if(old.status==='live'&&['live','final'].includes(event.status)&&(event.homeScore<old.homeScore||event.awayScore<old.awayScore))fail('SCORE_REGRESSION');
  changes.push({type:'updated',event,previous:old});merged.set(event.id,event);
 }
 if(merged.size>MAX_LOL_ROWS)fail('ROW_LIMIT');
 const mentioned=new Set(candidate.events.map(e=>e.id));
 const preserved=base.events.filter(e=>!mentioned.has(e.id)).length;
 const summary={new:changes.filter(c=>c.type==='new').length,updated:changes.filter(c=>c.type==='updated').length,unchanged:changes.filter(c=>c.type==='unchanged').length,preserved,duplicates:base.duplicates+candidate.duplicates,total:merged.size};
 return Object.freeze({summary:Object.freeze(summary),changes:Object.freeze(changes.map(Object.freeze)),baseline:base.events,candidate:candidate.events,merged:Object.freeze([...merged.values()].sort((a,b)=>a.id.localeCompare(b.id)))});
}
export function candidateJSON(events){return JSON.stringify({kind,version:1,source:'demo',demo:true,events:events.map(raw)},null,2)}
export function exportLolReview(baseText,candidateText,confirmed=false){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 const r=reviewLolCandidates(baseText,candidateText);
 return JSON.stringify({kind:'arena-pulse-lol-pending-review',version:1,source:'demo',demo:true,publication:'not-approved-not-published',summary:r.summary,baseline:r.baseline.map(raw),candidate:r.candidate.map(raw),merged:r.merged.map(raw)},null,2);
}
export function demoLolImport(){
 const e={externalId:'lol-import-example-1',league:'LCP',home:'測試隊甲',away:'測試隊乙',homeId:'lol-test-a',awayId:'lol-test-b',startAt:'2027-01-15T16:00:00+08:00',updatedAt:'2027-01-14T16:00:00+08:00',status:'scheduled',homeScore:null,awayScore:null,bestOf:3};
 const p={...e,startAt:'2027-01-15T17:00:00+08:00',updatedAt:'2027-01-14T17:00:00+08:00'};
 const n={...e,externalId:'lol-import-example-2',league:'國際賽',home:'測試隊丙',away:'測試隊丁',homeId:'lol-test-c',awayId:'lol-test-d',bestOf:5};
 return {baseline:candidateJSON([e]),candidate:candidateJSON([p,n,n])};
}
