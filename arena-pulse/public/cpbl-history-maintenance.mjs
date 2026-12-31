import {cpblHistoryTeam} from './cpbl-history-core.mjs';
const check=(x,m)=>{if(!x)throw Error(m)},hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const int=(n,max=99)=>Number.isSafeInteger(n)&&n>=0&&n<=max;
const kinds={regular:'',challenge:'Challenge-',taiwan_series:'TaiwanSeries-'};
const date=(d,y)=>typeof d==='string'&&d.startsWith(y+'-')&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const line=(a,s,home)=>Array.isArray(a)&&a.length>=(home?8:9)&&a.length<=40&&a.every((x,i)=>int(x)||home&&x===null&&i===a.length-1)&&a.reduce((n,x)=>n+(x??0),0)===s;
function row(r,y){
 const [id,seq,k,d,t,h,a,hs,as,hi,ai]=r??[];
 return Array.isArray(r)&&r.length===11&&new RegExp('^CPBL-'+y+'-[A-Za-z0-9]{1,12}$').test(id??'')&&Object.hasOwn(kinds,k)&&int(seq,k==='regular'?500:9)&&seq>0&&date(d,y)&&(t===null||typeof t==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(t))&&cpblHistoryTeam(h)&&cpblHistoryTeam(a)&&h!==a&&int(hs)&&int(as)&&line(hi,hs,true)&&line(ai,as,false)&&hi.length<=ai.length&&ai.length-hi.length<=1&&((hi.length===ai.length&&hi.at(-1)!==null)||hs>as);
}
export function combineCpblHistory(base,p){
 check(p?.schema==='arena-cpbl-maintained-v1'&&hash(p.baselineFingerprint)&&p.years&&typeof p.years==='object'&&!Array.isArray(p.years)&&Object.keys(p.years).length<=75,'Invalid maintained CPBL index');
 const rows=[...base.rows],ids=new Set(rows.map(r=>r[0]+':'+r[1])),updates=[];
 for(const [y,m] of Object.entries(p.years)){
  check(/^20\d\d$/.test(y)&&Number(y)>=2025&&m?.year===Number(y)&&new RegExp('^v\\d+\\.\\d+\\.\\d+-'+y+'$').test(m.release)&&m.source==='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+m.release&&hash(m.fingerprint)&&Number.isFinite(Date.parse(m.observedAt))&&Array.isArray(m.rows)&&m.rows.length<=518&&Array.isArray(m.assets)&&m.assets.length>=1&&m.assets.length<=3&&int(m.conflicts,518)&&int(m.added,518)&&m.added<=m.rows.length,'Invalid maintained CPBL season');
  const assets=new Set();
  for(const a of m.assets){check(Object.hasOwn(kinds,a.kind)&&!assets.has(a.kind)&&a.name==='CPBL-'+y+'-'+kinds[a.kind]+'OpenData.zip'&&hash(a.sha256)&&int(a.sourceRows,a.kind==='regular'?500:9)&&int(a.accepted,500)&&a.accepted>0&&int(a.excluded,500)&&a.accepted+a.excluded===a.sourceRows,'Invalid maintained CPBL asset');assets.add(a.kind)}
  const cutoff=new Date(Date.parse(m.observedAt)+8*3600000).toISOString().slice(0,10);
  for(const r of m.rows){const id=r?.[0]+':'+r?.[1];check(row(r,y)&&r[3]<=cutoff&&!ids.has(id),'Invalid or duplicate maintained CPBL result');ids.add(id);rows.push(r);}
  updates.push(m);
 }
 return {...base,rows,updates,years:[...new Set(rows.map(r=>r[3].slice(0,4)))].sort()};
}
