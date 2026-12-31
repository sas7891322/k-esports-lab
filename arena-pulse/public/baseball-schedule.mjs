import {mlbSeasonMonths,readMlbSeason,retainMlbSeasonMonth,mlbSeasonCoverage} from './mlb-season-view.mjs';
import {withCpblAnnouncements,CPBL_ANNOUNCEMENT_LINKS,CPBL_ANNOUNCED_DATE} from './cpbl-announced.mjs';
import {withMlbAnnouncements,mlbTimePending,mlbAnnouncementLinks} from './mlb-announced.mjs';
import {cpblReleaseSnapshot} from './cpbl-release-data.mjs';
import {scoreboardHref} from './scoreboard-core.mjs';
import {baseballSourcePacket} from './baseball-source-data.mjs';
import {cpblSourcePacket} from './baseball-cpbl-source-data.mjs';
import {assertCpblPacket} from './baseball-cpbl-source.mjs';
import {assertBaseballPacket,baseballDate,baseballTeam,baseballStatusLabel} from './baseball-source.mjs';
import {readMlbFeed,readMlbDay,mergeMlbRows,coveredMlbDate,mlbSourceAge,MLB_BROWSER_MS,readMlbMonth,MLB_MONTH_REFRESH_MS,mlbPublishedMonth,mlbMonthStatus} from './baseball-live-core.mjs';
import {directoryTeamVisual} from './team-identity.mjs';
const $=id=>document.getElementById(id),period=$('period'),league=$('league'),day=$('day'),state=$('state'),games=$('games'),month=$('month'),more=$('more');
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
const taipeiToday=()=>baseballDate(new Date().toISOString());
const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
const params=new URLSearchParams(location.search);
if(/^\d{4}-\d{2}-\d{2}$/.test(params.get('date')??''))day.value=params.get('date');
if(['today','recent','future','month','season','archive'].includes(params.get('mode')))period.value=params.get('mode');
if(['MLB','CPBL'].includes(params.get('league')))league.value=params.get('league');
const months=mlbSeasonMonths(),seasonYear=Number(months[0].slice(0,4));
for(const m of months){const o=el('option',m.slice(0,4)+' 年 '+Number(m.slice(5))+' 月');o.value=m;month.append(o)}
const selectedMonth=params.get('month');if(months.includes(selectedMonth))month.value=selectedMonth;else month.value=months.find(m=>m.endsWith('-03'))??months[0];
const monthTarget=()=>league.value==='CPBL'?null:day.value&&day.value>=taipeiToday()&&months.includes(day.value.slice(0,7))&&day.value>shift(taipeiToday(),30)?day.value.slice(0,7):!day.value&&period.value==='month'?month.value:null;
const seasonReads=new Map();let seasonBusy=false,seasonStarted=false;
const seasonTarget=()=>!day.value&&period.value==='season'&&league.value!=='CPBL';
let initialMatchOpened=false,packet=null,cpbl=null,invalid=false,feed=null,dayPacket=null,readError=false,pending=false,dayPending='',lastDayRead='',readStarted=false,monthPacket=null,monthPending=null,monthError=false,monthStarted=false,limit=30;
const loadedMlbIds=new Set(),dayRetry=new Map();let retainedMlb=[];
function retainMlb(rows){retainedMlb=mergeMlbRows(retainedMlb,rows).rows;for(const g of rows)loadedMlbIds.add(g.id)}
try{if(baseballSourcePacket){packet=assertBaseballPacket(baseballSourcePacket);retainedMlb=packet.games}}catch{invalid=true}
try{if(cpblSourcePacket)cpbl=assertCpblPacket(cpblSourcePacket)}catch{invalid=true}
function team(id,side){
 const t=baseballTeam(id),v=directoryTeamVisual(id),box=el('div',undefined,'nba-side'),mark=el('span',undefined,'team-mark baseball-logo '+v.kind);
 mark.setAttribute('aria-hidden','true');mark.append(el('span',t.abbreviation));
 if(v.src){const img=el('img');img.src=v.src;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('load',()=>img.classList.add('logo-ready'),{once:true});img.addEventListener('error',()=>img.remove(),{once:true});mark.append(img)}
 box.append(mark,el('span',t.zhTW,'nba-team-name'),el('small',side,'nba-side-label'));return box;
}
const score=g=>g===null?'—':String(g);
function lineScores(g){
 const count=Math.max(g.homeInnings.length,g.awayInnings.length);if(!count)return el('p','來源未提供逐局得分。');
 const wrap=el('div',undefined,'performance-scroll'),t=el('table',undefined,'performance-table baseball-score'),thead=el('thead'),hr=el('tr');
 for(const v of ['球隊',...Array.from({length:count},(_,i)=>i+1),'R'])hr.append(el('th',v));thead.append(hr);t.append(thead);
 const tb=el('tbody');for(const side of ['home','away']){const tr=el('tr');tr.append(el('th',baseballTeam(g[side+'Id']).abbreviation));for(let i=0;i<count;i++)tr.append(el('td',score(g[side+'Innings'][i]??null)));tr.append(el('td',score(g[side+'Score'])));tb.append(tr)}t.append(tb);wrap.append(t);return wrap;
}
function card(g){
 const d=el('details',undefined,'season-game'),s=el('summary'),h=el('div',undefined,'season-head'),board=el('div',undefined,'football-scoreboard'),center=el('div',undefined,'nba-score-center'),line=el('div',undefined,'nba-score-line'),p=el('div',undefined,'nba-game-clock '+(g.status==='in_progress'?'live':''));
 d.dataset.matchId=g.id;
 const elapsed=g.status==='scheduled'&&g.startAt&&Date.parse(g.startAt)<=Date.now(),announced=g.announcementOnly===true,mlbAnnouncement=announced&&g.league==='MLB',onFeed=g.league==='MLB'&&loadedMlbIds.has(g.id),stale=mlbSourceAge(g);
 h.append(el('span',g.league+' · '+(g.date?g.date+(g.time?' '+g.time:'')+'（台灣）':g.announcedDate+'（美東日期）')),el('span',announced?(g.status==='unknown'?(mlbAnnouncement?'公告時間已過・待同步':'公告日期已過・待同步'):mlbAnnouncement?'開幕週公告':'初版公告'):elapsed?'原訂時間已過・狀態待更新':baseballStatusLabel(g)));
 line.append(el('strong',score(g.homeScore),'match-score'),el('span',':','nba-score-colon'),el('strong',score(g.awayScore),'match-score'));
 p.append(el('strong',g.status==='in_progress'&&g.inning?'第 '+g.inning+' 局':announced?(g.status==='unknown'?'比分待同步':g.time??'時間待公布'):g.status==='scheduled'?g.time:baseballStatusLabel(g),'clock-value clock-text'),el('span',announced?(mlbAnnouncement?(g.date?'開幕週公告 · 台灣時間':'美東日期 · 時間待公布'):'台灣日期 · 初版對戰公告'):g.status==='in_progress'?(stale?'來源延遲 · 保留上次比分':'上下半局未確認 · 來源取樣'):g.status==='final'?(g.league==='CPBL'?'逐局加總（R） · 待核對':'得分（R） · 待核對'):g.status==='scheduled'?(elapsed?'原訂開賽 · 待更新':'尚未開賽 · 台灣時間'):g.inning?'第 '+g.inning+' 局 · 來源取樣':'來源狀態','clock-label'));
 center.append(line,p);board.append(team(g.homeId,'主'),center,team(g.awayId,'客'));s.append(h,board);d.append(s,el('p',({postseason:'季後賽',regular:'例行賽',spring_training:'春訓',challenge:'季後挑戰賽',taiwan_series:'台灣大賽'}[g.type])+' · '+g.season+' 賽季 · '+g.source+' · '+new Date(g.observedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})+'（台灣） · '+(onFeed?(g.status==='in_progress'?'來源取樣，可能延遲':'自動同步來源紀錄'):announced?'公告資料，非即時連線':'歷史快照，非即時連線')),lineScores(g));if(announced){const note=el('p',mlbAnnouncement?'美東公告 '+g.announcedDate+(g.announcedTime?' '+g.announcedTime+'（EDT）':'，開賽時間尚待公布')+'；原訂賽程可能異動，不提供即時比分。':CPBL_ANNOUNCED_DATE+' 初版賽程，具體時間與場地尚待公布。');const links=el('p');for(const source of mlbAnnouncement?mlbAnnouncementLinks(g):CPBL_ANNOUNCEMENT_LINKS){if(links.childNodes.length)links.append(document.createTextNode(' · '));const a=el('a',source.label);a.href=source.url;a.target='_blank';a.rel='noopener noreferrer';links.append(a)}d.append(note,links)}
 if(g.revision)d.append(el('p','來源修訂待核對：保留既有完賽比分。'));return d;
}

