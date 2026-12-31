import {readNbaClassicIndex,readNbaClassicYear,nbaClassicYears,nbaClassicLabel} from './nba-classic-core.mjs';
import {archiveQueryDate,nbaSeasonOn} from './date-search-core.mjs';
import {attachArchiveDateLink} from './date-search-nav.mjs';
const $=x=>document.getElementById(x),season=$('season'),day=$('day'),stage=$('stage'),query=$('query'),games=$('games'),more=$('more'),cov=$('coverage');
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
let index,p=null,limit=30,seq=0;
for(const y of [...nbaClassicYears].reverse()){const o=el('option',y+'–'+(y+1));o.value=String(y);season.append(o)}
const requested=archiveQueryDate(location.search,day.min,day.max);
if(requested){day.value=requested;season.value=String(nbaSeasonOn(requested))}else{const y=Number(new URLSearchParams(location.search).get('season'));if(nbaClassicYears.includes(y))season.value=String(y)}
function card(r){const c=el('article',undefined,'dc-card'),meta=el('div',undefined,'dc-meta'),line=el('div',undefined,'dc-scoreline');meta.append(el('strong',r[2]==='playoffs'?'季後賽':'例行賽'),el('span',r[1]+'（來源日期）'));line.append(el('strong',nbaClassicLabel(p,r[3]),'dc-team'),el('div',r[5]+' : '+r[6],'dc-score'),el('strong',nbaClassicLabel(p,r[4]),'dc-team'));c.append(meta,line,el('p',r[7]==='neutral'?'中立場 · 依來源順序':'主隊／客隊 · 全場比分','dc-note'));return c}
function render(){if(!p)return;const q=query.value.trim().toLowerCase(),rows=p.rows.filter(r=>(!day.value||r[1]===day.value)&&(stage.value==='all'||r[2]===stage.value)&&(!q||[r[3],r[4],p.teams[r[3]],p.teams[r[4]]].some(s=>s.toLowerCase().includes(q)))).slice().reverse();
 cov.textContent='本範圍 '+rows.length+' 場｜此賽季 '+p.rows.length+' 場｜歷史合計 '+Object.values(index.years).reduce((n,m)=>n+m.count,0)+' 場；來源日期';
 games.replaceChildren(...rows.slice(0,limit).map(card));if(!rows.length)games.append(el('p','本條件沒有已收錄賽果；不代表沒有比賽。','dc-empty'));more.hidden=rows.length<=limit;
}
async function load(){const ticket=++seq;p=null;limit=30;cov.textContent='讀取賽季…';games.replaceChildren();more.hidden=true;try{const data=await readNbaClassicYear(Number(season.value));if(ticket!==seq)return;p=data;render()}catch{if(ticket===seq)cov.textContent='此賽季資料尚未驗證，不顯示推測比分。'}}
season.addEventListener('change',()=>{day.value='';void load()});
day.addEventListener('change',()=>{if(day.value){const y=nbaSeasonOn(day.value);if(nbaClassicYears.includes(y))season.value=String(y);else day.value=''}void load()});
stage.addEventListener('change',()=>{limit=30;render()});query.addEventListener('input',()=>{limit=30;render()});more.addEventListener('click',()=>{limit+=30;render()});
$('clear').addEventListener('click',()=>{day.value='';query.value='';stage.value='all';limit=30;render()});
const updateLink=attachArchiveDateLink(day);$('clear').addEventListener('click',()=>updateLink?.());
try{index=await readNbaClassicIndex();void load()}catch{cov.textContent='歷史資料尚未取得通過驗證的索引。'}
