// Beta 20: offline synthetic candidate validation, never writes or fetches external data.
import {normalizeBaseballGame,baseballLeagues} from './baseball-core.mjs';
import {assertSourceAllowed} from './sources.mjs';
export const MAX_BASEBALL_BYTES=256*1024,MAX_BASEBALL_ROWS=100;
const kind='arena-pulse-baseball-candidate';
const keys=['externalId','league','home','away','homeId','awayId','startAt','updatedAt','status','homeScore','awayScore','gameNumber','regulationInnings','progress','innings'];
const exact=(v,k)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const fail=code=>{throw Error(code)};
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const raw=e=>Object.fromEntries(keys.map(k=>[k,e[k]]));
const demoName=n=>typeof n==='string'&&/^測試隊[^\s].{0,35}$/u.test(n)&&n.trim()===n;
function json(text){if(typeof text!=='string'||new TextEncoder().encode(text).length>MAX_BASEBALL_BYTES)fail('SIZE_LIMIT');try{return JSON.parse(text)}catch{fail('INVALID_JSON')}}
function checkHeader(d,k){if(!exact(d,k)||d.version!==1)fail('INVALID_HEADER');if(d.source!=='demo'||d.demo!==true)fail('SOURCE_BLOCKED');assertSourceAllowed(d.source,'demo')}
const hasStarted=e=>e.homeScore!==null||e.progress!==null||e.innings.length>0;
function normalizeRow(row){
 if(!exact(row,keys)||!baseballLeagues.includes(row.league))fail('INVALID_FIELDS');
 const l=row.league.toLowerCase();
 if(!new RegExp('^baseball-import-'+l+'-[A-Za-z0-9_-]{1,48}$').test(row.externalId)||[row.homeId,row.awayId].some(id=>typeof id!=='string'||!new RegExp('^baseball-test-'+l+'-[A-Za-z0-9_-]{1,48}$').test(id)))fail('INVALID_DEMO_ID');
 if(!demoName(row.home)||!demoName(row.away))fail('INVALID_DEMO_TEAM');
 if(row.progress!==null&&!exact(row.progress,['inning','half']))fail('INVALID_PROGRESS');
 if(!Array.isArray(row.innings)||row.innings.some(i=>!exact(i,['inning','homeRuns','awayRuns'])))fail('INVALID_INNINGS');
 let e;try{e=normalizeBaseballGame({...row,sport:'baseball',source:'demo',demo:true})}catch{fail('INVALID_GAME')}
 if(hasStarted(e)&&e.updatedAt<e.startAt)fail('INVALID_TIME');
 const last=e.innings.at(-1);
 if(e.status==='final'&&last?.homeRuns===null&&e.homeScore<=e.awayScore)fail('INVALID_GAME');
 if(e.progress){
  const p=e.progress;
  if(last?.inning===p.inning&&['top','middle'].includes(p.half)&&last.homeRuns!==null)fail('INVALID_PROGRESS');
  if(['bottom','end','middle'].includes(p.half)&&last?.inning!==p.inning)fail('INVALID_PROGRESS');
  if(p.half==='end'&&last?.homeRuns===null)fail('INVALID_PROGRESS');
 }
 return e;
}
function checkIdentity(events,{slots=true}={}){
 const byId=new Map(),byName=new Map(),bySlot=new Map();
 for(const e of events){
  for(const [id,name] of [[e.homeId,e.home],[e.awayId,e.away]]){
   const n=e.league+'|'+name.normalize('NFKC').toLowerCase();
   if(byId.has(id)&&byId.get(id)!==name)fail('TEAM_ID_CONFLICT');
   if(byName.has(n)&&byName.get(n)!==id)fail('TEAM_NAME_CONFLICT');
   byId.set(id,name);byName.set(n,id);
  }
  if(slots){
   const k=[e.league,e.date,...[e.homeId,e.awayId].sort(),e.gameNumber].join('|');
   if(bySlot.has(k)&&bySlot.get(k)!==e.id)fail('AMBIGUOUS_GAME');
   bySlot.set(k,e.id);
  }
 }
}
export function parseBaseballCandidate(text,{allowEmpty=false}={}){
 const d=json(text);checkHeader(d,['kind','version','source','demo','events']);if(d.kind!==kind)fail('INVALID_HEADER');
 if(!Array.isArray(d.events)||d.events.length>MAX_BASEBALL_ROWS||(!allowEmpty&&!d.events.length))fail('ROW_LIMIT');
 const seen=new Map();
 for(const r of d.events){const e=normalizeRow(r),old=seen.get(e.id);if(old&&!eq(old,e))fail('DUPLICATE_CONFLICT');seen.set(e.id,e)}
 const events=[...seen.values()].sort((a,b)=>a.id.localeCompare(b.id));checkIdentity(events);
 return Object.freeze({events:Object.freeze(events),duplicates:d.events.length-events.length});
}
export const baseballCandidateJSON=events=>JSON.stringify({kind,version:1,source:'demo',demo:true,events:events.map(raw)},null,2);
const transitions={scheduled:['scheduled','live','final','postponed','delayed','cancelled','unknown'],live:['live','final','suspended','delayed','abandoned'],postponed:['postponed','scheduled','cancelled'],delayed:['delayed','scheduled','live','final','postponed','cancelled','suspended','abandoned'],suspended:['suspended','live','final','abandoned'],unknown:['unknown','scheduled','live','final','postponed','cancelled','delayed','suspended','abandoned'],final:['final'],cancelled:['cancelled'],abandoned:['abandoned']};
const terminal=['final','cancelled','abandoned'];
const halfRank={top:0,middle:1,bottom:2,end:3};
const progressIndex=p=>p?4*(p.inning-1)+halfRank[p.half]:null;
function validateUpdate(old,e){
 if(e.updatedAt<old.updatedAt)fail('STALE_REVISION');
 if(eq(old,e))return false;
 if(e.updatedAt===old.updatedAt)fail('REVISION_CONFLICT');
 if(['league','homeId','awayId','gameNumber','regulationInnings'].some(k=>old[k]!==e[k]))fail('IDENTITY_CONFLICT');
 if(!transitions[old.status].includes(e.status))fail('STATUS_REGRESSION');
 if(terminal.includes(old.status)&&keys.some(k=>k!=='updatedAt'&&!eq(old[k],e[k])))fail('TERMINAL_CORRECTION');
 if(hasStarted(old)){
  if(e.startAt!==old.startAt)fail('STARTED_TIME_CHANGE');
  if(e.homeScore===null||e.awayScore===null||e.homeScore<old.homeScore||e.awayScore<old.awayScore)fail('SCORE_REGRESSION');
  if(e.innings.length<old.innings.length)fail('INNING_REGRESSION');
  if(old.progress&&e.progress&&progressIndex(e.progress)<progressIndex(old.progress))fail('INNING_REGRESSION');
  for(let i=0;i<old.innings.length;i++){
   const a=old.innings[i],b=e.innings[i];
   if(i<old.innings.length-1||old.progress&&(a.inning<old.progress.inning||a.inning===old.progress.inning&&old.progress.half==='end')){if(!eq(a,b))fail('INNING_CORRECTION')}
   else if(old.progress&&a.inning===old.progress.inning&&['middle','bottom','end'].includes(old.progress.half)&&a.awayRuns!==b.awayRuns)fail('INNING_CORRECTION');
   else if(b.awayRuns<a.awayRuns||a.homeRuns!==null&&(b.homeRuns===null||b.homeRuns<a.homeRuns))fail('INNING_REGRESSION');
  }
 }
 return true;
}
export function reviewBaseballCandidates(baseText,candidateText){
 const base=parseBaseballCandidate(baseText,{allowEmpty:true}),candidate=parseBaseballCandidate(candidateText);
 checkIdentity([...base.events,...candidate.events],{slots:false});
 const merged=new Map(base.events.map(e=>[e.id,e])),changes=[];
 for(const event of candidate.events){
  const old=merged.get(event.id);
  const type=!old?'new':validateUpdate(old,event)?'updated':'unchanged';
  changes.push(Object.freeze({type,event,...(old&&type==='updated'?{previous:old}:{})}));
  merged.set(event.id,event);
 }
 if(merged.size>MAX_BASEBALL_ROWS)fail('ROW_LIMIT');
 const result=[...merged.values()].sort((a,b)=>a.id.localeCompare(b.id));checkIdentity(result);
 // New ID after postponement may be a makeup; no guessing or automatic replacement.
 const warnings=[];
 for(const {type,event:e} of changes)if(type==='new')for(const old of base.events)if(old.status==='postponed'&&e.league===old.league&&e.gameNumber===old.gameNumber&&[e.homeId,e.awayId].sort().join('|')===[old.homeId,old.awayId].sort().join('|'))warnings.push(Object.freeze({oldId:old.id,newId:e.id}));
 const mentioned=new Set(candidate.events.map(e=>e.id));
 const summary={new:changes.filter(c=>c.type==='new').length,updated:changes.filter(c=>c.type==='updated').length,unchanged:changes.filter(c=>c.type==='unchanged').length,preserved:base.events.filter(e=>!mentioned.has(e.id)).length,duplicates:base.duplicates+candidate.duplicates,total:result.length};
 return Object.freeze({summary:Object.freeze(summary),changes:Object.freeze(changes),warnings:Object.freeze(warnings),baseline:base.events,candidate:candidate.events,merged:Object.freeze(result)});
}
export function exportBaseballReview(baseText,candidateText,confirmed=false){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 const r=reviewBaseballCandidates(baseText,candidateText);
 if(r.warnings.length)fail('AMBIGUOUS_MAKEUP');
 return JSON.stringify({kind:'arena-pulse-baseball-pending-review',version:1,source:'demo',demo:true,publication:'not-approved-not-published',summary:r.summary,baseline:r.baseline.map(raw),candidate:r.candidate.map(raw),merged:r.merged.map(raw)},null,2);
}
// BALLDONTLIE Games documented fields. A synthetic-only fixture envelope supplies observation
// time, game number and half when needed; never infer these from uncertain display strings.
const stateMap={scheduled:'scheduled',in_progress:'live',final:'final',postponed:'postponed',canceled:'cancelled',delayed:'delayed',suspended:'suspended',abandoned:'abandoned',unknown:'unknown'};
const numericID=v=>Number.isSafeInteger(v)&&v>0;
const run=v=>Number.isSafeInteger(v)&&v>=0;
function mlbLine(h,a){
 if(!exact(h,['runs','inning_scores'])||!exact(a,['runs','inning_scores'])||!run(h.runs)||!run(a.runs)||!Array.isArray(h.inning_scores)||!Array.isArray(a.inning_scores)||h.inning_scores.length>50||a.inning_scores.length>50)fail('INVALID_MLB_LINE');
 const hs=h.inning_scores,as=a.inning_scores;
 if(!hs.every(run)||!as.every(run)||hs.length>as.length||as.length-hs.length>1||hs.reduce((s,v)=>s+v,0)!==h.runs||as.reduce((s,v)=>s+v,0)!==a.runs)fail('INVALID_MLB_LINE');
 return as.map((awayRuns,i)=>({inning:i+1,awayRuns,homeRuns:hs[i]??null}));
}
export function convertMlbFixture(text){
 const d=json(text);checkHeader(d,['kind','version','source','demo','observedAt','records']);
 if(d.kind!=='arena-pulse-mlb-offline-fixture'||typeof d.observedAt!=='string'||!Array.isArray(d.records)||!d.records.length||d.records.length>MAX_BASEBALL_ROWS)fail('INVALID_HEADER');
 const rows=d.records.map(x=>{
  if(!exact(x,['game','gameNumber','half']))fail('INVALID_MLB_FIXTURE');
  const g=x.game;
  if(!exact(g,['id','date','home_team','away_team','home_team_data','away_team_data','status_state','period'])||!numericID(g.id)||!Object.hasOwn(stateMap,g.status_state))fail('INVALID_MLB_FIXTURE');
  for(const t of [g.home_team,g.away_team])if(!exact(t,['id','display_name'])||!numericID(t.id)||!demoName(t.display_name))fail('INVALID_DEMO_TEAM');
  const status=stateMap[g.status_state],unplayed=['scheduled','postponed','cancelled','unknown'].includes(status);
  let innings=[],homeScore=null,awayScore=null,progress=null;
  if(unplayed){
   // Provider placeholders may be null or 0 with no innings; never treat them as a played score.
   for(const t of [g.home_team_data,g.away_team_data])if(t!==null&&(!exact(t,['runs','inning_scores'])||![0,null].includes(t.runs)||!Array.isArray(t.inning_scores)||t.inning_scores.length))fail('UNPLAYED_HAS_SCORE');
   if(x.half!==null)fail('INVALID_PROGRESS');
  }else{
   innings=mlbLine(g.home_team_data,g.away_team_data);homeScore=g.home_team_data.runs;awayScore=g.away_team_data.runs;
   if(x.half!==null){if(!['top','bottom','middle','end'].includes(x.half)||!Number.isSafeInteger(g.period)||g.period<1||g.period>50)fail('INVALID_PROGRESS');progress={inning:g.period,half:x.half}}
   if(status==='live'&&!progress)fail('LIVE_PROGRESS_REQUIRED');
  }
  const id=t=>'baseball-test-mlb-'+t.id;
  return {externalId:'baseball-import-mlb-'+g.id,league:'MLB',home:g.home_team.display_name,away:g.away_team.display_name,homeId:id(g.home_team),awayId:id(g.away_team),startAt:g.date,updatedAt:d.observedAt,status,homeScore,awayScore,gameNumber:x.gameNumber,regulationInnings:9,progress,innings};
 });
 const output=baseballCandidateJSON(rows);parseBaseballCandidate(output);return output;
}
export function demoBaseballImport(){
 const start='2027-03-15T18:35:00+08:00',updated='2027-03-14T10:00:00+08:00';
 const e={externalId:'baseball-import-cpbl-example-1',league:'CPBL',home:'測試隊甲',away:'測試隊乙',homeId:'baseball-test-cpbl-a',awayId:'baseball-test-cpbl-b',startAt:start,updatedAt:updated,status:'postponed',homeScore:null,awayScore:null,gameNumber:1,regulationInnings:9,progress:null,innings:[]};
 const p={...e,status:'scheduled',startAt:'2027-03-16T17:00:00+08:00',updatedAt:'2027-03-15T12:00:00+08:00'};
 const n={...p,externalId:'baseball-import-cpbl-example-2',gameNumber:2,startAt:'2027-03-16T20:00:00+08:00'};
 const keep={...e,externalId:'baseball-import-cpbl-example-3',home:'測試隊丙',away:'測試隊丁',homeId:'baseball-test-cpbl-c',awayId:'baseball-test-cpbl-d',status:'scheduled'};
 return {baseline:baseballCandidateJSON([e,keep]),candidate:baseballCandidateJSON([p,n,n])};
}
export function demoMlbFixture(){
 const home_team={id:90001,display_name:'測試隊戊'},away_team={id:90002,display_name:'測試隊己'};
 const game={id:990001,date:'2027-03-15T16:05:00Z',home_team,away_team,home_team_data:{runs:5,inning_scores:[1,0,2,0,0,0,2,0]},away_team_data:{runs:3,inning_scores:[0,1,0,2,0,0,0,0,0]},status_state:'final',period:9};
 return JSON.stringify({kind:'arena-pulse-mlb-offline-fixture',version:1,source:'demo',demo:true,observedAt:'2027-03-16T01:00:00Z',records:[{game,gameNumber:1,half:null},{game:{...game,id:990002,date:'2027-03-16T03:05:00Z',home_team_data:null,away_team_data:null,status_state:'scheduled',period:0},gameNumber:2,half:null}]},null,2);
}
