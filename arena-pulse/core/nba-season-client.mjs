import {applySeasonPage,checkSeason,checkGame,checkSeasonArchive,upcomingWindow,rollingDateRange,archiveDate} from '../public/nba-season-core.mjs';
import {taipeiDate,validateDate} from '../public/contract.mjs';
import {gamePeriod,readGameClock} from './nba-clock.mjs';
const API='https://api.balldontlie.io/v1/games';
const statusMap={scheduled:'scheduled',in_progress:'live',final:'final',postponed:'postponed',canceled:'cancelled',cancelled:'cancelled',delayed:'delayed',suspended:'suspended',abandoned:'abandoned'};
function statusOf(g){
 if(g.postponed===true)return 'postponed';
 if(typeof g.status_state==='string'&&Object.hasOwn(statusMap,g.status_state))return statusMap[g.status_state];
 const s=String(g.status??'').trim();
 if(/^final(?:\s|\/|$)/i.test(s))return 'final';
 if(/^(?:\d(?:st|nd|rd|th) Qtr|Halftime|\d*OT)$/i.test(s))return 'live';
 if(/^\d{1,2}:\d{2}\s*(?:am|pm)\s+ET$/i.test(s))return 'scheduled';
 if(/^(?:postponed|canceled|cancelled|delayed|suspended|abandoned)$/i.test(s))return statusMap[s.toLowerCase()];
 return 'unknown';
}
const normalizeTime=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
export function normalizeGame(g,season,observedAt){
 if(g.season!==season)throw Error('UNEXPECTED_PROVIDER_SEASON');
 const status=statusOf(g),date=validateDate(g.date),period=gamePeriod(g.period);
 const clock=readGameClock(g,status).remaining;
 const stage=({regular:'例行賽',playoffs:'季後賽',playin:'附加賽',ist:'NBA 盃',preseason:'季前賽'})[g.season_type]??(g.postseason===true?'季後賽':g.postseason===false?'例行賽':'賽事類型未確認');
 const team=t=>({id:t?.id,name:t?.full_name});
 return checkGame({id:g.id,season,sourceDate:date,startAt:normalizeTime(g.datetime),home:team(g.home_team),away:team(g.visitor_team),status,homeScore:status==='scheduled'?null:g.home_team_score??null,awayScore:status==='scheduled'?null:g.visitor_team_score??null,stage,period,clock,observedAt},season,Date.parse(observedAt));
}
export async function collectSeasonPage({archive,key,confirmedFree=false,fetcher=globalThis.fetch,clock=Date.now,upcoming=false}={}){
 if(confirmedFree!==true||typeof key!=='string'||!key.trim())throw Error('FREE_PLAN_AND_KEY_REQUIRED');
 checkSeasonArchive(archive,{now:clock()});if(archive.complete)throw Error('SCAN_COMPLETE');
 const url=new URL(API);url.searchParams.set('per_page','100');url.searchParams.append('seasons[]',String(checkSeason(archive.season)));
 const window=upcoming?upcomingWindow(archive.scanStartedAt):null;
 if(window){url.searchParams.set('start_date',window.startDate);url.searchParams.set('end_date',window.endDate)}
 if(archive.cursor!==null)url.searchParams.set('cursor',String(archive.cursor));
 let res;try{res=await fetcher(url,{headers:{Authorization:key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(12000)})}catch{throw Error('NETWORK_ERROR')}
 if(!res.ok)throw Error(res.status===429?'RATE_LIMIT':[401,403].includes(res.status)?'AUTH_OR_PLAN_DENIED':'UPSTREAM_HTTP_ERROR');
 const p=await res.json(),meta=p?.meta;
 if(!meta||!Array.isArray(p.data)||p.data.length>100||!Number.isSafeInteger(meta.per_page)||meta.per_page<1||meta.per_page>100||p.data.length>meta.per_page||(!Object.hasOwn(meta,'next_cursor')&&p.data.length>=meta.per_page))throw Error('INCOMPLETE_PAGINATION');
 if(window&&p.data.some(g=>typeof g.date!=='string'||g.date<window.startDate||g.date>window.endDate))throw Error('UNEXPECTED_PROVIDER_WINDOW');
 const observedAt=new Date(clock()).toISOString(),nextCursor=meta.next_cursor??null;
 const range=window?rollingDateRange(taipeiDate(new Date(archive.scanStartedAt))):null;
 const games=p.data.map(g=>normalizeGame(g,archive.season,observedAt)).filter(g=>!range||archiveDate(g)>=range.startDate&&archiveDate(g)<=range.endDate);
 return applySeasonPage(archive,{cursor:archive.cursor,nextCursor,observedAt,games},{now:clock()});
}
