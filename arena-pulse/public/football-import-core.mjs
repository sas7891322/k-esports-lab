// Beta 24: local, fictional candidate review. No network, storage writes or publication.
import {normalizeFootballGame,footballLeagues,footballRoute} from './football-core.mjs';
import {assertSourceAllowed} from './sources.mjs';
export const MAX_FOOTBALL_BYTES=256*1024,MAX_FOOTBALL_ROWS=100;
export const footballLeagueCodes=Object.freeze({'英超':'PL','西甲':'PD','德甲':'BL1','義甲':'SA','法甲':'FL1'});
const kind='arena-pulse-football-candidate';
const keys=['externalId','league','season','round','home','away','homeId','awayId','startAt','updatedAt','status','homeScore','awayScore','halfTime','progress'];
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const fail=code=>{throw Error(code)};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const raw=e=>Object.fromEntries(keys.map(k=>[k,e[k]]));
const demoName=n=>typeof n==='string'&&/^測試隊[\p{L}\p{N}]{1,30}$/u.test(n)&&n.normalize('NFKC')===n;
const started=e=>e.homeScore!==null||e.progress!==null||e.halfTime!==null;
function json(text){if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_FOOTBALL_BYTES)fail('SIZE_LIMIT');try{return JSON.parse(text)}catch{fail('INVALID_JSON')}}
function normalizeRow(row){
 if(!exact(row,keys)||!footballLeagues.includes(row.league))fail('INVALID_FIELDS');
 const code=footballLeagueCodes[row.league].toLowerCase();
 if(typeof row.externalId!=='string'||!new RegExp('^football-import-'+code+'-[A-Za-z0-9_-]{1,48}$').test(row.externalId)||[row.homeId,row.awayId].some(id=>typeof id!=='string'||!new RegExp('^football-test-'+code+'-[A-Za-z0-9_-]{1,48}$').test(id)))fail('INVALID_DEMO_ID');
 if(!demoName(row.home)||!demoName(row.away)||row.home===row.away)fail('INVALID_DEMO_TEAM');
 if(typeof row.season!=='string'||!/^20[0-9]{2}-[0-9]{2}$/.test(row.season))fail('INVALID_SEASON');
 const year=Number(row.season.slice(0,4));
 if(row.season.slice(-2)!==String((year+1)%100).padStart(2,'0'))fail('INVALID_SEASON');
 let e;try{e=normalizeFootballGame({...row,sport:'football',source:'demo',demo:true})}catch(err){fail(err.message||'INVALID_GAME')}
 // This demo convention uses the July–June season window. Exceptional rescheduling is held for review.
 if(e.date<year+'-07-01'||e.date>(year+1)+'-06-30')fail('SEASON_DATE_MISMATCH');
 if(started(e)&&e.updatedAt<e.startAt)fail('INVALID_TIME');
 // Canonical field ordering for equivalent score/progress JSON.
 return Object.freeze({...e,season:row.season,halfTime:e.halfTime===null?null:Object.freeze({home:e.halfTime.home,away:e.halfTime.away}),progress:e.progress===null?null:Object.freeze({phase:e.progress.phase,minute:e.progress.minute,added:e.progress.added})});
}
function checkIdentity(events,{slots=true}={}){
 const ids=new Map(),names=new Map(),slotsByRound=new Map(),slotsByHost=new Map(),teamRounds=new Map();
 for(const e of events){
  for(const [id,name] of [[e.homeId,e.home],[e.awayId,e.away]]){
   const n=e.league+'|'+name.toLowerCase();
   if(ids.has(id)&&ids.get(id)!==name)fail('TEAM_ID_CONFLICT');
   if(names.has(n)&&names.get(n)!==id)fail('TEAM_NAME_CONFLICT');
   ids.set(id,name);names.set(n,id);
  }
  if(slots){
   // Regular-season home/away fixture identity; a changed date does not create a new match.
   const host=[e.league,e.season,e.homeId,e.awayId].join('|');
   const round=[e.league,e.season,e.round,...[e.homeId,e.awayId].sort()].join('|');
   if(slotsByHost.has(host)&&slotsByHost.get(host)!==e.id||slotsByRound.has(round)&&slotsByRound.get(round)!==e.id)fail('AMBIGUOUS_FIXTURE');
   slotsByHost.set(host,e.id);slotsByRound.set(round,e.id);
   for(const id of [e.homeId,e.awayId]){const key=[e.league,e.season,e.round,id].join('|');if(teamRounds.has(key)&&teamRounds.get(key)!==e.id)fail('AMBIGUOUS_FIXTURE');teamRounds.set(key,e.id)}
  }
 }
}
export function parseFootballCandidate(text,{allowEmpty=false}={}){
 const d=json(text);
 if(!exact(d,['kind','version','source','demo','events'])||d.kind!==kind||d.version!==1)fail('INVALID_HEADER');
 if(d.source!=='demo'||d.demo!==true)fail('SOURCE_BLOCKED');
 assertSourceAllowed(d.source,'demo');
 if(!Array.isArray(d.events)||d.events.length>MAX_FOOTBALL_ROWS||(!allowEmpty&&!d.events.length))fail('ROW_LIMIT');
 const seen=new Map();
 for(const r of d.events){const e=normalizeRow(r),old=seen.get(e.id);if(old&&!eq(old,e))fail('DUPLICATE_CONFLICT');seen.set(e.id,e)}
 const events=[...seen.values()].sort((a,b)=>a.id.localeCompare(b.id));checkIdentity(events);
 return Object.freeze({events:Object.freeze(events),duplicates:d.events.length-events.length});
}
export const footballCandidateJSON=events=>JSON.stringify({kind,version:1,source:'demo',demo:true,events:events.map(raw)},null,2);
const transitions={scheduled:['scheduled','live','final','postponed','delayed','cancelled','unknown','suspended','abandoned'],live:['live','final','suspended','abandoned'],postponed:['postponed','scheduled','delayed','cancelled'],delayed:['delayed','scheduled','live','final','postponed','cancelled','suspended','abandoned'],suspended:['suspended','live','final','abandoned'],unknown:['unknown','scheduled','live','final','postponed','cancelled','delayed','suspended','abandoned'],final:['final'],cancelled:['cancelled'],abandoned:['abandoned']};
const terminal=['final','cancelled','abandoned'];
const rank={first:0,half:1,second:2};
function progressBefore(p,n){return rank[n.phase]<rank[p.phase]||p.phase===n.phase&&(n.minute<p.minute||n.minute===p.minute&&n.added<p.added)}
function validateUpdate(old,e){
 if(e.updatedAt<old.updatedAt)fail('STALE_REVISION');
 if(eq(old,e))return false;
 if(e.updatedAt===old.updatedAt)fail('REVISION_CONFLICT');
 if(['league','season','round','homeId','awayId'].some(k=>old[k]!==e[k]))fail('IDENTITY_CONFLICT');
 if(!transitions[old.status].includes(e.status))fail('STATUS_REGRESSION');
 if(terminal.includes(old.status)&&keys.some(k=>k!=='updatedAt'&&!eq(old[k],e[k])))fail('TERMINAL_CORRECTION');
 if((started(old)||old.status==='suspended')&&e.startAt!==old.startAt)fail('STARTED_TIME_CHANGE');
 if(started(old)){
  if(e.homeScore===null||e.awayScore===null||e.homeScore<old.homeScore||e.awayScore<old.awayScore)fail('SCORE_REGRESSION');
  if(old.halfTime!==null&&!eq(old.halfTime,e.halfTime))fail('HALF_TIME_CORRECTION');
  if(old.progress&&e.status!=='final'&&(!e.progress||progressBefore(old.progress,e.progress)))fail('PROGRESS_REGRESSION');
  // A newly reported completed first half cannot erase goals already seen in the first half.
  if(old.progress?.phase==='first'&&e.halfTime&&(e.halfTime.home<old.homeScore||e.halfTime.away<old.awayScore))fail('HALF_TIME_CORRECTION');
  if(old.progress?.phase==='second'&&e.halfTime&&(e.halfTime.home>old.homeScore||e.halfTime.away>old.awayScore))fail('HALF_TIME_CORRECTION');
 }
 return true;
}
export function reviewFootballCandidates(baseText,candidateText){
 const base=parseFootballCandidate(baseText,{allowEmpty:true}),candidate=parseFootballCandidate(candidateText);
 checkIdentity([...base.events,...candidate.events],{slots:false});
 const merged=new Map(base.events.map(e=>[e.id,e])),changes=[];
 for(const event of candidate.events){
  const old=merged.get(event.id),type=!old?'new':validateUpdate(old,event)?'updated':'unchanged';
  changes.push(Object.freeze({type,event,...(old&&type==='updated'?{previous:old}:{})}));
  merged.set(event.id,event);
 }
 if(merged.size>MAX_FOOTBALL_ROWS)fail('ROW_LIMIT');
 const result=[...merged.values()].sort((a,b)=>a.id.localeCompare(b.id));checkIdentity(result);
 const mentioned=new Set(candidate.events.map(e=>e.id));
 const summary={new:changes.filter(c=>c.type==='new').length,updated:changes.filter(c=>c.type==='updated').length,unchanged:changes.filter(c=>c.type==='unchanged').length,preserved:base.events.filter(e=>!mentioned.has(e.id)).length,duplicates:base.duplicates+candidate.duplicates,total:result.length};
 return Object.freeze({summary:Object.freeze(summary),changes:Object.freeze(changes),baseline:base.events,candidate:candidate.events,merged:Object.freeze(result)});
}
export function exportFootballReview(baseText,candidateText,confirmed=false){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 const r=reviewFootballCandidates(baseText,candidateText);
 return JSON.stringify({kind:'arena-pulse-football-pending-review',version:1,source:'demo',demo:true,publication:'not-approved-not-published',summary:r.summary,baseline:r.baseline.map(raw),candidate:r.candidate.map(raw),merged:r.merged.map(raw)},null,2);
}
export function footballReviewHref(date,status='all',league='all'){
 footballRoute(date,status,league);
 return '/football-review.html?'+new URLSearchParams({date,status,league});
}
export function demoFootballImport(){
 const e=(league,team,round,status,score,ht,progress)=>{const c=footballLeagueCodes[league].toLowerCase();return {externalId:'football-import-'+c+'-example-1',league,season:'2026-27',round,home:'測試隊'+team+'甲',away:'測試隊'+team+'乙',homeId:'football-test-'+c+'-a',awayId:'football-test-'+c+'-b',startAt:'2027-03-15T18:00:00+08:00',updatedAt:status==='scheduled'||status==='postponed'?'2027-03-14T10:00:00+08:00':'2027-03-15T19:00:00+08:00',status,homeScore:score?.[0]??null,awayScore:score?.[1]??null,halfTime:ht,progress}};
 const pl=e('英超','英',25,'postponed',null,null,null);
 const pd=e('西甲','西',25,'scheduled',null,null,null);
 const bl=e('德甲','德',24,'live',[1,0],{home:1,away:0},{phase:'second',minute:55,added:0});
 const sa=e('義甲','義',25,'scheduled',null,null,null);
 const fl=e('法甲','法',24,'live',[0,0],{home:0,away:0},{phase:'half',minute:45,added:0});
 const plNext={...pl,status:'scheduled',startAt:'2027-03-16T18:00:00+08:00',updatedAt:'2027-03-15T12:00:00+08:00'};
 const blNext={...bl,status:'final',homeScore:1,awayScore:1,progress:null,updatedAt:'2027-03-15T20:15:00+08:00'};
 return {baseline:footballCandidateJSON([pl,pd,bl,fl]),candidate:footballCandidateJSON([plNext,pd,sa,blNext,sa])};
}
