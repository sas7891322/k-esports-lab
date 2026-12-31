// The static history archive is a separate source, not an extra live scoreboard.
// Never combine local-date games or individual LoL maps with Taiwan-date series totals.
import {DATE_LABELS,DATE_SOURCES,DATE_BASIS,groupFromSport,selectedGroups,dateCenterHref} from './date-search-core.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function historyGroups(s,today){
 if(s.date>=today||!['all','final'].includes(s.status))return [];
 return selectedGroups(groupFromSport(s.sport,s.league)).filter(k=>k!=='nba');
}
export function historyForSport(s,sport,today){
 return historyGroups(s,today).filter(g=>sport==='baseball'?g==='mlb'||g==='cpbl':g===sport);
}
export function historyRows(v,s){
 return v.rows.filter(r=>s.league==='all'||['mlb','cpbl'].includes(v.group)||r.league===s.league);
}
const basis=r=>r.basis==='source'?'當地日期':r.time?r.time+' 台灣':'台灣日期';
function historyCard(r){
 return '<article class="sb-history-card"><div class="sb-history-meta"><strong>'+esc(r.league)+'</strong><span>'+esc(basis(r))+'</span></div><div class="sb-history-score"><strong>'+esc(r.left)+'</strong><b>'+esc(r.score[0])+' : '+esc(r.score[1])+'</b><strong>'+esc(r.right)+'</strong></div><small>'+esc(r.detail)+'</small></article>';
}
export function archivePreviewMarkup(group,s,v,{hasBoard=false,limit=12}={}){
 const label=DATE_LABELS[group],unit=group==='lol'?'局':'場',href=dateCenterHref(s.date,group);
 const state=v?.state??'loading',rows=state==='ready'?historyRows(v,s):[];
 const stateLabel=state==='ready'?rows.length+' '+unit:state==='loading'?'讀取中':state==='outside'?'未涵蓋':state==='future'?'非歷史日期':'待讀取';
 const message=state==='ready'?(rows.length?'':'本條件沒有已收錄歷史紀錄；不代表無賽事。'):state==='loading'?'正在讀取已保存歷史檔…':state==='outside'?'此日期超出歷史檔涵蓋範圍。':'目前未能讀取有效歷史檔。';
 return '<details class="sb-history" data-history-group="'+esc(group)+'" data-disclosure-key="history:'+esc(group)+'"'+(!hasBoard?' open':'')+'><summary>'+esc(label)+' 歷史檔 · '+esc(stateLabel)+'</summary><div class="sb-history-body"><p>'+esc((v?.source??DATE_SOURCES[group])+'｜'+(v?.basis??DATE_BASIS[group]))+'。'+(group==='lol'?'單局勝負，非系列賽比分。':'')+' 與上方同步資料可能重疊，不加總。</p>'+(message?'<p class="sb-history-empty">'+esc(message)+'</p>':'<div class="sb-history-grid">'+rows.slice(0,limit).map(historyCard).join('')+'</div>')+'<a class="sb-history-link" href="'+esc(href)+'">'+(rows.length>limit?'查看全部 '+rows.length+' '+unit:'查看同日歷史查詢')+' ›</a></div></details>';
}
// A mounted board has exactly one historical query per relevant source; no timer reload.
export function loadHistoryForBoard(s,today,read,receive){
 let active=true;
 for(const group of historyGroups(s,today)){
  Promise.resolve().then(()=>read(group,s.date,{today,currentFeed:false})).then(v=>{if(active)receive(group,v)},()=>{if(active)receive(group,{group,date:s.date,state:'error',rows:[]})});
 }
 return ()=>{active=false};
}
