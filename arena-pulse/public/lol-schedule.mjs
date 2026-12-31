import {lolLiveHref} from './lol-live-core.mjs';
import {scoreboardHref} from './scoreboard-core.mjs';
import {lolHistorySnapshot as data} from './lol-source-data.mjs';
import {lolSeriesSnapshot as basePacket} from './lol-series-data.mjs';
import {readLolNative,LOL_NATIVE_POLL_MS} from './lol-native-feed.mjs';
import {withLolSecondary,validEssUrl} from "./lol-secondary-core.mjs";
import {withLolFinalResults,validEssResultUrl} from "./lol-secondary-results-core.mjs";
const visiblePacket=raw=>withLolFinalResults(withLolSecondary(raw));
let rawPacket=basePacket,packet=visiblePacket(rawPacket);
import {lolSourceLeagues,lolSourceTeam,sourceGames,sourceSeries} from './lol-schedule-core.mjs';
import {seriesFilter,seriesStatusLabel,seriesProgress,savedSeries,seriesSnapshotStale,seriesBrowseDate} from './lol-series-core.mjs';
import {calendarFor,leagueCoverage} from './lol-calendar.mjs';
import {upcomingDaysMarkup} from './lol-upcoming-days.mjs';
import {verifySeriesMaps,orderedHistoryGames} from './lol-series-map-core.mjs';
import {fixtureTimePresentation} from './lol-fixture-evidence.mjs';
import {taipeiDate} from './contract.mjs';
import {lolMatchDetail,lolMatchHref,lolMatchListHref} from './lol-match-detail-core.mjs';
const el=id=>document.getElementById(id), period=el('period'),league=el('league'),day=el('day'),more=el('more'),moreSeries=el('more-series');
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const permanentSaved=savedSeries(withLolFinalResults(basePacket));
let allSaved=savedSeries(packet);
const allMaps=[...(data.archivedGames||[]),...data.games];
let verifiedMaps=verifySeriesMaps(allSaved,allMaps);
let limit=40,seriesLimit=30;
for(const l of lolSourceLeagues){const option=document.createElement('option');option.value=l;option.textContent=l;league.append(option)}
const q=new URLSearchParams(location.search),hasMatch=q.has('match'),selectedMatch=q.get('match');if(['archive','saved','recent','today','future','published'].includes(q.get('mode')))period.value=q.get('mode');
if(lolSourceLeagues.includes(q.get('league')))league.value=q.get('league');
if(/^\d{4}-\d{2}-\d{2}$/.test(q.get('date')??''))day.value=q.get('date');
function team(name,l,full=false){const t=lolSourceTeam(name,l);return '<div class="lol-result-team"><div class="lol-emblem">'+(t?'<img src="'+esc(t.sourceUrl)+'" alt="" loading="lazy">':esc(name.split(/\s+/).map(x=>x[0]).join('').slice(0,4).toUpperCase()))+'</div><span>'+esc(t?.abbreviation||name)+'</span>'+(full&&t?.abbreviation&&t.abbreviation!==name?'<strong class="lol-detail-name">'+esc(name)+'</strong>':'')+'</div>'}
function stamp(s){const n=Date.parse(s);return Number.isFinite(n)?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short',hourCycle:'h23'}).format(n):'未提供'}
function score(a,b){return (Number.isInteger(a)?a:'—')+' : '+(Number.isInteger(b)?b:'—')}
const safe=(s)=>typeof s==='string'&&s.startsWith('https://trixcity.lol/')?esc(s):null;

function seriesCard(g,check,now,{detail=false,context={}}={}){
 const stale=g.status==='live'&&seriesSnapshotStale(g.sourcePublishedAt||packet.sourceResultsModified||g.liveObservedAt||packet.checkedAt,now);
 const status=stale?'上次快照進行中｜現況待更新':seriesStatusLabel(g,now),timing=fixtureTimePresentation(g),when=g.date?g.date+' '+(timing.slot>1?timing.label+'（台灣日期；固定時刻未公布）':timing.when): (g.sourceDate||'日期未提供')+'（來源日期，時區未提供）';
 const isChecked=Boolean(check),secondary=g.id.startsWith("ess:"),src=secondary&&validEssUrl(g.sourceUrl,g.league)?esc(g.sourceUrl):safe(g.sourceUrl);
 // The one independently verified result keeps its Taiwan date and known BO5, while source dates are not guessed.
 const browse=seriesBrowseDate(g,verifiedMaps);
 const labelDate=isChecked?check.date+'（台灣，獨立核對）':browse.basis==='maps'?browse.date+'（台灣，單局資料核對；開賽時間未提供）':browse.basis==='secondary-result'?browse.date+'（台灣，第二來源列示日期）':when;
 const sub=stale?'上次比分｜目前局數待更新':isChecked?'BO5 · 最終勝局':seriesProgress(g,now);
 const verified=verifiedMaps.get(g.id);
 const maps=verified?'<div class="lol-map-sequence" aria-label="跨來源核對單局勝負">'+verified.maps.map(m=>'<span><small>第 '+m.number+' 局</small><b>'+esc(lolSourceTeam(g[m.winner],g.league)?.abbreviation||g[m.winner])+'</b></span>').join('')+'</div><p class="lol-result-foot"><a href="https://chaincc.lol/free/data">ChainCC</a> 單局勝負與系列比分一致（單局資料台灣日期 '+esc(verified.mapDate)+'）</p>':'';
 const revision=(g.previousStartUtc?' · 原訂 '+stamp(g.previousStartUtc)+'（台灣）':'')+(g.previousScore?' · 更正前 '+esc(g.previousScore.join(':')):'');
 const last=Array.isArray(g.lastLiveScore)&&g.lastLiveScore.every(Number.isInteger)?'<p class="lol-result-foot">上次來源比分 '+esc(g.lastLiveScore.join(' : '))+' · '+esc(stamp(g.lastLiveObservedAt))+'（台灣；非目前比分）</p>':'';
 const evidence=g.secondaryFinalEvidence,conflict=g.secondaryFinalConflict;
 const resultEvidence=evidence&&validEssResultUrl(evidence.sourceUrl,g.league)?'<p class="lol-result-foot"><a href="'+esc(evidence.sourceUrl)+'">Esports Schedule／Liquipedia</a> '+(g.finalViaSecondary?'補充完賽比分':'同上游完賽比分一致')+'｜來源列示 '+esc(stamp(evidence.listedUtc))+'（台灣；非確認實際開賽）｜本站觀測 '+esc(stamp(evidence.observedAt))+'</p>':'';
 const conflictEvidence=conflict&&validEssResultUrl(conflict.sourceUrl,g.league)?'<p class="lol-result-foot">⚠ 第二來源比分 '+esc(conflict.score.join(' : '))+' 不一致；保留原紀錄，不自動覆蓋。<a href="'+esc(conflict.sourceUrl)+'">來源</a></p>':'';
 const publication=g.sourcePublishedAt?'<p class="lol-result-foot">來源發布 '+esc(stamp(g.sourcePublishedAt))+'（台灣；非比賽時間）</p>':'';
 const observed=g.status==='live'?'<p class="lol-result-foot">本站首次觀測此賽中比分：'+esc(stamp(g.liveObservedAt||packet.checkedAt))+'（台灣，非實況時間）</p>':'';
 return '<article class="lol-result lol-series-card"><div class="lol-header"><strong>'+esc(g.league)+'</strong><span>'+esc(status)+(isChecked?' · 交叉核對':'')+'</span></div><div class="lol-series-date">'+esc(labelDate)+revision+'</div><div class="lol-result-grid">'+team(g.a,g.league,detail)+'<div class="lol-result-score">'+score(g.aScore,g.bScore)+'<small>'+esc(sub)+'</small></div>'+team(g.b,g.league,detail)+'</div>' +maps+last+publication+observed+resultEvidence+conflictEvidence+'<p class="lol-result-foot">'+(detail?'資料來源':esc(g.a)+' vs '+esc(g.b))+(src?' · <a href="'+src+'">'+ (secondary?'Esports Schedule／Liquipedia 賽程':g.finalViaSecondary?'Trixcity 原始賽程':'Trixcity 來源')+'</a>':'')+(g.secondarySourceUrl&&validEssUrl(g.secondarySourceUrl,g.league)?' · <a href="'+esc(g.secondarySourceUrl)+'">Esports Schedule 同上游核對</a>':'')+(timing.source?' · <a href="'+esc(timing.source)+'">官方賽程核對</a>':'')+(isChecked?' · <a href="'+esc(check.source)+'">獨立賽果報導</a> · <a href="'+esc(check.scheduleSource)+'">賽程核對</a>':'')+'</p>'+(detail?'':'<a class="lol-detail-link" href="'+esc(lolMatchHref(g.id,context))+'">賽事詳情 ›</a>')+'</article>'
}
function mapCard(g,context){return '<article class="lol-result" data-map-number="'+esc(g.number)+'"'+(g.seriesId?' data-series-id="'+esc(g.seriesId)+'"':'')+'><div class="lol-header"><strong>'+esc(g.league)+'</strong><span>'+esc(g.date)+' · 單局完賽</span></div><div class="lol-result-grid">'+team(g.a,g.league)+'<div class="lol-result-score">'+(g.winner==='a'?1:0)+' : '+(g.winner==='b'?1:0)+'<small>來源第 '+g.number+' 局 · 單局勝負</small></div>'+team(g.b,g.league)+'</div><p class="lol-result-foot">'+esc(g.a)+' vs '+esc(g.b)+' · 非系列賽最終比分</p>'+(g.seriesId?'<a class="lol-detail-link" href="'+esc(lolMatchHref(g.seriesId,context))+'">查看核對系列賽 ›</a>':'')+'</article>'}
function drawCalendar(opts){
 const today=opts.today;
 const chosen=opts.league==='all'?lolSourceLeagues:[opts.league];
 el('region-coverage').innerHTML=chosen.map(l=>{
  const c=leagueCoverage([...packet.matches,...(packet.archivedFinals||[])],l,today);
  const entry=(packet.sourceCatalog||[]).find(x=>x.league===l);
  const source=packet.sourceCounts?.[l];
  const sourceDetail=source?'保存快照的來源收錄：未開賽 '+source.scheduled+'、賽中 '+source.live+'、完賽 '+source.final+'（不等於已保存數）':entry?'來源目錄有此賽區，不代表有逐場資料':'保存快照沒有此賽區逐場資料';
  const title=entry&&safe(entry.sourceUrl)?'<p><a href="'+safe(entry.sourceUrl)+'">'+esc(entry.name)+'</a>（來源目錄項目，不代表新賽季）</p>':'';

  const sec=packet.secondaryCoverage?.[l];
  const secText=sec?'<p><a href="'+esc(sec.sourceUrl)+'">Esports Schedule（同一 Liquipedia 上游）</a>：'+(['available','partial'].includes(sec.state)?(sec.state==='partial'?'部分來源待更新；':'')+'未來 '+sec.available+' 場；吻合 '+sec.matched+'、補充 '+sec.added+'、未合併 '+sec.unmatched:'來源待更新')+(sec.elapsedPending?'；原訂時間已過、待確認 '+sec.elapsedPending+' 場':'')+'（非即時）</p>':'';
  const historical=permanentSaved.filter(g=>g.league===l),mapCount=allMaps.filter(g=>g.league===l).length,matched=historical.filter(g=>verifiedMaps.has(g.id)).length;
  return '<div class="lol-region"><strong>'+esc(l)+'</strong><span>未來逐場 '+c.future+' · 已保存系列賽 '+historical.length+' · 單局 '+mapCount+'</span><span>逐局核對 '+matched+' 場 · 公告階段 '+c.windows+'</span><p>'+esc(sourceDetail)+'</p>'+title+secText+(c.notice&&!c.future?'<p>'+esc(c.notice.text)+' <a href="'+esc(c.notice.source)+'">官方公告</a></p>':!c.future&&!c.windows?'<p>尚未取得未來賽程</p>':'')+'</div>';
 }).join('');
 const futureRegions=new Set(packet.matches.filter(g=>g.status==='scheduled'&&g.date>=today).map(g=>g.league));
 el('source-catalog').textContent='全部指定賽事分類 '+lolSourceLeagues.length+' 類，已取得未來逐場賽程 '+futureRegions.size+' 類；其餘未取得不代表沒有比賽。 Trixcity 來源目錄 '+(packet.sourceCatalog?.length??0)+' 個項目（含其他賽事）；'+(packet.catalogAvailable?'本次資料生成時成功讀取。':'本次目錄未更新，保留上一份目錄。')+' 目錄與逐場供應範圍可能不同。'+(packet.feedsAvailable&&(!packet.feedsAvailable.upcoming||!packet.feedsAvailable.results)?' 本次部分賽事來源異常，已保存先前有效資料。':'');
 const windows=calendarFor({...opts,period:'published'});
 el('calendar-section').querySelector('summary').textContent='各賽區資料涵蓋及官方賽季時程（'+windows.length+' 個日期範圍）';
 el('calendar-list').innerHTML=windows.length?windows.map(x=>'<div class="lol-calendar-item"><span class="lol-calendar-date">'+esc(x.from)+(x.to===x.from?'':' ～ '+esc(x.to))+'</span><strong>'+esc(x.league)+' · '+esc(x.label)+'</strong><a href="'+esc(x.source)+'">官方公告</a></div>').join(''):'<p class="season-source">本範圍尚無已收錄的官方賽季日期。</p>';
}

function selectedDetail(now=Date.now()){return hasMatch?lolMatchDetail(packet,selectedMatch,now,verifiedMaps):null}
const routeContext=()=>({mode:q.get('mode'),league:q.get('league'),date:q.get('date')});
function renderDetail(now){
 const detail=selectedDetail(now);
 el('match-detail').hidden=!hasMatch;
 if(!hasMatch)return;
 for(const id of ['fixture-controls','coverage','upcoming-days','retention','series','calendar-section','map-section','undated-live'])el(id).hidden=true;
 el('live-heading').textContent='資料來源與更新';
 el('live-state').hidden=true;
 el('match-list-back').href=lolMatchListHref(detail,routeContext());
 if(!detail){
  el('match-detail-body').innerHTML='<div class="lol-empty"><strong>目前未取得此場賽事資料</strong>請返回賽事列表查詢，本站不以其他賽事或虛構資料代替。</div>';
  return;
 }
 const {game,check,date,dateBasis,time,sourceDate,bestOf,completedGames,winner,publication,checkedAt,state,stale}=detail;
 if(lolSourceLeagues.includes(game.league))league.value=game.league;
 el('watch-entry').href=lolLiveHref(game.league);
 const fact=(label,value)=>'<div><dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd></div>';
 const maps=verifiedMaps.get(game.id),timing=fixtureTimePresentation(game);
 const unavailableMaps=state==='final'&&!maps?'<p class="lol-detail-note">此場尚無可獨立核對的逐局勝負紀錄；不推測各局順序。</p>':'';
 el('match-detail-body').innerHTML=seriesCard(game,check,now,{detail:true})+
 '<dl class="lol-detail-facts">'+fact('賽區',game.league)+fact('賽事日期',date?date+(dateBasis==='maps'?'（台灣，單局資料核對）':'（台灣）'):sourceDate?sourceDate+'（來源日期，時區未提供）':'日期未提供')+
 (dateBasis==='maps'&&sourceDate?fact('原始系列賽來源日期',sourceDate+'（時區未提供）'):'')+
 fact('預定開賽時間',timing.detail)+(timing.estimate?fact('來源時段參考（非官方固定）',timing.estimate+'（台灣；依前場結束調整）'):'')+fact('賽制',bestOf?'BO'+bestOf:'未提供')+
 fact('已完成局數',completedGames===null?(stale?'上次快照，待更新':'未提供'):completedGames+' 局')+
 fact('最終勝隊',winner??'尚未確認')+
 fact('來源快照發布',publication?stamp(publication)+'（台灣，非比賽時間）':'未提供')+
 fact('本站快照檢查',checkedAt?stamp(checkedAt)+'（台灣）':'未提供')+'</dl>'+unavailableMaps;
}

function draw(){
 const today=taipeiDate();
 if(hasMatch){renderDetail(Date.now());return}
 const opts={period:period.value,league:league.value,day:day.value,today,now:Date.now(),verifiedMaps};
 const games=orderedHistoryGames(sourceGames(data,opts),allSaved,verifiedMaps),independent=sourceSeries(opts),series=seriesFilter(packet,opts);
 const live=packet.matches.filter(g=>g.status==='live'&&(opts.league==='all'||g.league===opts.league));
 el('live-state').textContent=live.length?(live.every(g=>seriesSnapshotStale(g.sourcePublishedAt||packet.sourceResultsModified||g.liveObservedAt||packet.checkedAt,opts.now))?'過時快照曾標示進行中 '+live.length+' 場，現況待更新。':'來源快照標示進行中 '+live.length+' 場（可能延遲；請查看來源時間與比賽卡）'):'本次站內快照未取得賽中比分，不代表現場沒有比賽。';
 const undated=opts.period==='today'&&!opts.day?live.filter(g=>!g.date):[];
 el('undated-live').hidden=!undated.length;
 el('undated-live').innerHTML=undated.map(g=>seriesCard(g,null,opts.now,{context:{mode:opts.period,league:opts.league,date:opts.day}})).join('');
 drawCalendar(opts);
 const check=independent.find(g=>g.id==='worlds-2026-final'),checkedSource=allSaved.find(g=>g.id==='trix:900269'&&g.status==='final'&&g.a==='Gen.G Esports'&&g.b==='Bilibili Gaming'&&g.aScore===1&&g.bScore===3);
 if(check&&checkedSource&&!series.some(g=>g.id===checkedSource.id))series.push(checkedSource);
 if(check&&!checkedSource)series.push({...check,status:'final',bestOf:5,time:null});
 series.sort((a,b)=>(seriesBrowseDate(a,verifiedMaps).date||a.sourceDate||'').localeCompare(seriesBrowseDate(b,verifiedMaps).date||b.sourceDate||'')||(a.time||'').localeCompare(b.time||''));
 if(['archive','saved','recent'].includes(opts.period))series.reverse();
 const n=series.length,up=packet.matches.filter(g=>g.status==='scheduled'&&g.date>=today).length;
 el('coverage').textContent='系列賽快照生成 '+stamp(packet.checkedAt)+'（台灣）｜已公布未來賽程 '+up+' 場｜本範圍 '+n+' 場。來源通常每日發布，站內每 15 分鐘檢查（非即時）；未取得資料不代表沒有比賽。';
 el('retention').textContent='已保存 '+permanentSaved.length+' 場系列賽（其中 '+permanentSaved.filter(g=>verifiedMaps.has(g.id)).length+' 場系列賽與單局勝負一致；本頁另讀取 '+(allSaved.length-permanentSaved.length)+' 場尚待排程保存）、'+allMaps.length+' 局單局賽果（其中 '+(packet.archivedFinals?.length??0)+' 場、'+(data.archivedGames?.length??0)+' 局已移出近期視窗但仍可查閱）｜來源異常隔離 '+(packet.quarantinedRows??0)+' 筆。'+(packet.feedsAvailable&&(!packet.feedsAvailable.upcoming||!packet.feedsAvailable.results)?' 來源部分異常，未以空內容覆蓋資料。':'');
 const resultCoverage=packet.secondaryResultCoverage;
 if(resultCoverage)el('retention').textContent+='｜完賽第二發布端：一致 '+resultCoverage.matched+' 場、補充 '+resultCoverage.fallback+' 場、比分衝突 '+resultCoverage.conflicts+' 場、未配對 '+resultCoverage.unmatched+' 場'+(resultCoverage.quarantined?'、異常隔離 '+resultCoverage.quarantined+' 場':'')+'（同 Liquipedia 上游'+(resultCoverage.state==='available'?'；非即時':'；本次未取得，保留舊紀錄')+'）。';
 el('series-list').innerHTML=n?series.slice(0,seriesLimit).map(g=>seriesCard(g,check&&(g.id===checkedSource?.id||g.id===check.id)?check:null,opts.now,{context:{mode:opts.period,league:opts.league,date:opts.day}})).join(''):'<div class="lol-empty"><strong>此範圍尚無已收錄系列賽</strong>請切換至未來賽程、已公布完整賽程或歷史賽果；資料來源可能延遲。</div>';
 moreSeries.hidden=n<=seriesLimit;
 // Keep the actual next match dates visible without claiming that phase windows are fixtures.
 el('upcoming-days').innerHTML=['recent','archive','saved'].includes(opts.period)?'':upcomingDaysMarkup(packet.matches,{league:opts.league,today,selected:opts.day,now:opts.now,
  href:date=>'/lol-schedule.html?'+new URLSearchParams({mode:'today',league:opts.league,date})});
 el('map-section').hidden=!games.length&&!['archive','saved'].includes(opts.period);
 el('map-coverage').textContent='ChainCC 歷史快照 '+data.checkedDate+'｜最近活躍期 '+data.windowStart+'～'+data.latest+'｜近期 '+data.games.length+' 局、已保存 '+allMaps.length+' 局。'+(data.unavailableYears?.length?' 部分年度資料未取得（'+data.unavailableYears.join('、')+'），舊賽果已保留。':'');
 el('games').innerHTML=games.length?games.slice(0,limit).map(g=>mapCard(g,{mode:opts.period,league:opts.league,date:opts.day||g.date})).join(''):'<div class="lol-empty"><strong>此範圍尚未取得真實單局資料</strong>未提供虛構比分。</div>';
 more.hidden=games.length<=limit;
}
for(const control of [period,league,day])control.addEventListener('change',()=>{if(control===period)day.value='';limit=40;seriesLimit=30;draw()});
el('archive').addEventListener('click',()=>{period.value='archive';day.value='';limit=40;seriesLimit=30;draw()});
more.addEventListener('click',()=>{limit+=40;draw()});moreSeries.addEventListener('click',()=>{seriesLimit+=30;draw()});draw();

// Return to the shared scoreboard without losing the selected date.
function updateScoreboardBack(){const detail=selectedDetail();for(const a of document.querySelectorAll('a[data-scoreboard-back]'))a.href='/'+scoreboardHref({sport:'lol',date:(hasMatch?detail?.date:day.value)||taipeiDateFallback(),status:'all',league:detail?.game.league||league.value});}
function taipeiDateFallback(){return taipeiDate();}
updateScoreboardBack();day.addEventListener('change',updateScoreboardBack);
league.addEventListener('change',updateScoreboardBack);

function updateWatchEntry(){el('watch-entry').href=lolLiveHref(league.value);}
league.addEventListener('change',updateWatchEntry);updateWatchEntry();

let attempted=-Infinity,reading=false;
async function refreshNative(){
 if(document.hidden||reading||Date.now()-attempted<LOL_NATIVE_POLL_MS)return;
 attempted=Date.now();reading=true;
 el('native-status').textContent='正在檢查公開來源，保留既有資料…';
 try{
  rawPacket=await readLolNative(rawPacket);packet=visiblePacket(rawPacket);allSaved=savedSeries(packet);verifiedMaps=verifySeriesMaps(allSaved,allMaps);
  const partial=!packet.nativeAvailable.upcoming||!packet.nativeAvailable.results||!!packet.nativeQuarantined;
  const older=Object.values(packet.nativePublicationState||{}).includes('older');
  el('native-status').textContent=(older?'來源快照較舊，保留較新資料':partial?'部分來源待更新':'原生公開來源已讀取')+' · 檢查 '+stamp(packet.nativeCheckedAt)+'（台灣）｜比分發布 '+stamp(packet.sourceResultsModified)+'（台灣）｜賽程發布 '+stamp(packet.sourceUpcomingModified)+'（台灣）'+(packet.nativeQuarantined?'｜隔離 '+packet.nativeQuarantined+' 筆異常資料':'');
  draw();updateScoreboardBack();
 }catch{el('native-status').textContent='公開來源暫未取得，保留已保存資料；下一次於 15 分鐘後檢查。'}
 finally{reading=false}
}
document.addEventListener('visibilitychange',refreshNative);setInterval(()=>{if(!document.hidden){if(packet.matches.some(g=>g.status==='live'))draw();refreshNative()}},30000);refreshNative();

