// Data source: 野球革命 rebas.tw, ODC-By 1.0, release v0.1.1-2026.
import {baseballDate,baseballLocalTime} from './baseball-source.mjs';
export const CPBL_SOURCE='野球革命 rebas.tw 開放資料';
export const CPBL_RELEASE='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/v0.1.1-2026';
export const CPBL_LICENSE='https://opendatacommons.org/licenses/by/1-0/';
const teamMap={LH4lt:['台鋼雄鷹','cpbl-team-AKP'],TPKQm:['富邦悍將','cpbl-team-AEO'],'1zODE':['樂天桃猿','cpbl-team-AJL'],HCHks:['中信兄弟','cpbl-team-ACN'],hThSB:['統一7-ELEVEn獅','cpbl-team-ADD'],'0MJKt':['味全龍','cpbl-team-AAA']};
const series2026={regular:'CPBL-2026-oB',challenge:'CPBL-2026-YQ',taiwan_series:'CPBL-2026-LU'};
const seasonYear=id=>typeof id==='string'?Number(/^CPBL-(20\d{2})-[A-Za-z0-9]{1,12}$/.exec(id)?.[1]):NaN;
const releaseYear=tag=>typeof tag==='string'?Number(/^v\d+\.\d+\.\d+-(20\d{2})$/.exec(tag)?.[1]):NaN;
const validSeries=(id,type,year)=>Number.isSafeInteger(year)&&Object.hasOwn(series2026,type)&&seasonYear(id)===year&&(year!==2026||series2026[type]===id);

const check=(ok,msg)=>{if(!ok)throw new Error(msg)};
const int=v=>Number.isSafeInteger(v)&&v>=0;
const stamp=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(s)&&Number.isFinite(Date.parse(s));
function teamId(id,name){const t=teamMap[id];check(t&&t[0]===name,'Unmapped CPBL source team');return t[1]}
function score(v){check(Array.isArray(v)&&v.length>=9&&v.length<=40&&v.every(x=>typeof x==='string'&&/^(0|[1-9]\d*)$/.test(x)&&int(Number(x))),'Incomplete CPBL inning score');return v.map(Number)}
const total=arr=>arr.reduce((a,b)=>a+b,0);
export function normalizeCpblFinal(row,observedAt){
 const year=seasonYear(row?.seasonId);
 check(stamp(observedAt)&&row&&validSeries(row.seasonId,row.type,year)&&int(row.seq)&&row.seq>0&&row.seq<=(row.type==='regular'?500:9),'Invalid CPBL game identity');
 const homeId=teamId(row.homeTeamId,row.homeTeam),awayId=teamId(row.awayTeamId,row.awayTeam);
 check(homeId!==awayId&&typeof row.date==='string'&&/^20\d\d-\d\d-\d\d \d\d:\d\d$/.test(row.date)&&row.date.startsWith(year+'-'),'Invalid CPBL date/team');
 const [date,time]=row.date.split(' '),startAt=new Date(date+'T'+time+':00+08:00').toISOString();
 check(baseballDate(startAt)===date&&baseballLocalTime(startAt)===time&&Date.parse(startAt)<Date.parse(observedAt),'Invalid CPBL local date/time');
 const homeInnings=score(row.homeScores),awayInnings=score(row.awayScores);
 // Only completed playoff archive rows with full recorded line scores and decisive result.
 check(homeInnings.length===awayInnings.length&&total(homeInnings)!==total(awayInnings),'Incomplete or tied source line score');
 return {id:'rebas-cpbl:'+row.seasonId+':'+row.seq,league:'CPBL',source:CPBL_SOURCE,season:year,type:row.type,homeId,awayId,startAt,date,time,status:'final',homeScore:total(homeInnings),awayScore:total(awayInnings),inning:homeInnings.length,half:null,homeInnings,awayInnings,observedAt,revision:null};
}
export function normalizeCpblArchive(raw){
 check(raw?.source===CPBL_SOURCE&&Number.isSafeInteger(releaseYear(raw.release))&&stamp(raw.observedAt)&&Array.isArray(raw.raw)&&raw.raw.length<=84,'Invalid CPBL archive');
 const games=raw.raw.map(g=>normalizeCpblFinal(g,raw.observedAt));check(games.every(g=>g.season===releaseYear(raw.release)),'Wrong release season');check(new Set(games.map(g=>g.id)).size===games.length,'Duplicate game');
 return {schema:'arena-cpbl-source-v1',source:CPBL_SOURCE,release:raw.release,observedAt:raw.observedAt,games};
}
export function assertCpblPacket(p){
 check(p?.schema==='arena-cpbl-source-v1'&&p.source===CPBL_SOURCE&&Number.isSafeInteger(releaseYear(p.release))&&stamp(p.observedAt)&&Array.isArray(p.games)&&p.games.length<=1000,'Invalid CPBL packet');
 check(p.archiveFingerprint==null||typeof p.archiveFingerprint==='string'&&/^[0-9a-f]{64}$/.test(p.archiveFingerprint),'Invalid CPBL asset fingerprint');
 const ids=new Set(),allowed=Object.values(teamMap).map(t=>t[1]);
 for(const g of p.games){
  const key=typeof g?.id==='string'?/^rebas-cpbl:(CPBL-20\d{2}-[A-Za-z0-9]{1,12}):([1-9]\d*)$/.exec(g.id):null;
  check(g.league==='CPBL'&&g.source===CPBL_SOURCE&&key&&g.season<=releaseYear(p.release)&&validSeries(key[1],g.type,g.season)&&Number(key[2])<=(g.type==='regular'?500:9)&&!ids.has(g.id)&&allowed.includes(g.homeId)&&allowed.includes(g.awayId)&&g.homeId!==g.awayId&&stamp(g.startAt)&&stamp(g.observedAt)&&Date.parse(g.observedAt)<=Date.parse(p.observedAt)&&g.date===baseballDate(g.startAt)&&g.time===baseballLocalTime(g.startAt)&&g.status==='final'&&g.half===null&&g.date.startsWith(g.season+'-')&&Date.parse(g.startAt)<Date.parse(g.observedAt),'Invalid CPBL saved identity');
  check([g.homeInnings,g.awayInnings].every(a=>Array.isArray(a)&&a.length===g.inning&&a.length>=9&&a.length<=40&&a.every(int))&&g.homeScore===total(g.homeInnings)&&g.awayScore===total(g.awayInnings)&&g.homeScore!==g.awayScore,'Invalid CPBL saved runs');
  if(g.revision!=null){const r=g.revision;check(int(r.homeScore)&&int(r.awayScore)&&r.homeScore!==r.awayScore&&stamp(r.startAt)&&stamp(r.observedAt)&&Date.parse(r.startAt)<Date.parse(r.observedAt)&&Date.parse(r.observedAt)>=Date.parse(g.observedAt)&&Date.parse(r.observedAt)<=Date.parse(p.observedAt),'Invalid CPBL revision')}
  ids.add(g.id);
 }return p;
}
