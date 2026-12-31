// Beta 49: bounded, server-only, keyless OpenLigaDB candidate research.
// No public feed or use in settlement. The API is community maintained.
import {taipeiDate} from '../public/contract.mjs';
export const BASE='https://api.openligadb.de';
export const SEASON=2026;
export const MAX_REQUESTS=6,MAX_BYTES=4_000_000;
export const TARGETS=Object.freeze([
 {league:'英超',names:/^(?:english )?(?:premier league|englische premier league|england premier league|epl)(?: england)?$/i},
 {league:'西甲',names:/^(?:spanish )?(?:la liga|laliga|primera división|primera division|spanische primera división|la liga ea sports)(?: spanien)?$/i},
 {league:'德甲',names:/^(?:1\.?\s*(?:fußball[- ]|fussball[- ])?bundesliga|german bundesliga)(?: deutschland)?$/i},
 {league:'義甲',names:/^(?:italian |italienische )?serie a(?: enilive| italien)?$/i},
 {league:'法甲',names:/^(?:french |französische )?ligue 1(?: mcdonald.s| frankreich)?$/i},
]);
const fail=code=>{throw Error(code)}, id=v=>Number.isSafeInteger(v)&&v>0;
const stamp=v=>typeof v==='string'&&/T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const clean=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=150&&!/[\u0000-\u001f\u007f]/.test(v);
const score=v=>Number.isSafeInteger(v)&&v>=0&&v<=30;
const sameSeason=v=>v===SEASON||v===String(SEASON);
const name=v=>v.replace(/\s*\(?2026\s*[-/–]\s*(?:20)?27\)?\s*$/,'').trim().replace(/\s+/g,' ');
export function selectLeagues(rows){
 if(!Array.isArray(rows)||rows.length>5000)fail('INVALID_CATALOG');
 return TARGETS.map(t=>{
   const hits=rows.filter(r=>r&&id(r.leagueId)&&sameSeason(r.leagueSeason)&&r.sport?.sportId===1&&clean(r.leagueName)&&typeof r.leagueShortcut==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(r.leagueShortcut)&&t.names.test(name(r.leagueName)));
   const candidates=hits.map(r=>({id:r.leagueId,shortcut:r.leagueShortcut,name:r.leagueName}));
   return {league:t.league,selection:candidates.length===1?'one-candidate':candidates.length?'ambiguous':'missing',candidates};
 });
}
export function normalizeMatch(m,selected,observedAt){
 if(!m||!stamp(observedAt)||!id(m.matchID)||m.leagueId!==selected.id||!sameSeason(m.leagueSeason)||m.leagueShortcut!==selected.shortcut||!id(m.team1?.teamId)||!id(m.team2?.teamId)||m.team1.teamId===m.team2.teamId||!clean(m.team1.teamName)||!clean(m.team2.teamName)||typeof m.matchIsFinished!=='boolean'||!Array.isArray(m.matchResults)||m.matchResults.length>20)fail('INVALID_MATCH');
 // Only explicitly timezone-qualified UTC kickoff. Do not guess source-local timezone.
 const startAt=stamp(m.matchDateTimeUTC)?new Date(m.matchDateTimeUTC).toISOString():null;
 // Prefer provider's semantic resultTypeKind; don't guess based on numeric resultTypeID.
 const slots=m.matchResults.filter(r=>r.resultTypeKind==='After90Minutes');
 const possible=slots.length===1&&score(slots[0].pointsTeam1)&&score(slots[0].pointsTeam2)?[slots[0].pointsTeam1,slots[0].pointsTeam2]:null;
 const past=startAt!==null&&Date.parse(startAt)<=Date.parse(observedAt);
 // matchIsFinished=false is NOT proof of a live game; zero/placeholder slots are not a live score.
 const state=m.matchIsFinished&&past&&possible?'source-final':m.matchIsFinished?'pending':!startAt||past?'unfinished-unknown':'scheduled';
 return {source:'OpenLigaDB',providerId:m.matchID,home:m.team1.teamName,away:m.team2.teamName,startAt,date:startAt?taipeiDate(new Date(startAt)):null,state,finalScore:state==='source-final'?possible:null,observedAt,clock:null,publishable:false,settlementAllowed:false};
}
export function assessMatches(rows,selected,observedAt){
 if(!Array.isArray(rows)||rows.length>500)fail('INVALID_MATCH_LIST');
 const ids=new Set(),result=[];
 let invalid=0;
 for(const m of rows){try{const v=normalizeMatch(m,selected,observedAt);if(ids.has(v.providerId))fail('DUPLICATE_MATCH');ids.add(v.providerId);result.push(v)}catch{invalid++}}
 const today=taipeiDate(new Date(observedAt)),tomorrow=taipeiDate(new Date(Date.parse(observedAt)+86400000));
 const past7=Date.parse(observedAt)-7*86400000;
 const recent=result.filter(x=>x.startAt&&Date.parse(x.startAt)>=past7&&Date.parse(x.startAt)<=Date.parse(observedAt));
 const night=result.filter(x=>[today,tomorrow].includes(x.date)).sort((a,b)=>a.startAt.localeCompare(b.startAt));
 return {total:rows.length,valid:result.length,invalid,missingTime:result.filter(x=>!x.startAt).length,recent7:recent.length,recentFinal:recent.filter(x=>x.state==='source-final').length,sourceFinal:result.filter(x=>x.state==='source-final').length,unfinishedPast:result.filter(x=>x.state==='unfinished-unknown').length,nightCount:night.length,night:night.slice(0,24),clockAvailable:false,publishable:false};
}
async function bounded(r){
 if(!r.ok)fail(r.status===429?'RATE_LIMIT':'UPSTREAM_HTTP_ERROR');
 if(!r.body?.getReader)fail('INVALID_BODY');
 const size=Number(r.headers?.get('content-length')??0);if(size>MAX_BYTES)fail('OVERSIZE');
 const reader=r.body.getReader(),chunks=[];let bytes=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>MAX_BYTES)fail('OVERSIZE');chunks.push(value)}}finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{fail('INVALID_JSON')}
}
export async function probeOpenLiga({fetcher=fetch,clock=()=>Date.now()}={}){
 const started=clock();let requests=0;
 async function get(path){
  if(++requests>MAX_REQUESTS)fail('REQUEST_LIMIT');
  if(!/^\/(?:getavailableleagues\/2026|getmatchdata\/[a-zA-Z0-9_-]{1,40}\/2026)$/.test(path))fail('INVALID_PATH');
  return bounded(await fetcher(BASE+path,{headers:{Accept:'application/json','User-Agent':'ARENA-PULSE-Beta49/0.49 (+https://arena-pulse-omega.vercel.app; https://github.com/sas7891322)'},redirect:'error',signal:AbortSignal.timeout(9000)}));
 }
 const catalog=await get('/getavailableleagues/2026'),leagues=selectLeagues(catalog);
 // Diagnostic only: ambiguous/nearby names are never selected or fetched.
 const nearby=catalog.filter(r=>r&&clean(r.leagueName)&&/(premier league|la liga|laliga|primera divisi|bundesliga|serie a|ligue 1)/i.test(r.leagueName)).slice(0,40).map(r=>({name:r.leagueName,season:r.leagueSeason,sport:r.sport?.sportId,shortcut:typeof r.leagueShortcut==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(r.leagueShortcut)?r.leagueShortcut:null}));
 for(const entry of leagues){
  if(entry.selection!=='one-candidate')continue;
  const s=entry.candidates[0];
  try{const rows=await get('/getmatchdata/'+s.shortcut+'/2026');entry.coverage=assessMatches(rows,s,new Date(clock()).toISOString());}
  catch(e){entry.error=/^[A-Z_]+$/.test(e.message)?e.message:'NETWORK_OR_INVALID_DATA';break} // stop on access or network failure, no retry
 }
 return {schema:'arena-pulse-openliga-probe-v1',source:'OpenLigaDB',license:'ODbL-1.0',observedAt:new Date(clock()).toISOString(),startedAt:new Date(started).toISOString(),requests,catalogCount:catalog.length,nearby,leagues,publishable:false,settlementAllowed:false};
}
