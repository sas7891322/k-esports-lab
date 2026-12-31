import {attachArchiveDateLink} from './date-search-nav.mjs';
import {scoreboardHref} from './scoreboard-core.mjs';
import {FIRST_SEASON,activeSeason,readSeasonSource,seasonSourceLabel,readArchiveHealth,SEASON_REFRESH_MS,archiveDate,archiveTime,teamLabel,filterSeason,combineSeasonViews,rollingDateRange} from './nba-season-core.mjs?v=recent-14';
import {reviewedSeasonView} from './nba-season-reviewed.mjs';
import {taipeiDate,validateDate} from './contract.mjs';
import {directoryTeamVisual} from './team-identity.mjs';
const $=id=>document.getElementById(id),season=$('season'),mode=$('mode'),day=$('day'),teamFilter=$('team'),statusFilter=$('state'),more=$('more'),games=$('games'),status=$('archive-status'),coverage=$('coverage'),refresh=$('refresh'),source=$('archive-source'),health=$('archive-health');
const current=activeSeason(),query=new URLSearchParams(location.search);
const label={scheduled:'來源未開賽',final:'來源完賽 · 待官方核對',live:'同步時進行中',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態待確認'};
for(let s=current;s>=Math.max(FIRST_SEASON,current-1);s--){const o=document.createElement('option');o.value=s;o.textContent=s+'–'+(s+1);season.append(o)}
if(Number.isInteger(Number(query.get('season')))&&Number(query.get('season'))>=FIRST_SEASON&&Number(query.get('season'))<=current){const y=Number(query.get('season'));if(y<current-1)season.add(new Option(y+'–'+(y+1)+'（已保存）',String(y)));season.value=String(y)}
mode.value=Number(season.value)===current?'future':'past';
if(['all','past','recent','future'].includes(query.get('mode')))mode.value=query.get('mode');
try{if(query.has('date')){day.value=validateDate(query.get('date'));mode.value='all'}}catch{}
let archive=null,full=null,upcoming=null,limit=50,request=0,loading=false,lastAttempt=-Infinity;
const cache=new Map(); // At most three visited seasons; no persistent personal data.
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n};
const localStamp=s=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'medium'}).format(new Date(s));
function team(t,s,side){
 const n=el('div',undefined,'season-team'),l=teamLabel(t);
 if(l.known){const v=directoryTeamVisual('nba-team-'+l.abbreviation);if(v.src){const img=el('img');img.src=v.src;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('error',()=>img.replaceWith(el('span',l.abbreviation,'short')),{once:true});n.append(img)}else n.append(el('span',l.abbreviation,'short'))}
 else n.append(el('span','—','short'));
 n.append(el('span',l.name+'（'+side+'）'+(l.known?'':' · 舊隊名待校正')),el('strong',s??'—'));return n;
}
function updateTeams(){
 const previous=teamFilter.value,teams=new Map();
 for(const g of archive?.games??[])for(const t of [g.home,g.away])teams.set(String(t.id),teamLabel(t).name);
 teamFilter.replaceChildren(new Option('全部球隊',''));
 for(const [id,name] of [...teams].sort((a,b)=>a[1].localeCompare(b[1],'zh-TW')))teamFilter.add(new Option(name,id));
 if(teams.has(previous))teamFilter.value=previous;
}
function render(){
 const open=new Set([...games.querySelectorAll('details[open]')].map(d=>d.dataset.gameId));
 games.replaceChildren();more.hidden=true;if(!archive){coverage.textContent='';return}
 const {view,reviews,identityHolds}=reviewedSeasonView(archive);
 const list=filterSeason(view,{date:day.value,mode:mode.value,team:teamFilter.value,status:statusFilter.value});
 const today=taipeiDate(),recentStart=rollingDateRange(today).startDate,historical=archive.games.filter(g=>archiveDate(g)<today).length,recent=archive.games.filter(g=>archiveDate(g)>=recentStart&&archiveDate(g)<today).length,upcomingCount=archive.games.length-historical;
 coverage.textContent='最近 14 天已收錄 '+recent+' 場｜今日及未來 '+upcomingCount+' 場｜既有已保存資料 '+archive.games.length+' 場（不再整季回補）｜符合 '+list.length+' 場｜已核對賽果 '+list.filter(g=>reviews.has(g.id)).length+' 場｜來源異動待核對 '+new Set([...archive.conflicts.map(g=>g.id),...identityHolds,...[...reviews].filter(([,r])=>r.sourceFinalConflict).map(([id])=>id)]).size+' 場';
 if(!list.length){games.append(el('p',archive.complete?'目前來源沒有符合條件的賽事；不保證來源沒有缺漏。':'尚未匯入符合條件的賽事，不代表沒有比賽。'));return}
 const conflictIds=new Set(archive.conflicts.map(g=>g.id));
 for(const r of list.slice(0,limit)){
  const d=el('details',undefined,'season-game'),s=el('summary'),h=el('div',undefined,'season-head');d.dataset.gameId=String(r.id);d.open=open.has(String(r.id));
  let state=label[r.status];if(r.status==='scheduled'&&r.startAt&&Date.parse(r.startAt)<=Date.now())state='待更新（同步時未開賽）';if(r.status==='live'&&Date.now()-Date.parse(r.observedAt)>=90000)state='待更新（同步時進行中）';
  const review=reviews.get(r.id);
  if(review)state=review.official?'已完賽 · NBA 官方賽果已核對':'已完賽 · 站內審核賽果';
  if(identityHolds.has(r.id))state+=' · 賽事身分待核對';
  h.append(el('span',archiveDate(r)+(r.startAt?' '+archiveTime(r)+' 台灣時間':' · 來源日期／時間未提供')),el('span',state));s.append(h,team(r.away,r.awayScore,'客'),team(r.home,r.homeScore,'主'));d.append(s);
  d.append(el('p','賽事 ID：bdl-nba:'+r.id+'｜'+r.stage+'｜更新：'+localStamp(r.observedAt)));
  if(r.status==='live')d.append(el('p',(r.period===null||r.period===0?'節次未提供':r.period>4?'延長賽 '+(r.period-4):'第 '+r.period+' 節')+(r.clock?' · 來源剩餘時間 '+r.clock:' · 時間未提供')+'（非即時倒數）'));
  if(review){
   d.append(el('p','賽果核對：'+localStamp(review.checkedAt)+(review.official?' · NBA 官方':' · 站內審核紀錄')));
   if(review.differs)d.append(el('p',review.sourceFinalConflict?'來源完賽比分有差異，顯示已核對賽果；來源異動待複核。':'來源快照尚未同步完賽，顯示已核對賽果。'));
  }
  if(identityHolds.has(r.id))d.append(el('p','來源賽事隊伍或開賽時間與審核紀錄不同，不套用賽果，待核對。'));
  if(conflictIds.has(r.id))d.append(el('p',review?'來源更新有衝突；已核對賽果維持不變，異動待核對。':'來源更新有衝突，保留上次結果，待核對。'));
  const link=el('a','查看賽事詳情 ›','season-detail-link');link.href='/#match/bdl-nba:'+r.id+'?date='+archiveDate(r);d.append(link);
  games.append(d);
 }more.hidden=list.length<=limit;
}
function showReads(selected,reads){
 const f=reads?.full,u=reads?.upcoming;
 full=f?.archive??null;upcoming=u?.archive??null;archive=combineSeasonViews(full,upcoming);
 source.textContent='已保存：'+seasonSourceLabel(f)+(selected===current?'；近期賽程：'+seasonSourceLabel(u):'');
 if(!archive){coverage.textContent='';status.textContent=f?.source==='missing'&&(!u||u.source==='missing')?'此賽季尚未發布來源檔，不代表沒有賽事。':'目前無法讀取或核對賽季資料，請稍後重試。';updateTeams();render();return}
 status.textContent='來源檔更新：'+localStamp(archive.updatedAt)+'（非即時；已核對賽果優先顯示）';
 updateTeams();render();
}
async function load({switchSeason=false,manual=false}={}){
 if(loading&&!switchSeason)return;
 if(!switchSeason&&Date.now()-lastAttempt<(manual?5000:SEASON_REFRESH_MS))return;
 const id=++request,selected=Number(season.value),previous=cache.get(selected);
 loading=true;lastAttempt=Date.now();refresh.disabled=true;
 if(switchSeason){limit=50;full=null;upcoming=null;archive=null;teamFilter.replaceChildren(new Option('全部球隊',''));games.replaceChildren();coverage.textContent='';more.hidden=true;if(previous)showReads(selected,previous)}
 status.textContent=archive?'正在刷新 · 保留已讀取資料…':'讀取賽季資料中…';
 try{
  const [f,u]=await Promise.all([readSeasonSource(selected,{previous:previous?.full}),selected===current?readSeasonSource(selected,{upcoming:true,previous:previous?.upcoming}):Promise.resolve(null)]);
  if(id!==request)return;
  const reads={full:f,upcoming:u};
  cache.delete(selected);cache.set(selected,reads);while(cache.size>3)cache.delete(cache.keys().next().value);
  showReads(selected,reads);
  // A health receipt is supplementary: a slow/unavailable health endpoint
  // must not block rendering or disable controls.
  void readArchiveHealth().then(h=>{if(id!==request)return;if(!h){health.textContent='';return}const r=h.lastResult;if(h.scope===null){health.textContent='近期匯入政策正在更新 · 保留原有資料';return}if(r?.kind!=='recent-14-future-30'&&r?.state!=='stopped'){health.textContent='近期匯入政策已啟用 · 新批次尚未回報';return}const result=r?.state==='stopped'?'本批次暫停，等待排程續接':r?.state==='scan-complete'?'本批次掃描完成':r?.state==='checkpoint'?'本批次已保存':r?.state==='archive-up-to-date'?'已完成目前掃描':'尚未取得本批次結果';health.textContent='自動匯入（最近 14 天／未來 30 天）：'+result+(r?.season?' · '+r.season+'–'+(r.season+1):'')+(r?.windowGames!==null&&r?.windowGames!==undefined?' · 範圍內已收錄 '+r.windowGames+' 場':'')+(r?.windowStart&&r?.windowEnd?' · '+r.windowStart+' 至 '+r.windowEnd:'')+(h.lastAttemptAt?' · '+localStamp(h.lastAttemptAt):'')+(h.finalSavePending?' · 完賽保存待補':'')});
 }catch{if(id===request)status.textContent='目前無法讀取或核對賽季資料'+(archive?' · 保留上次有效資料':'，請稍後重試。')}
 finally{if(id===request){loading=false;refresh.disabled=false}}
}
function filterChanged(){limit=50;render()}
season.addEventListener('change',()=>{mode.value=Number(season.value)===current?'future':'past';day.value='';statusFilter.value='all';void load({switchSeason:true})});
mode.addEventListener('change',filterChanged);day.addEventListener('change',filterChanged);teamFilter.addEventListener('change',filterChanged);statusFilter.addEventListener('change',filterChanged);
$('reset').addEventListener('click',()=>{day.value='';filterChanged()});
refresh.addEventListener('click',()=>void load({manual:true}));
more.addEventListener('click',()=>{limit+=50;render()});
window.setInterval(()=>{if(document.visibilityState==='visible')void load()},SEASON_REFRESH_MS);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void load()});
void load({switchSeason:true});

// Return to the shared scoreboard without losing the selected date.
function updateScoreboardBack(){for(const a of document.querySelectorAll('a[data-scoreboard-back]'))a.href='/'+scoreboardHref({sport:'basketball',date:day.value||taipeiDateFallback(),status:'all',league:'NBA'});}
function taipeiDateFallback(){return taipeiDate();}
updateScoreboardBack();day.addEventListener('change',updateScoreboardBack);
attachArchiveDateLink(day);
