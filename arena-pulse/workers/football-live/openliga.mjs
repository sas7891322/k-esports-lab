import {OPENLIGA_ORIGIN,OPENLIGA_LEAGUES,parseOpenLigaRows,mergeOpenLigaRecord} from '../../public/football-openliga.mjs';
import {footballDisplayGames} from '../../public/football-snapshot.mjs';
import {boundedJson} from '../../public/nba-feed-core.mjs';
import {taipeiDate} from '../../public/contract.mjs';
const HOUR=3600000;
export const OPENLIGA_PERIOD=3*HOUR+7*60000;
export const openLigaPath=key=>Object.hasOwn(OPENLIGA_LEAGUES,key)?'/source/openliga/'+key+'.json':null;
const shift=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
async function get(path,fetcher){
 const res=await fetcher(OPENLIGA_ORIGIN+path,{headers:{Accept:'application/json','User-Agent':'ARENA-PULSE/1.0 (+https://arena-pulse-omega.vercel.app; https://github.com/sas7891322)'},credentials:'omit',redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('OPENLIGA_HTTP_'+res.status);
 return boundedJson(res,4000000);
}
const inWindow=(d,now)=>{const today=taipeiDate(new Date(now));return d>=shift(today,-14)&&d<=shift(today,30)};
export async function collectOpenLiga(key,prior,now=Date.now(),fetcher=fetch){
 const l=OPENLIGA_LEAGUES[key];if(!l)throw Error('OPENLIGA_LEAGUE');
 const checkedAt=new Date(now).toISOString();
 let evidence,markers={...prior?.markers},cursor=prior?.cursor??0;
 if(!prior){
  evidence=parseOpenLigaRows(await get('/getmatchdata/'+key+'/2026',fetcher),key,footballDisplayGames,now);
 }else{
  // Current source rounds plus known results in the rolling window. Round-robin 1 check per 3h,
  // with only a changed round downloaded. Never poll from user requests.
  const groups=[...new Set([...footballDisplayGames.filter(m=>m.league===l.league&&inWindow(m.date,now)).map(m=>m.round),...prior.rows.filter(o=>inWindow(o.date,now)).map(o=>o.round)])].filter(n=>Number.isInteger(n)&&n>=1&&n<=l.rounds).sort((a,b)=>a-b);
  if(!groups.length)return {...prior,checkedAt};
  const round=groups[cursor%groups.length];cursor=(cursor+1)%groups.length;
  const marker=await get('/getlastchangedate/'+key+'/2026/'+round,fetcher);
  if(typeof marker!=='string'||marker.length>80||!Number.isFinite(Date.parse(marker)))throw Error('OPENLIGA_MARKER');
  if(markers[round]===marker)return {...prior,checkedAt,cursor};
  evidence=parseOpenLigaRows(await get('/getmatchdata/'+key+'/2026/'+round,fetcher),key,footballDisplayGames,now,round);markers[round]=marker;
 }
 const records=new Map((prior?.rows??[]).map(o=>[o.id,o]));
 for(const next of evidence){if(!records.has(next.id)&&!inWindow(next.date,now))continue;records.set(next.id,mergeOpenLigaRecord(records.get(next.id),next))}
 return {source:'OpenLigaDB',license:'ODbL-1.0',key,checkedAt,rows:[...records.values()],markers,cursor};
}
