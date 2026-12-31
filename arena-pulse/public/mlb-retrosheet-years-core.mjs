import {RETRO_ATTRIBUTION,assertRetroRows,retroTeam} from './mlb-retrosheet-core.mjs';
export const olderYears=Object.freeze(Array.from({length:15},(_,i)=>2010+i));
const stages=['regular','wildcard','division','league','world'],root='https://www.retrosheet.org/gamelogs/';
const source=(y,c)=>root+(c==='regular'?(y<2020?'gl2010_19':'gl2020_26'):({wildcard:'glwc',division:'gldv',league:'gllc',world:'glws'})[c])+'.zip';
const bounds=(y,k)=>k==='regular'?(y===2020?[850,950]:[2200,2500]):k==='wildcard'?(y<2012?[0,0]:y===2020?[16,24]:y<=2021?[2,2]:[8,12]):({division:[12,20],league:[8,14],world:[4,7]})[k];
const count=n=>Number.isSafeInteger(n)&&n>=0;
const header=(p,s)=>p?.schema===s&&p.dateBasis==='venue-local-date'&&p.attribution===RETRO_ATTRIBUTION&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(p.observedAt??'')&&Number.isFinite(Date.parse(p.observedAt));
function assertMeta(m,y){
 if(!stages.includes(m?.kind)||m.source!==source(y,m.kind)||!/^[a-f0-9]{64}$/.test(m.sha256??'')||!count(m.count)||!count(m.excluded)||!count(m.missingLineScores)||m.missingLineScores>m.count)throw Error('Invalid archive metadata');
 const [lo,hi]=bounds(y,m.kind);if(m.count<lo||m.count>hi)throw Error('Historical coverage out of bounds');
}
export function assertOlderIndex(p){
 if(!header(p,'arena-mlb-retrosheet-years-index-v1')||!p.years||Object.keys(p.years).length!==olderYears.length)throw Error('Invalid historical index');
 const hashes=new Map();
 for(const y of olderYears){const list=p.years[y];if(!Array.isArray(list)||list.length!==stages.length||new Set(list.map(m=>m.kind)).size!==stages.length)throw Error('Missing historical stage metadata');
  for(const m of list){assertMeta(m,y);if(hashes.has(m.source)&&hashes.get(m.source)!==m.sha256)throw Error('Source hash mismatch');hashes.set(m.source,m.sha256);}
 }return p;
}
export function assertOlderYear(p,index,year){
 if(!header(p,'arena-mlb-retrosheet-year-v1')||!olderYears.includes(year)||p.season!==year||p.observedAt!==index.observedAt||!Array.isArray(p.packs)||p.packs.length!==stages.length||new Set(p.packs.map(m=>m.kind)).size!==stages.length)throw Error('Invalid historical year');
 const seen=new Set();
 for(const v of p.packs){const meta=index.years[year]?.find(m=>m.kind===v.kind);if(!meta||v.season!==year||['source','sha256','excluded','missingLineScores'].some(k=>meta[k]!==v[k])||v.rows?.length!==meta.count)throw Error('Index and archive disagree');
  const [min,max]=bounds(year,v.kind);assertRetroRows(v.rows,{season:year,min,max,teamsRequired:v.kind==='regular'?30:null,missingExpected:v.missingLineScores});
  for(const r of v.rows){const id=r.slice(0,4).join('|');if(seen.has(id)||v.kind!=='regular'&&!['09','10','11'].includes(r[0].slice(5,7)))throw Error('Invalid historical stage identity');seen.add(id);}
 }return p.packs;
}
export function olderArchiveStats(index){let total=0,excluded=0,missing=0;for(const y of olderYears)for(const m of index.years[y]){total+=m.count;excluded+=m.excluded;missing+=m.missingLineScores;}return {total,excluded,missing};}
export function historicalClub(code,year){const t=retroTeam(code);if(code==='ATH'&&year<=2024)return {name:'奧克蘭運動家',historic:true};if(code==='CLE'&&year<=2021)return {name:'克里夫蘭印地安人',historic:true};if(code==='MIA'&&year<=2011)return {name:'佛羅里達馬林魚',historic:true};return {name:t.zhTW,historic:false};}
