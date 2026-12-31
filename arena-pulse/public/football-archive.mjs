import {dateCenterHref} from './date-search-core.mjs';
import {classicFootballYears,readFootballClassicIndex,readFootballClassicSeason} from './football-classic-core.mjs';
import {assertIndex,assertSeason,years,leagues,indexTotal,filterResults,teamNames,seasonLabel,validDate} from './football-archive-core.mjs';
const $=id=>document.getElementById(id),season=$('season'),league=$('league'),month=$('month'),day=$('day'),team=$('team'),search=$('search'),games=$('games'),more=$('more');
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const option=(text,value)=>{const n=el('option',text);n.value=value;return n};
let index=null,classic=null,packet=null,limit=30,seq=0,total=0;const cache=new Map();
function side(n,which){const d=el('div',undefined,'fa-team');d.append(el('strong',n),el('small',which));return d}
function card(r){const [l,d,a,b,h,g,round]=r,c=el('article',undefined,'fa-game'),head=el('div',undefined,'season-head'),grid=el('div',undefined,'fa-grid'),score=el('div',h+' : '+g,'fa-score');head.append(el('strong',leagues[l]),el('span',d+(round?' · '+round:'')));score.append(el('small','全場'));grid.append(side(a,'主隊'),score,side(b,'客隊'));c.append(head,grid);return c}
function setTeams(){const old=team.value,values=teamNames(packet,league.value);team.replaceChildren(option('全部球隊','all'),...values.map(v=>option(v,v)));team.value=values.includes(old)?old:'all'}
function setMonths(){const old=month.value,months=[...new Set(packet.rows.map(r=>r[1].slice(0,7)))].sort();month.replaceChildren(option('全季','all'),...months.map(v=>option(v,v)));month.value=months.includes(old)?old:'all';day.min=packet.first;day.max=packet.last}
function box(label,text,detail){const n=el('div');n.append(el('strong',label),el('span',text));if(detail)n.append(el('small',detail));return n}
function render(){
 if(!packet)return;const cross=$('date-lookup');cross.hidden=!validDate(day.value);if(!cross.hidden)cross.href=dateCenterHref(day.value,'football');const rows=filterResults(packet,{league:league.value,month:month.value,day:day.value,team:team.value,query:search.value});
 $('coverage').textContent='本範圍 '+rows.length+' 場｜'+seasonLabel(packet.year)+' 已收錄 '+packet.count+' 場｜歷史合計 '+total+' 場';
 games.replaceChildren(...rows.slice(0,limit).map(card));if(!rows.length)games.append(el('p','沒有符合條件的已收錄賽果。'));
 more.hidden=rows.length<=limit;more.textContent='顯示更多（'+Math.min(rows.length,limit)+'／'+rows.length+'）';
}
function setCoverage(){
 $('league-coverage').replaceChildren(...Object.entries(leagues).map(([l,n])=>{const m=packet.leagues[l];return m?box(n,m.count+' 場','來源 '+m.sourceRows+' 筆 · 未收錄 '+(m.missing+m.rejected+m.duplicates)+' 筆'+(m.count<m.expected?' · 未達一般完整賽季場數':'') ):box(n,'此賽季來源無資料')}));
 const all=Object.values(packet.leagues).filter(Boolean),missing=all.reduce((s,m)=>s+m.missing,0),rejected=all.reduce((s,m)=>s+m.rejected+m.duplicates,0);
 $('source').textContent='來源快照已驗證 · 當地日期 '+packet.first+'～'+packet.last+'｜無全場賽果或未完賽 '+missing+' 筆｜不合格／重複 '+rejected+' 筆（未收錄）';
}
async function load(){
 const id=++seq,y=Number(season.value);packet=null;games.replaceChildren(el('p','正在讀取所選賽季…'));$('coverage').textContent='';$('league-coverage').replaceChildren();more.hidden=true;
 try{if(!index||![...years,...classicFootballYears].includes(y))throw Error('Unavailable');if(!cache.has(y)){const job=classicFootballYears.includes(y)?readFootballClassicSeason(y):import('./football-archive-season-'+y+'.mjs').then(({default:p})=>assertSeason(p,index,y));cache.set(y,job);try{await job}catch(e){cache.delete(y);throw e}}const p=await cache.get(y);if(id!==seq)return;packet=p;
 const selected=league.value;league.replaceChildren(option('全部聯賽','all'),...Object.entries(leagues).map(([l,n])=>option(n+(packet.leagues[l]?'':'（無資料）'),l)));league.value=Object.hasOwn(leagues,selected)?selected:'all';
 setMonths();setTeams();setCoverage();render();
 }catch{if(id!==seq)return;$('source').textContent='尚未取得通過驗證的賽季資料，暫不顯示賽果。';games.replaceChildren()}
}
season.addEventListener('change',()=>{day.value='';month.value='all';team.value='all';limit=30;load()});
for(const n of [league,month,day,team,search])n.addEventListener(n===search?'input':'change',()=>{if(n===league&&packet)setTeams();if(n===month)day.value='';if(n===day&&validDate(day.value))month.value='all';limit=30;render()});
$('reset').addEventListener('click',()=>{season.value='2025';league.value=month.value=team.value='all';day.value=search.value='';limit=30;load()});
more.addEventListener('click',()=>{limit+=30;render()});
try{const {default:i}=await import('./football-archive-index.mjs');index=assertIndex(i);classic=await readFootballClassicIndex().catch(()=>null);total=indexTotal(index)+(classic?3800:0);const available=[...(classic?classicFootballYears:[]),...years];season.replaceChildren(...available.slice().reverse().map(y=>option(seasonLabel(y),String(y))));season.disabled=false;const requested=Number(new URLSearchParams(location.search).get('season'));if(available.includes(requested))season.value=String(requested);$('year-coverage').replaceChildren(...available.slice().reverse().map(y=>box(seasonLabel(y),(index.seasons[y]??classic?.seasons[y]).count+' 場')));await load();const requestedDay=new URLSearchParams(location.search).get('date');if(packet&&validDate(requestedDay)&&requestedDay>=packet.first&&requestedDay<=packet.last){day.value=requestedDay;month.value='all';render()}}catch{$('source').textContent='尚未取得通過驗證的歷史索引，暫不顯示賽果。'}
