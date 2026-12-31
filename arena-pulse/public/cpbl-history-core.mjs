import {baseballTeamDirectory} from './baseball-direct-logo-sources.mjs';
export const CPBL_HIST_SOURCE='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/v0.1.1-2026';
export const CPBL_HIST_LICENSE='https://opendatacommons.org/licenses/by/1-0/';
const teams=new Map(baseballTeamDirectory.filter(x=>x.league==='CPBL').map(x=>[x.providerId,x]));
export const cpblHistoryTeam=id=>teams.get(id);
const kinds=['regular','challenge','taiwan_series'];
export const cpblHistoryKind=k=>({regular:'例行賽',challenge:'季後挑戰賽',taiwan_series:'台灣大賽'})[k]||'未知賽制';
const int=n=>Number.isSafeInteger(n)&&n>=0&&n<=99;
const day=d=>typeof d==='string'&&/^202[56]-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const time=t=>t===null||typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t);
const sum=a=>a.reduce((s,n)=>s+(n??0),0);
const line=(a,n,home)=>Array.isArray(a)&&a.length>=(home?8:9)&&a.length<=40&&a.every((x,i)=>int(x)||home&&x===null&&i===a.length-1)&&sum(a)===n;
export function assertCpblHistory(p){
 if(p?.schema!=='arena-cpbl-history-v1'||p.release!=='v0.1.1-2026'||p.source!==CPBL_HIST_SOURCE||p.license!=='ODC-By 1.0'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')||!Number.isFinite(Date.parse(p.observedAt))||!Array.isArray(p.assets)||p.assets.length!==6||!Array.isArray(p.rows)||p.rows.length>850||p.rows.length<600)throw Error('Invalid history packet');
 const coverage=new Map();for(const a of p.assets){const k=[a.year,a.kind].join('|');if(![2025,2026].includes(a.year)||!kinds.includes(a.kind)||coverage.has(k)||!/^CPBL-202[56]-(?:(?:Challenge|TaiwanSeries)-)?OpenData\.zip$/.test(a.name??'')||!/^[a-f0-9]{64}$/.test(a.sha256??'')||!Number.isInteger(a.sourceRows)||!Number.isInteger(a.accepted)||!Number.isInteger(a.excluded)||a.accepted+a.excluded!==a.sourceRows||a.excluded<0||a.accepted<1||(a.kind==='regular'?(a.sourceRows<340||a.sourceRows>400||a.accepted<300):a.sourceRows>9))throw Error('Invalid asset coverage');coverage.set(k,{a,n:0});}
 const ids=new Set();for(const r of p.rows){if(!Array.isArray(r)||r.length!==11)throw Error('Invalid row shape');const [id,seq,kind,d,t,h,a,hs,as,hi,ai]=r,y=Number(d?.slice(0,4)),k=[y,kind].join('|'),key=id+':'+seq;const c=coverage.get(k);if(!c||!day(d)||!time(t)||!new RegExp('^CPBL-'+y+'-[A-Za-z0-9]{1,12}$').test(id??'')||!Number.isInteger(seq)||seq<1||seq>(kind==='regular'?500:9)||ids.has(key)||!teams.has(h)||!teams.has(a)||h===a||!int(hs)||!int(as)||!line(hi,hs,true)||!line(ai,as,false)||hi.length>ai.length||ai.length-hi.length>1||((hi.length<ai.length||hi.at(-1)===null)&&hs<=as))throw Error('Invalid historical row');ids.add(key);c.n++;}
 if([...coverage.values()].some(x=>x.n!==x.a.accepted))throw Error('Coverage mismatch');return p;
}
export function filterCpblHistory(p,{year='all',month='all',date='',team='all',kind='all'}={}){return p.rows.filter(r=>(year==='all'||r[3].startsWith(year+'-'))&&(month==='all'||r[3].slice(5,7)===month)&&(!date||r[3]===date)&&(team==='all'||r[5]===team||r[6]===team)&&(kind==='all'||r[2]===kind)).sort((a,b)=>b[3].localeCompare(a[3])||(b[4]??'').localeCompare(a[4]??'')||b[1]-a[1]);}
