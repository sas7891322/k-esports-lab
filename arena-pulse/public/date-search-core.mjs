export const DATE_GROUPS=Object.freeze(['nba','mlb','cpbl','football','lol']);
export const DATE_LABELS=Object.freeze({nba:'NBA',mlb:'MLB',cpbl:'CPBL',football:'足球五大聯賽',lol:'英雄聯盟'});
export const DATE_SOURCES=Object.freeze({nba:'BALLDONTLIE／既有 NBA 保存檔',mlb:'Retrosheet',cpbl:'野球革命開放歷史檔',football:'OpenFootball · CC0',lol:'ChainCC · CC BY 4.0'});
export const DATE_BASIS=Object.freeze({nba:'台灣日期（有可靠時間）；無時間另列來源日期',mlb:'球場當地日期',cpbl:'台灣日期',football:'聯賽當地日期',lol:'台灣日期（來源 UTC 轉換）'});
export const DATE_RANGE={min:'1871-01-01',max:'2099-12-31'};
export function validSearchDate(value){return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&value>=DATE_RANGE.min&&value<=DATE_RANGE.max&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value}
export function dateYear(d){if(!validSearchDate(d))throw Error('Invalid selected date');return Number(d.slice(0,4))}
export function nbaSeasonOn(d){return dateYear(d)-(Number(d.slice(5,7))<9?1:0)}
export function footballSeasonOn(d){return dateYear(d)-(Number(d.slice(5,7))<7?1:0)}
export function shiftDate(d,n){if(!validSearchDate(d)||!Number.isSafeInteger(n))return d;const next=new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);return validSearchDate(next)?next:d}
export function groupFromSport(s,league='all'){return s==='basketball'?'nba':s==='football'||s==='lol'?s:s==='baseball'&&['MLB','CPBL'].includes(league)?league.toLowerCase():s==='baseball'?'baseball':'all'}
export function selectedGroups(value){return value==='baseball'?['mlb','cpbl']:DATE_GROUPS.includes(value)?[value]:[...DATE_GROUPS]}
export const validScope=s=>['all','baseball',...DATE_GROUPS].includes(s);
export function dateCenterHref(d,scope='all'){if(!validSearchDate(d))throw Error('Invalid selected date');return '/date-search.html?'+new URLSearchParams({date:d,sport:validScope(scope)?scope:'all'})}
export function liveDateHref(d,scope='all'){if(!validSearchDate(d))throw Error('Invalid selected date');const sport=scope==='nba'?'basketball':['mlb','cpbl','baseball'].includes(scope)?'baseball':['football','lol'].includes(scope)?scope:'all',league=scope==='nba'?'NBA':scope==='mlb'?'MLB':scope==='cpbl'?'CPBL':'all';return '/#home?'+new URLSearchParams({date:d,sport,league,status:'all'})}
export function archiveDateHref(group,date,season){
 const y=dateYear(date),p={date};
 if(group==='nba'){p.season=String(nbaSeasonOn(date));if(nbaSeasonOn(date)>=1946&&nbaSeasonOn(date)<=2014)return '/nba-classic.html?'+new URLSearchParams(p);p.mode='all';return '/nba-seasons.html?'+new URLSearchParams(p)}
 if(group==='mlb')return y>2026?liveDateHref(date,'mlb'):'/mlb-history.html?'+new URLSearchParams(p);
 if(group==='cpbl')return '/cpbl-history.html?'+new URLSearchParams(p);
 if(group==='football'){if(date>='2026-07-01')return liveDateHref(date,'football');p.season=String(Number.isInteger(season)?season:Math.min(2025,Math.max(2000,footballSeasonOn(date))));return '/football-archive.html?'+new URLSearchParams(p)}
 if(group==='lol')return y>2026?liveDateHref(date,'lol'):'/lol-2026-archive.html?'+new URLSearchParams(p);
 throw Error('Invalid archive group')
}
export function archiveQueryDate(search,min,max){const d=new URLSearchParams(search).get('date');return validSearchDate(d)&&d>=min&&d<=max?d:''}
export function historyScope(group,d){const y=dateYear(d);return group==='mlb'?y>=1871:group==='cpbl'?y>=2025:group==='lol'?y>=2014:group==='football'?d>='2000-07-01':group==='nba'?d>='1946-09-01':true}
export function footballCandidateYears(d,index){return Object.entries(index.seasons).filter(([,m])=>m.first<=d&&d<=m.last).map(([y])=>Number(y))}
export function matchingRows(rows,d,field){return rows.filter(r=>r[field]===d)}
export function searchRows(rows,query){const q=String(query??'').trim().normalize('NFKC').toLowerCase();return rows.filter(r=>!q||[r.left,r.right,r.league].some(s=>String(s).normalize('NFKC').toLowerCase().includes(q)))}

