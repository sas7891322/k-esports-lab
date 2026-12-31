import {loadMatchAnalysisSnapshot} from './analyst-match-embed.mjs?v=match-badge-1';
import {publicRecords} from './analyst-center-core.mjs';
import {boardAnalysisIndex,boardAnalysisForRow,boardAnalysisBadge} from './analyst-board-badges.mjs';
import {historyForSport,archivePreviewMarkup,loadHistoryForBoard} from './scoreboard-history.mjs';
import {readDateGroup} from './date-search-data.mjs';
import {dateCenterHref,groupFromSport} from './date-search-core.mjs';
import {upcomingDaysMarkup} from './lol-upcoming-days.mjs';
import {lolLiveHref} from './lol-live-core.mjs';
import {nbaSeasonForDate} from './model.mjs';
import {taipeiDate} from './contract.mjs';
import {scoreboardState,scoreboardHref,boardSports,sportNames,leagueOptions,dateShift,visibleRows} from './scoreboard-core.mjs';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const statusNames={all:'全部',live:'進行中',scheduled:'未開賽',final:'已完賽',pending:'待更新／異動'};
const shortSports={all:'全部',basketball:'NBA',football:'足球',baseball:'棒球',lol:'LoL'};
const labels={basketball:'NBA',football:'五大聯賽',baseball:'MLB／CPBL',lol:'LoL'};
const href=s=>esc(scoreboardHref(s));
const stamp=v=>Number.isFinite(Date.parse(v))?(String(v).length===10?v+'（來源日期）':new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(new Date(v))+'（台灣）'):'時間未提供';
function markupTeam(t){
 const v=t.visual??{},sprite=Number.isInteger(v.spriteCell);
 return '<div class="sb-team"><span class="team-mark sb-logo '+esc(v.kind)+(sprite?' football-sprite sprite-'+v.spriteCell:'')+'" aria-hidden="true"><span>'+esc(v.text||'—')+'</span>'+(v.src?(sprite?'<span class="sprite-window">':'')+'<img src="'+esc(v.src)+'" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">'+(sprite?'</span>':''):'')+'</span><strong>'+esc(t.name)+'</strong>'+(t.label?'<small>'+esc(t.label)+'</small>':'')+'</div>';
}
export function cardMarkup(r,analysis=null,partial=false){
 const [a,b]=r.scores,when=r.when??(r.time?r.time+'（台灣）':'時間未提供');
 return '<article class="sb-card" data-sport="'+esc(r.sport)+'" data-game="'+esc(r.id)+'"><a class="sb-game-link" href="'+esc(r.href)+'"><div class="sb-meta"><strong>'+esc(r.league)+'</strong><span class="sb-state '+r.kind+'">'+esc(r.status)+'<span class="sb-chevron" aria-hidden="true"> ›</span></span></div><div class="sb-layout">'+markupTeam(r.left)+'<div class="sb-center"><div class="sb-score" aria-label="比分 '+esc(a??'未提供')+' 比 '+esc(b??'未提供')+'"><b>'+esc(a??'—')+'</b><span>:</span><b>'+esc(b??'—')+'</b></div><strong class="sb-clock '+(r.kind==='live'?'live':'')+'">'+esc(r.clock)+'</strong><span class="sb-progress">'+esc(r.progress)+'</span></div>'+markupTeam(r.right)+'</div>'+boardAnalysisBadge(analysis,partial)+'</a><details class="sb-card-info" data-disclosure-key="card:'+esc(r.id)+'"><summary>來源與更新時間</summary><div class="sb-foot"><span>'+esc(r.exact?when:'來源日期（時區未確認）')+'</span></div><div class="sb-source">'+esc(r.source)+' · '+esc(stamp(r.stamp))+'</div></details></article>';
}
const sectionLinks=(s,sport)=>sport==='basketball'?'/nba-seasons.html?date='+s.date+'&season='+nbaSeasonForDate(s.date):'/'+(sport==='lol'?'lol':sport==='baseball'?'baseball':'football')+'-schedule.html?date='+s.date+(s.league!=='all'?'&league='+encodeURIComponent(s.league):'');
export function scoreboardMarkup(s,today=taipeiDate()){
 const start=dateShift(s.date,-2),days=Array.from({length:7},(_,i)=>dateShift(start,i)).filter(d=>d>='1946-09-01'&&d<='2099-12-31');
 return '<section id="shared-scoreboard" class="sb"><div class="sb-heading"><div><h1>賽事總覽</h1><p>台灣時間 UTC+8 · 來源取樣</p></div><button type="button" id="sb-refresh" aria-label="重新整理賽事"><span aria-hidden="true">↻</span><span class="sb-refresh-label">重新整理</span></button></div><nav class="sb-sports" aria-label="運動專區">'+boardSports.map(sport=>'<a '+(sport===s.sport?'aria-current="page" ':'')+'href="'+href({...s,sport,league:'all'})+'" aria-label="'+sportNames[sport]+'"><span class="sb-sport-label">'+sportNames[sport]+'</span><span class="sb-sport-short" aria-hidden="true">'+shortSports[sport]+'</span></a>').join('')+'</nav><div class="sb-date-panel"><div class="sb-date-controls"><a aria-label="前一天" href="'+href({...s,date:dateShift(s.date,-1)})+'">‹</a><input id="sb-date" type="date" min="1946-09-01" max="2099-12-31" value="'+esc(s.date)+'" aria-label="比賽日期（台灣）"><a aria-label="後一天" href="'+href({...s,date:dateShift(s.date,1)})+'">›</a><a class="sb-today'+(s.date===today?' is-today':'')+'" href="'+href({...s,date:today})+'">今天</a></div><nav class="sb-week" aria-label="快速日期切換">'+days.map(d=>'<a href="'+href({...s,date:d})+'" '+(d===s.date?'aria-current="date"':'')+'><small>'+esc(d===today?'今天':new Intl.DateTimeFormat('zh-TW',{weekday:'short',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z')))+'</small><b>'+Number(d.slice(5,7))+'/'+Number(d.slice(8))+'</b></a>').join('')+'</nav><a class="sb-date-history" href="'+esc(dateCenterHref(s.date,groupFromSport(s.sport,s.league)))+'">歷史日期查詢 ›</a></div><div class="sb-options"><nav class="sb-filters" aria-label="賽事狀態">'+Object.entries(statusNames).filter(([status])=>status!=='pending').map(([status,label])=>'<a href="'+href({...s,status})+'" '+(status===s.status?'aria-current="true"':'')+'>'+label+'</a>').join('')+'</nav><details class="sb-more-filters"'+(s.status==='pending'||s.league!=='all'?' data-active="true"':'')+'><summary>篩選'+(s.status==='pending'||s.league!=='all'?' •':'')+'</summary><div class="sb-filter-panel"><a class="sb-pending" href="'+href({...s,status:'pending'})+'" '+(s.status==='pending'?'aria-current="true"':'')+'>待更新／異動</a>'+(leagueOptions[s.sport].length>1?'<label>聯賽／賽區 <select id="sb-league"><option value="all">全部</option>'+leagueOptions[s.sport].map(l=>'<option value="'+esc(l)+'" '+(s.league===l?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>':'')+'</div></details></div><div id="sb-results" aria-live="polite"><p class="sb-empty">正在載入已保存的賽事資料…</p></div><details class="sb-diagnostics"><summary>同步來源及涵蓋範圍</summary><p class="sb-caution">比分與時間為來源取樣，不自行倒數；未同步不代表沒有賽事。</p><div id="sb-diagnostics"></div><p>Football data provided by the <a href="https://www.football-data.org/">Football-Data.org API</a>（免費延遲賽果交叉核對） · SportScore（<a href="https://sportscore.com/">來源</a>／<a href="https://sportscore.com/developers/terms/">條款</a>）、<a href="https://www.openligadb.de/">OpenLigaDB</a>（<a href="https://www.openligadb.de/en/license">ODbL 1.0</a>）、<a href="https://mlb.balldontlie.io/">BALLDONTLIE MLB</a>、<a href="https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/v0.1.1-2026">野球革命</a>（<a href="https://opendatacommons.org/licenses/by/1-0/">ODC-By 1.0</a>）、<a href="https://trixcity.lol/en/api">Trixcity</a>／<a href="https://liquipedia.net/leagueoflegends/">Liquipedia</a>（<a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>）。隊徽沿用既有來源；對外正式授權另待確認。<a href="#sources">完整資料來源與授權狀態</a></p></details></section>';
}
export function mountScoreboard(root,data,s){
 if(!root)return()=>{};
 const results=root.querySelector('#sb-results'),diagnostics=root.querySelector('#sb-diagnostics'),sports=s.sport==='all'?boardSports.slice(1):[s.sport];
 const history=new Map(),today=taipeiDate();
 let last='',analysisIndex=new Map(),analysisPartial=false,active=true,analysisRequest=0;
 const hasAnalysisSport=sports.some(sport=>sport==='basketball'||sport==='football');
 const renderCard=row=>cardMarkup(row,boardAnalysisForRow(analysisIndex,row),analysisPartial);
 const loadAnalysis=async(force=false)=>{
  if(!hasAnalysisSport)return;
  const request=++analysisRequest;
  try{const snapshot=await loadMatchAnalysisSnapshot({force});if(!active||request!==analysisRequest)return;analysisIndex=boardAnalysisIndex(publicRecords(snapshot.model.rows));analysisPartial=snapshot.partial;render();}
  catch{if(!active||request!==analysisRequest)return;analysisIndex=new Map();analysisPartial=true;render();}
 };
 const render=()=>{
  const all=data.rows(s),rows=visibleRows(all,s),uncertain=visibleRows(all,s,{uncertain:true}),counts=visibleRows(all,{...s,status:'all'});
  const status=data.status(s);
  const upcoming=s.sport==='lol'?upcomingDaysMarkup(data.lolMatches(),{league:s.league,today:taipeiDate(),selected:s.date,href:date=>scoreboardHref({...s,date,status:'all'})}):'';
  const html=(upcoming?'<details class="sb-lol-next" data-disclosure-key="lol-next"'+(!rows.length?' open':'')+'><summary>有賽事的日期</summary>'+upcoming+'</details>':'')+'<div class="sb-count"><strong>'+esc(s.date)+' · '+rows.length+' 場已收錄</strong><span>'+counts.filter(r=>r.kind==='live').length+' 來源賽中'+(counts.some(r=>r.lastLive)?' · '+counts.filter(r=>r.lastLive).length+' 上次賽中・待更新':'')+' · '+counts.filter(r=>r.kind==='final').length+' 來源完賽</span></div>'+(hasAnalysisSport&&analysisPartial?'<p class="sb-analysis-status">部分分析紀錄尚未完整載入，未顯示標記不代表無分析。</p>':'')+sports.map(sport=>{
   const items=rows.filter(r=>r.sport===sport),unknown=uncertain.filter(r=>r.sport===sport);
   return '<section class="sb-group"><header><h2>'+esc(labels[sport])+'</h2><div class="sb-group-actions"><details class="sb-group-info" data-disclosure-key="group:'+esc(sport)+'"><summary>同步資訊</summary><p class="sb-group-source">'+esc(status[sport])+'</p></details><a href="'+esc(sectionLinks(s,sport))+'">完整賽程與歷史 ›</a></div></header>'+(sport==='lol'?'<p class="sb-watch"><a href="'+esc(lolLiveHref(s.league))+'">賽中比分追蹤（ReadyCheck 元件每 3 分鐘刷新） ›</a></p>':'')+(items.length?'<div class="sb-grid">'+items.map(renderCard).join('')+'</div>':'<p class="sb-empty">所選日期／條件尚無已收錄賽事；不代表官方確認無比賽。</p>')+(unknown.length?'<details class="sb-undated" data-disclosure-key="undated:'+esc(sport)+'"><summary>另有 '+unknown.length+' 場來源日期資料（不計入台灣日期場次）</summary><div class="sb-grid">'+unknown.map(renderCard).join('')+'</div></details>':'')+historyForSport(s,sport,today).map(g=>archivePreviewMarkup(g,s,history.get(g),{hasBoard:[...items,...unknown].some(r=>sport!=='baseball'||r.league===g.toUpperCase())})).join('')+'</section>';
  }).join('');
  if(html!==last){const previous=new Map([...results.querySelectorAll("details[data-disclosure-key]")].map(d=>[d.dataset.disclosureKey,d.open]));results.innerHTML=html;for(const d of results.querySelectorAll("details[data-disclosure-key]"))if(previous.has(d.dataset.disclosureKey))d.open=previous.get(d.dataset.disclosureKey);last=html;for(const img of results.querySelectorAll('.sb-logo img')){const ready=()=>img.classList.add('logo-ready');if(img.complete&&img.naturalWidth)ready();img.addEventListener('load',ready,{once:true});img.addEventListener('error',()=>img.hidden=true,{once:true})}}
  diagnostics.textContent=sports.map(k=>sportNames[k]+'：'+status[k]).join(' ｜ ');
 };
 const refresh=()=>{if(document.visibilityState==='visible'){data.refresh(s);render()}};
 root.querySelector('#sb-date').addEventListener('change',e=>{if(e.target.value)location.hash=scoreboardHref({...scoreboardState(location.hash,s.date),date:e.target.value})});
 root.querySelector('#sb-league')?.addEventListener('change',e=>{location.hash=scoreboardHref({...scoreboardState(location.hash,s.date),league:e.target.value})});
 root.querySelector('#sb-refresh').addEventListener('click',()=>{refresh();void loadAnalysis(true)});
 const unsub=data.subscribe(render);
 const timer=window.setInterval(refresh,30000);
 document.addEventListener('visibilitychange',refresh);
 render();refresh();void loadAnalysis();
 const stopHistory=loadHistoryForBoard(s,today,readDateGroup,(group,v)=>{history.set(group,v);render()});
 return ()=>{active=false;stopHistory();window.clearInterval(timer);document.removeEventListener('visibilitychange',refresh);unsub()};
}

