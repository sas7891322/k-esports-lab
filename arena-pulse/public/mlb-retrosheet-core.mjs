import {baseballTeamDirectory} from './baseball-direct-logo-sources.mjs';
export const RETRO_SOURCE='https://www.retrosheet.org/gamelogs/gl2026.zip';
export const RETRO_ATTRIBUTION='The information used here was obtained free of charge from and is copyrighted by Retrosheet. Interested parties may contact Retrosheet at "www.retrosheet.org".';
const codes=new Map(baseballTeamDirectory.filter(t=>t.league==='MLB').map(t=>[t.abbreviation,t]));
export const retroTeam=code=>codes.get(code);
const validDay=(d,season)=>typeof d==='string'&&d.startsWith(season+'-')&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=99;
const validLines=(a,n)=>Array.isArray(a)&&a.length<=40&&a.every(v=>v===null||integer(v))&&(!a.length||a.reduce((s,v)=>s+(v??0),0)===n);
export function assertRetroPacket(p){
 if(p?.schema!=='arena-mlb-retrosheet-v1'||p.season!==2026||p.source!==RETRO_SOURCE||p.attribution!==RETRO_ATTRIBUTION||p.dateBasis!=='venue-local-date'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')||!Number.isFinite(Date.parse(p.observedAt))||!/^[a-f0-9]{64}$/.test(p.sha256??'')||!Number.isSafeInteger(p.excluded)||p.excluded<0||!Number.isSafeInteger(p.missingLineScores)||p.missingLineScores<0||!Array.isArray(p.rows)||p.rows.length<2200||p.rows.length>2500)throw Error('Invalid historical source packet');
 assertRetroRows(p.rows,{season:2026,min:2200,max:2500,teamsRequired:30,missingExpected:p.missingLineScores});
 return p;
}
export function assertRetroRows(rows,{season,min,max,teamsRequired=null,missingExpected}){
 if(!Number.isSafeInteger(season)||season<2010||season>2026||!Array.isArray(rows)||rows.length<min||rows.length>max||!Number.isSafeInteger(missingExpected)||missingExpected<0)throw Error('Invalid historical rows');
 const seen=new Set(),teams=new Set();let missing=0;
 for(const row of rows){
  if(!Array.isArray(row)||row.length!==9)throw Error('Invalid historical row');
  const [d,n,h,a,hs,as,hi,ai,complete]=row,key=[d,n,h,a].join('|');
  if(!validDay(d,season)||!['0','1','2','3','A','B'].includes(n)||!codes.has(h)||!codes.has(a)||h===a||seen.has(key)||!integer(hs)||!integer(as)||hs===as||!validLines(hi,hs)||!validLines(ai,as)||Boolean(hi.length)!==Boolean(ai.length)||complete!==null&&(!validDay(complete,season)||complete<d))throw Error('Invalid historical fixture');
  seen.add(key);teams.add(h);teams.add(a);if(!hi.length)missing++;
 }
 if((teamsRequired!==null&&teams.size!==teamsRequired)||missing!==missingExpected)throw Error('Incomplete or inconsistent historical coverage');
 return rows;
}
export function filterRetro(p,{month='all',date='',team='all'}={}){
 return p.rows.filter(r=>(month==='all'||r[0].startsWith(month))&&(!date||r[0]===date)&&(team==='all'||r[2]===team||r[3]===team)).sort((a,b)=>b[0].localeCompare(a[0])||a[1].localeCompare(b[1])||a[2].localeCompare(b[2]));
}
