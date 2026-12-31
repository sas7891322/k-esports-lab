import {scoreboardHref} from './scoreboard-core.mjs';
import {footballDisplayGames,footballDisplayById,footballDisplayMeta,footballTimeLabel} from './football-snapshot.mjs';
import {footballWindow} from './football-display-core.mjs';
import {footballLeagues} from './football-core.mjs';
import {taipeiDate} from './contract.mjs';
import {footballCenterStatus} from './football-scoreboard.mjs?v=2';
import {readFootballBoard,footballBoardGames,validFootballDate,footballScope,FOOTBALL_WORKER_PERIOD,acceptFootballBoard,restoreFootballFinals,persistFootballFinals} from './football-worker-feed.mjs';
import {footballScoreCheckLabel,footballScheduleCheckLabel} from './football-integrity.mjs?v=2';
import {teamVisual} from './team-visual.mjs';
const $=id=>document.getElementById(id),period=$('period'),league=$('league'),status=$('status'),day=$('day'),games=$('games'),more=$('more');
const params=new URLSearchParams(location.search);
if(validFootballDate(params.get('date')))day.value=params.get('date');
if(['recent','future','all'].includes(params.get('mode')))period.value=params.get('mode');
for(const l of footballLeagues)league.add(new Option(l,l));
if(footballLeagues.includes(params.get('league')))league.value=params.get('league');
const today=taipeiDate(),{start,end}=footballWindow(today);
const result=m=>Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore)&&m.sportscore?.status!=='live';
const observations=new Map(),secondary=new Map(),holds=new Map(),liga=new Map(),attempts=new Map(),pending=new Set();
try{restoreFootballFinals(observations,window.localStorage)}catch{}
let sourceMessage='尚未讀取足球同步服務';
const el=(tag,txt,cls)=>{const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;if(cls)e.className=cls;return e};
function side(m,k,sideLabel){
 const e=el('div',undefined,'nba-side nba-side-'+k),v=teamVisual(m.sportscore||m.footballIntegrity?footballDisplayById(m.id):m,k);
 const mark=el('span',undefined,'team-mark '+v.kind+(Number.isInteger(v.spriteCell)?' football-sprite sprite-'+v.spriteCell:''));mark.setAttribute('aria-hidden','true');mark.append(el('span',v.text));
 if(v.src){const img=el('img');img.src=v.src;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('load',()=>img.classList.add('logo-ready'),{once:true});img.addEventListener('error',()=>img.remove(),{once:true});if(Number.isInteger(v.spriteCell)){const window=el('span',undefined,'sprite-window');window.append(img);mark.append(window)}else mark.append(img)}
 e.append(mark);
 e.append(el('span',m[k],'nba-team-name'),el('small',sideLabel,'nba-side-label'));return e;
}
let limit=50;
function render(){
 const openIds=new Set([...games.querySelectorAll('details[open]')].map(e=>e.dataset.matchId));
 const selected=footballBoardGames(observations,{from:'2026-08-01',to:'2027-07-01'},secondary,holds,liga).filter(m=>(period.value==='all'||period.value==='recent'&&m.date>=start&&m.date<today||period.value==='future'&&m.date>=today&&m.date<=end)&&(league.value==='all'||m.league===league.value)&&(!day.value||m.date===day.value)&&(status.value==='all'||status.value==='final'&&result(m)||status.value==='pending'&&!result(m))).sort((a,b)=>a.date.localeCompare(b.date)||(a.time??'99:99').localeCompare(b.time??'99:99')||a.id.localeCompare(b.id));
 $('source').textContent='來源：OpenFootball · 資料發布／觀測日 '+footballDisplayMeta.observedDate+' · 來源快照。已接受更新 '+footballDisplayMeta.updatedRows+' 場；異動待核對 '+footballDisplayMeta.held+' 場。 · '+sourceMessage;
 $('coverage').textContent=(period.value==='recent'?start+' 至 '+today+'（不含今天）':period.value==='future'?today+' 至 '+end:'全部已保存')+' · '+selected.length+' 場賽程 · '+selected.filter(result).length+' 場已有全場比分 · '+selected.filter(m=>!m.time).length+' 場時間未提供。';
 games.replaceChildren();more.hidden=selected.length<=limit;
 if(!selected.length){games.append(el('p','來源目前沒有符合條件的賽程；不代表沒有比賽。'));return}
 for(const m of selected.slice(0,limit)){
  const d=el('details',undefined,'season-game'),s=el('summary'),h=el('div',undefined,'season-head');d.dataset.matchId=m.id;d.open=openIds.has(m.id);
  let state=m.sportscore?.status==='live'?'來源賽中 · 可能延遲':result(m)?m.scoreChecked?'官方核對完賽':m.openliga?'OpenLigaDB 完賽 · 待核對':'來源完賽 · 待核對':m.startAt&&Date.parse(m.startAt)>Date.now()?'來源排程 · 待更新':m.date<today?'賽果待更新':'開球／狀態待確認';
  h.append(el('span',m.league+' · '+m.date+' '+footballTimeLabel(m)),el('span',state));
  const board=el('div',undefined,'football-scoreboard'),center=el('div',undefined,'nba-score-center'),line=el('div',undefined,'nba-score-line'),c=footballCenterStatus(m),clock=el('div',undefined,'nba-game-clock '+c.kind);
  line.append(el('strong',m.homeScore??'—','match-score'),el('span',':','nba-score-colon'),el('strong',m.awayScore??'—','match-score'));
  clock.append(el('strong',c.value,'clock-value'+(!/^[0-9]/.test(c.value)?' clock-text':'')),el('span',c.label,'clock-label'));
  center.append(line,clock);board.append(side(m,'home','主'),center,side(m,'away','客'));s.append(h,board);const f=m.footballIntegrity,flags=[footballScoreCheckLabel(f?.scoreState),footballScheduleCheckLabel(f?.scheduleState)].filter(Boolean);if(flags.length)s.append(el('div',flags.join(' · '),'football-integrity '+(f.scoreState==='conflict'||f.scheduleState==='pending'?'warn':f.scoreState==='agreed'||f.scheduleState==='changed'?'ok':'muted')));d.append(s);
  d.append(el('p',m.stage+' · '+(m.halfTime?'半場 '+m.halfTime.home+':'+m.halfTime.away+' · ':'')+'來源日期：'+m.sourceDate+' · '+(m.openliga?'OpenLigaDB 來源賽果 · 待核對':m.sportscore?'SportScore 來源取樣 · 待核對':'OpenFootball 快照')+'；不推算比賽分鐘。'));
  const a=el('a','查看賽事詳情 ›','season-detail-link');a.href='/#match/'+m.id+'?date='+m.date+'&league='+encodeURIComponent(m.league);d.append(a);games.append(d);
 }
}
async function refresh(){
 if(document.visibilityState!=='visible')return;
 const scopes=validFootballDate(day.value)?[day.value]:period.value==='all'?['recent','future']:[period.value];
 await Promise.all(scopes.map(async scope=>{
  if(pending.has(scope)||Date.now()-(attempts.get(scope)??-Infinity)<FOOTBALL_WORKER_PERIOD-250)return;
  attempts.set(scope,Date.now());pending.add(scope);
  try{const p=await readFootballBoard(scope);const merged=acceptFootballBoard(p,observations,secondary,holds,liga);try{persistFootballFinals(observations,window.localStorage)}catch{}sourceMessage=(merged.conflicts?'完賽異動待核對 · ':'')+'SportScore 服務累計保存 '+p.savedFinals+' 場來源完賽 · '+(p.lastPollAt?new Date(p.lastPollAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'尚未取樣')+'（台灣） · OpenLigaDB '+['pl','bl1'].map(k=>({pl:'英超',bl1:'德甲'})[k]+' '+(p.openligaStatus?.[k]?.checkedAt?new Date(p.openligaStatus[k].checkedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'待同步')).join('、');
  }catch{sourceMessage='足球同步服務待更新 · 保留有效資料'}finally{pending.delete(scope)}
 }));render();
}
for(const n of [period,league,status,day])n.addEventListener('change',()=>{limit=50;render();void refresh()});more.onclick=()=>{limit+=50;render()};$('reset').onclick=()=>{day.value='';league.value='all';status.value='all';limit=50;render();void refresh()};render();
if(typeof document.visibilityState==='string'&&typeof window.setInterval==='function'){void refresh();window.setInterval(()=>void refresh(),FOOTBALL_WORKER_PERIOD);document.addEventListener('visibilitychange',()=>void refresh())}


// Return to the shared scoreboard without losing the selected date.
function updateScoreboardBack(){for(const a of document.querySelectorAll('a[data-scoreboard-back]'))a.href='/'+scoreboardHref({sport:'football',date:day.value||taipeiDateFallback(),status:'all',league:league.value});}
function taipeiDateFallback(){return taipeiDate();}
updateScoreboardBack();day.addEventListener('change',updateScoreboardBack);
league.addEventListener('change',updateScoreboardBack);