function render(){
 const targetMonth=monthTarget(),seasonMonth=seasonReads.get(targetMonth)?.packet;
 const currentMonth=monthPacket?.month===targetMonth&&(!seasonMonth||monthPacket.observedAt>=seasonMonth.observedAt)?monthPacket:seasonMonth??null; $('month-field').hidden=period.value!=='month';
 const today=taipeiToday(),open=new Set([...games.querySelectorAll('details[open]')].map(d=>d.dataset.matchId));
 const mlb=period.value==='archive'&&!day.value?retainedMlb:withMlbAnnouncements(retainedMlb);
 const cpblGames=period.value==='archive'&&!day.value?(cpbl?.games??[]):withCpblAnnouncements(cpbl?.games??[],today);
 const statusOf=g=>g.status==='scheduled'&&g.startAt&&Date.parse(g.startAt)<=Date.now()?'unknown':g.status;
 const rows=[...mlb,...cpblGames].filter(g=>(league.value==='all'||g.league===league.value)&&(!day.value||g.date===day.value)&&(day.value||period.value==='archive'||period.value==='today'&&g.date===today||period.value==='recent'&&g.date>=shift(today,-14)&&g.date<today||period.value==='future'&&g.date>=today&&g.date<=shift(today,30)||period.value==='month'&&g.date.startsWith(month.value)||period.value==='season'&&g.season===seasonYear)&&(state.value==='all'||statusOf(g)===state.value));
 const time=v=>new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'});
 const window=feed?.window,live=feed?.live,now=Date.now();
 let mlbText=feed?'MLB 自動來源：'+(readError||feed.state==='upstream_backoff'?'同步待更新，保留已有紀錄':feed.state==='partial'?'部分資料仍待補查':'已讀取同步資料')+' · '+time(feed.observedAt)+'（台灣）':'MLB '+(league.value==='CPBL'?'本次未查詢':readStarted&&readError?'同步服務暫未取得':'同步服務讀取中')+'；保留 '+(packet?.games.length??0)+' 場歷史快照';
 if(window)mlbText+=' · 批次查詢 '+window.from+' 至 '+window.to+'（'+(window.complete?'來源查詢完成':'部分未核對')+'）';
 if(live)mlbText+=' · 近期來源觀測 '+time(live.observedAt);
 if(feed?.seasonIndex&&targetMonth?.startsWith(String(feed.seasonIndex.year))){const q=feed.seasonIndex;mlbText+=' · '+q.year+' 賽季批次查詢：'+(q.complete?'來源回傳 '+q.received+' 場':'部分資料待補查')+' · '+time(q.observedAt)+'（台灣）'}
 if(targetMonth){mlbText+=' · '+targetMonth+' 賽程：'+(monthError?'讀取失敗，保留已讀資料':!currentMonth&&(monthPending||!monthStarted)?'讀取中':mlbMonthStatus(currentMonth,targetMonth));if(currentMonth)mlbText+=' · '+time(currentMonth.observedAt)+'（台灣）'}
 
 $('source').textContent=(invalid?'部分歷史封包驗證失敗；未通過封包不顯示。 · ':'')+mlbText+' · '+(cpbl?'CPBL '+cpbl.games.length+' 場歷史快照 · '+time(cpbl.observedAt)+'（台灣）；即時來源未確認':'CPBL 尚無通過驗證的來源');
 const archiveLink=$('cpbl-archive-link');if(archiveLink&&cpbl){archiveLink.href='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+cpbl.release;archiveLink.textContent='野球革命 rebas.tw 開放資料 '+cpbl.release}
 const cpblNotice=$('cpbl-publication');cpblNotice.hidden=league.value==='MLB';
 if(!cpblNotice.hidden){cpblNotice.textContent='';const current=cpblReleaseSnapshot.tag===cpbl?.release&&(!cpblReleaseSnapshot.fingerprint||cpblReleaseSnapshot.fingerprint===cpbl?.archiveFingerprint);const link=el('a','野球革命 '+cpblReleaseSnapshot.tag);
 link.href=cpblReleaseSnapshot.url;link.target='_blank';link.rel='noopener noreferrer';
 cpblNotice.append(link,document.createTextNode(' · '+(current?'目前最新開放存檔已收錄部分賽果':'新版或修訂檔已公布，逐場資料待驗證匯入')+' · 來源發布 '+time(cpblReleaseSnapshot.publishedAt)+'（台灣），非即時比分。'+(cpbl?.rejected?' '+cpbl.rejected+' 場資料未通過完整比分驗證。':'')))}
 if(!cpblNotice.hidden){cpblNotice.append(document.createTextNode(' · '));const seasonLink=el('a','查看已公布開幕賽程');seasonLink.href='/baseball-schedule.html?mode=month&league=CPBL&month=2027-03';cpblNotice.append(seasonLink,document.createTextNode(' · '));const official=el('a','CPBL 官方賽程／比分');official.href='https://stats.cpbl.com.tw/schedule';official.target='_blank';official.rel='noopener noreferrer';cpblNotice.append(official)}
 const notice=$('mlb-publication');const official=league.value!=='CPBL'?mlbPublishedMonth(targetMonth||day.value.slice(0,7)):null;
 notice.hidden=!official;
 if(official){notice.textContent='';notice.append(document.createTextNode(official.label+' · '));const link=el('a','查看官方賽程');link.href=official.url;link.target='_blank';link.rel='noopener noreferrer';notice.append(link);if((targetMonth||day.value.slice(0,7))==='2027-03'){notice.append(document.createTextNode(' · 開幕週公告為人工交叉核對；正式逐場來源優先。'))}}
 const pendingAll=mlbTimePending(retainedMlb),pendingOpening=league.value!=='CPBL'&&!day.value&&(period.value==='month'&&month.value==='2027-03'||period.value==='season'&&seasonYear===2027)?pendingAll.filter(g=>state.value==='all'||g.status===state.value):[];
 renderSeasonOverview(mlb,pendingAll);
 $('mlb-time-pending').hidden=!pendingOpening.length;$('mlb-pending-games').replaceChildren(...pendingOpening.map(card));
 $('coverage').textContent=rows.length+' 場已收錄 · '+rows.filter(g=>g.status==='final').length+' 場來源完賽'+(rows.some(g=>g.league==='MLB'&&g.announcementOnly)?' · '+rows.filter(g=>g.league==='MLB'&&g.announcementOnly).length+' 場開幕週公告（非即時）':'')+(pendingOpening.length?' · 另 '+pendingOpening.length+' 場美東日期已公告、時間待公布':'');
 games.replaceChildren();
 if(!rows.length){
  const target=day.value||period.value==='today'&&today;
  const monthCovered=!!currentMonth?.coverage?.complete&&!currentMonth.scanning&&!monthError&&now-Date.parse(currentMonth.coverage.observedAt)<MLB_MONTH_REFRESH_MS*2;
  const covered=targetMonth?monthCovered:target?coveredMlbDate(feed,target,now):period.value==='future'?window?.complete&&window.from<=today&&window.to>=shift(today,30)&&now-Date.parse(window.observedAt)<12*3600000:period.value==='recent'?window?.complete&&window.from<=shift(today,-14)&&window.to>=shift(today,-1)&&now-Date.parse(window.observedAt)<12*3600000:false;
  const message=league.value!=='CPBL'&&covered?'MLB 來源已完成所選日期範圍查詢，沒有符合條件的已回傳賽事；不代表官方確認無比賽。':'目前沒有已收錄、符合條件的真實賽事；不代表官方沒有比賽。';
  games.append(el('div',message+(league.value!=='MLB'?' CPBL 初版公告可能未涵蓋所選日期；即時比分來源尚未接通。':'')+' 不顯示虛構比分。','empty'))
 }else{const ascending=['today','future','month','season'].includes(period.value)||!!day.value;for(const g of rows.sort((a,b)=>{const order=a.date.localeCompare(b.date)||(a.time??'99:99').localeCompare(b.time??'99:99')||a.id.localeCompare(b.id);return ascending?order:-order}).slice(0,limit)){const c=card(g);c.open=open.has(g.id)||!initialMatchOpened&&params.get('match')===g.id;if(params.get('match')===g.id)initialMatchOpened=true;games.append(c)}}
 more.hidden=rows.length<=limit;more.textContent='顯示更多賽事（'+Math.min(limit,rows.length)+'／'+rows.length+'）';
}
function renderSeasonOverview(mlb,pending){
 const panel=$('season-overview');panel.hidden=!seasonTarget();if(panel.hidden)return;
 const stats=mlbSeasonCoverage(months,seasonReads,mlb,pending);
 $('season-title').textContent=seasonYear+' MLB 賽季總覽';
 $('season-reload').disabled=seasonBusy;
 const checked=stats.filter(m=>m.checked).length;
 const n=stats.reduce((sum,m)=>sum+m.confirmed,0),a=stats.reduce((sum,m)=>sum+m.announced,0),u=stats.reduce((sum,m)=>sum+m.unknown,0);
 $('season-progress').textContent=(seasonBusy?'讀取中 · ':'')+'來源日期查詢完成 '+checked+'/'+months.length+' 個月 · 已收錄 '+n+' 場來源賽事、'+a+' 場開幕公告、'+u+' 場時間待公布';
 $('season-months').replaceChildren(...stats.map(v=>{
  const b=el('button',undefined,'baseball-season-month');b.type='button';
  b.append(el('strong',Number(v.month.slice(5))+' 月'),el('span',v.confirmed+' 場來源'+(v.announced?' · '+v.announced+' 場公告':'')+(v.unknown?' · '+v.unknown+' 場待定':'')),el('small',v.status));
  b.addEventListener('click',()=>{period.value='month';month.value=v.month;period.dispatchEvent(new Event('change'))});return b
 }));
}
async function refreshSeason(force=false){
 if(!seasonTarget()||seasonBusy||seasonStarted&&!force)return;
 seasonBusy=true;seasonStarted=true;for(const m of months)seasonReads.set(m,{state:'loading',packet:seasonReads.get(m)?.packet??null});render();
 try{await readMlbSeason(months,{onMonth:(m,r)=>{const v=retainMlbSeasonMonth(seasonReads.get(m),r);seasonReads.set(m,v);if(v.packet)retainMlb(v.packet.games);if(seasonTarget())render()}})}
 finally{seasonBusy=false;render()}
}
async function refreshDay(){
 const date=day.value,today=taipeiToday();
 if(!date||league.value==='CPBL'||date>=shift(today,-14)||dayPending||lastDayRead===date||Date.now()<(dayRetry.get(date)??0))return;
 dayPending=date;
 try{const result=await readMlbDay(date);if(result){retainMlb(result.games);dayRetry.delete(date);if(day.value===date){dayPacket=result;lastDayRead=date}}else dayRetry.set(date,Date.now()+300000)}
 catch{dayRetry.set(date,Date.now()+300000)}
 finally{dayPending='';render();if(day.value&&day.value!==date)void refreshDay()}
}
async function refreshMonth(){
 const target=monthTarget();if(!target||monthPending)return;monthPending=target;monthStarted=true;monthError=false;
 try{const p=await readMlbMonth(target);if(p){retainMlb(p.games);if(monthTarget()===target&&(!monthPacket||monthPacket.month!==target||p.observedAt>=monthPacket.observedAt))monthPacket=p}else if(monthTarget()===target)monthError=true}catch{if(monthTarget()===target)monthError=true}
 finally{monthPending=null;render();if(monthTarget()&&monthTarget()!==target)void refreshMonth()}
}
async function refresh(){
 if(pending||document.visibilityState==='hidden'||league.value==='CPBL')return;pending=true;readStarted=true;
 try{const next=await readMlbFeed();retainMlb(next.games);readError=!!feed&&next.observedAt<feed.observedAt;if(!readError)feed=next}catch{readError=true}
 finally{pending=false;render();void refreshDay();void refreshMonth()}
}
for(const node of [period,league,day,state,month])node.addEventListener('change',()=>{
 if(node===period||node===month){day.value='';dayPacket=null;lastDayRead=''}
 if(node===day){dayPacket=null;lastDayRead=''}
 limit=30;if(node!==state){monthError=false;monthStarted=false}
 render();void refreshDay();void refreshMonth();void refreshSeason();if(!readStarted)void refresh()
});
more.addEventListener('click',()=>{limit+=30;render()});
$('archive').addEventListener('click',()=>{day.value='';dayPacket=null;lastDayRead='';state.value='all';period.value='archive';limit=30;render()});
$('season-reload').addEventListener('click',()=>void refreshSeason(true));
render();void refresh();void refreshMonth();void refreshSeason();window.setInterval(()=>void refresh(),MLB_BROWSER_MS);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void refresh()});

// Return to the shared scoreboard without losing the selected date.
function updateScoreboardBack(){for(const a of document.querySelectorAll('a[data-scoreboard-back]'))a.href='/'+scoreboardHref({sport:'baseball',date:day.value||taipeiDateFallback(),status:'all',league:league.value});}
function taipeiDateFallback(){return taipeiToday();}
updateScoreboardBack();day.addEventListener('change',updateScoreboardBack);
league.addEventListener('change',updateScoreboardBack);

