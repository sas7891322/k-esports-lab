import {taipeiDate} from './contract.mjs';
import {DATE_GROUPS,DATE_LABELS,DATE_SOURCES,DATE_BASIS,DATE_RANGE,validSearchDate,validScope,selectedGroups,dateCenterHref,liveDateHref,archiveDateHref,shiftDate,searchRows} from './date-search-core.mjs';
import {readDateGroup} from './date-search-data.mjs';
const $=id=>document.getElementById(id),day=$('day'),sport=$('sport'),query=$('query'),groups=$('groups');
const p=new URLSearchParams(location.search),today=taipeiDate();day.value=validSearchDate(p.get('date'))?p.get('date'):today;sport.value=validScope(p.get('sport'))?p.get('sport'):'all';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const link=(label,href)=>{const a=el('a',label);a.href=href;return a};
let seq=0,results=new Map(),limits=new Map();
function card(r){const c=el('article',undefined,'dc-card'),meta=el('div',undefined,'dc-meta'),line=el('div',undefined,'dc-scoreline');meta.append(el('strong',r.league),el('span',(r.basis==='source'?'來源／當地日期':r.time?r.time+' 台灣':'台灣日期')));line.append(el('strong',r.left,'dc-team'),el('div',r.score[0]+' : '+r.score[1],'dc-score'),el('strong',r.right,'dc-team'));c.append(meta,line,link(r.detail+' ›',r.href));return c}
function render(){
 const selected=selectedGroups(sport.value),pending=selected.filter(k=>!results.has(k)).length;
 $('notice').textContent=day.value>taipeiDate()?'未來日期：請使用同日賽程與即時比分入口。':pending?'正在讀取 '+pending+' 類已收錄歷史資料…':'各來源查詢完成。場次依不同日期基準和賽制分開統計。';
 groups.replaceChildren(...selected.map(group=>{
  const v=results.get(group),section=el('section',undefined,'dc-group');section.dataset.group=group;const head=el('div',undefined,'dc-head'),h=el('h2',DATE_LABELS[group]);head.append(h);if(v?!['future','outside'].includes(v.state):group!=='nba'||day.value>='1946-09-01'){const href=v?.href??archiveDateHref(group,day.value);head.append(link(href.startsWith('/#home')?'查看賽事總覽 ›':'查看歷史專區 ›',href))};section.append(head);
  if(!v){section.append(el('p','讀取中…','dc-empty'));return section}
  const rows=searchRows(v.rows,query.value),series=searchRows(v.seriesRows??[],query.value),unit=group==='lol'?'局':'場';
  const nTaipei=rows.filter(r=>r.basis==='taipei').length,nSource=rows.filter(r=>r.basis==='source').length;
  const count=group==='lol'?rows.length+' 局／'+series.length+' 場系列賽':group==='nba'||nTaipei&&nSource?'台灣 '+nTaipei+' 場／來源日期 '+nSource+' 場':rows.length+' '+unit+(nSource?'（當地）':'（台灣）');
  h.textContent=DATE_LABELS[group]+(v.state==='ready'?' · '+count:'');
  section.append(el('p',v.source+'｜'+v.basis+'。'+v.note,'dc-note'));
  if(v.state!=='ready'){section.append(el('p',v.state==='future'?'未來賽程請查看同日賽事總覽。':v.state==='outside'?'此日期未在既有歷史範圍內。':v.state==='missing'?'此日期尚未取得已保存來源檔。':'目前無法確認資料，請稍後再試。','dc-empty'));return section}
  if(!rows.length&&!series.length){section.append(el('p','本條件沒有已收錄賽果；不代表沒有比賽。','dc-empty'));return section}
  const max=limits.get(group)??30;let extra=false;
  for(const [items,caption,u] of [[rows,group==='lol'?'單局勝負':'',unit],[series,'系列賽最終勝局','場']]){
   for(const b of ['taipei','source']){const list=items.filter(r=>r.basis===b);if(!list.length)continue;const grid=el('div',undefined,'dc-list');grid.append(...list.slice(0,max).map(card));section.append(el('h3',(caption?caption+' · ':'')+(b==='taipei'?'台灣日期':'來源／當地日期')+' · '+list.length+' '+u,'dc-subhead'),grid);if(list.length>max)extra=true;}
  }
  if(extra){const more=el('button','顯示更多','dc-more');more.type='button';more.addEventListener('click',()=>{limits.set(group,max+30);render()});section.append(more)}return section
 }));
}
async function load(){
 if(!validSearchDate(day.value))return;
 const id=++seq,d=day.value,scope=sport.value;limits.clear();results.clear();const href=liveDateHref(d,scope);for(const a of [$('live-link'),$('top-live')]){a.href=href;a.hidden=d<'1946-09-01';a.style.display=a.hidden?'none':'';}$('previous').disabled=d===DATE_RANGE.min;$('next').disabled=d===DATE_RANGE.max;history.replaceState(null,'',dateCenterHref(d,scope));render();
 await Promise.all(selectedGroups(scope).map(async k=>{const v=await readDateGroup(k,d);if(id!==seq)return;results.set(k,v);render()}))
}
for(const n of [day,sport])n.addEventListener('change',()=>void load());
query.addEventListener('input',()=>{limits.clear();render()});$('previous').addEventListener('click',()=>{day.value=shiftDate(day.value,-1);void load()});$('next').addEventListener('click',()=>{day.value=shiftDate(day.value,1);void load()});$('today').addEventListener('click',()=>{day.value=taipeiDate();void load()});$('retry').addEventListener('click',()=>void load());
void load();

