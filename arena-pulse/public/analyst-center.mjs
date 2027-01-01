import {latestFollowedGroups} from './analyst-following-core.mjs';
import {groupMatchAnalyses,marketNames} from './analyst-match-groups.mjs';
import {renderMatchGroups} from './analyst-match-reader.mjs?v=rc-status-1';
import {readResultObservations} from './analyst-result-status.mjs?v=rc-status-1';
import {initManagement} from './analyst-management-ui.mjs';
import {scopePublic} from './analyst-directory-core.mjs?v=paid-rank-1';
import {initDirectory,byline} from './analyst-directory-ui.mjs?v=paid-rank-1';
import {initDaily} from './nba-public-daily-ui.mjs';
import {loadCenterData,readPreparationFeed} from './analyst-center-data.mjs';
import {leagues,publisher,outcomes,projectCenter,publicRecords,countRecords,filterRecords,matchesReady,createCandidate,createPreparationDraft,unreviewedNbaMatches,directionText,markets} from './analyst-center-core.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const opt=(value,name)=>{const o=el('option',name);o.value=value;return o};
const button=(label,fn,cls='button secondary')=>{const b=el('button',label,cls);b.type='button';b.addEventListener('click',fn);return b};
const link=(label,href,cls='button secondary')=>{const a=el('a',label,cls);a.href=href;return a};
const fmt=t=>t?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t)):'時間未提供';
const now=()=>new Date().toISOString(),params=new URLSearchParams(location.search);
const manage=params.get('view')==='manage',workspace=manage||params.get('view')==='workspace';let sport=(Object.hasOwn(leagues,params.get('sport'))||params.get('sport')==='baseball')?params.get('sport'):'all',data;
try{data=loadCenterData()}catch{data={nba:null,football:null}}
let matchScope=params.get('match')??'';const dateParam=params.get('date')??'';if(/^\d{4}-\d{2}-\d{2}$/.test(dateParam))$('analysis-date').value=dateParam;for(const [k,v] of Object.entries(marketNames))$('analysis-market').append(opt(k,v));
const initial=projectCenter(data,now());let projection=initial,directory=null,directRows=[],directPerformanceRows=[],paidPerformanceRows=[],nicknames=[],directState='checking',directDetail='',historyNext=null,historyAsOf=null,historyBusy=false,historyAwaiting=0,observations=new Map();
$('publisher-name').textContent=publisher.name;$('publisher-description').textContent=publisher.description;
$('workspace-link').textContent=workspace?'公開主頁':'登入發布';$('workspace-link').href=workspace?'/analysts.html':'/analyst-members.html';
$('public-view').hidden=workspace;$('workspace-view').hidden=!workspace;
const groupFor=s=>s==='NBA'?data.nba:s==='football'?data.football:null;
const sourceLink=s=>s==='NBA'?'/nba-seasons.html':s==='football'?'/football-schedule.html':s==='LoL'?'/lol-schedule.html':s==='baseball'?'/baseball-schedule.html':'/baseball-schedule.html?league='+encodeURIComponent(s);
const matchLink=r=>r.sport==='NBA'?'/#match/'+encodeURI(r.match.id)+'?date='+encodeURIComponent(r.match.date):'/#match/'+encodeURI(r.match.id)+'?league='+encodeURIComponent(r.match.league)+'&date='+encodeURIComponent(r.match.date);
function blank(title,desc,href,label){const d=el('div',undefined,'empty');d.append(el('strong',title),el('p',desc));if(href)d.append(link(label,href,'text-link'));return d}
function addCopyResult(b,text){b.textContent=text;setTimeout(()=>{if(b.isConnected)b.textContent='複製公開分析'},2000)}
function record(r,review=false){
 const d=el('details',undefined,'record'),head=el('summary'),meta=el('div',undefined,'meta');meta.append(el('span',r.match.league),el('span',fmt(r.match.startAt)+' 台灣'),el('span',r.category==='featured'?'焦點賽事':'一般賽事'));
 const author=byline(r,directory?.model);if(author)meta.append(el('span',author.name));
 if(r.performanceExcluded)meta.append(el('span','測試稿 · 不計績效','tag review'));
 if(r.settlement?.state==='settled')meta.append(el('span',r.recordedAt?'已保存結算 #'+r.ledgerSequence:'已核對賽果結算','tag'));
 if(!r.visible)meta.append(el('span','發布證明待確認','tag review'));
 head.append(meta,el('h3',r.title),el('p',r.summary),el('p',r.match.away+'（客） vs '+r.match.home+'（主）','scoreline'));
 if(r.finalScore)head.append(el('p','已核對賽果（主：客） '+r.finalScore.join(' : '),'muted'));
 const ul=el('ul',undefined,'directions');for(const item of r.directions){const li=el('li'),state=item.state,labels=el('span',item.label);if(review&&item.candidate&&['review','pending'].includes(state))labels.append(el('small',' · 預結算 '+outcomes[item.candidate],'muted'));li.append(labels,el('span',outcomes[state]??'待核對','tag '+state));ul.append(li)}if(r.directions.length)head.append(ul);d.append(head);
 d.append(el('p',r.body,'body'),el('p',r.publishedAt?(r.publicationKind==='direct'?'自主發布時間：':'賽前發布核對時間：')+fmt(r.publishedAt)+'（台灣）':'尚無賽前發布證明；不計入績效。','muted'));
 const a=el('div',undefined,'record-actions');a.append(link('查看賽事',matchLink(r)));if(author)a.append(link('作者主頁','/analysts.html?analyst='+encodeURIComponent(author.id)));if(r.visible){const b=button('複製公開分析',async()=>{try{await navigator.clipboard.writeText([r.title,r.match.away+' vs '+r.match.home,r.summary,...r.directions.map(x=>x.label),r.body].join('\n'));addCopyResult(b,'已複製')}catch{addCopyResult(b,'複製失敗，請選取文字')}});a.append(b)}d.append(a);return d;
}
function renderPublic(){
 projection={...projectCenter(data,now()),directRows,nicknames,paidPerformanceRows,directPerformanceRows:directState==='legacy'?undefined:directPerformanceRows,directComplete:directState==='available'};directory?.update(projection);const following=directory?.mode==='following',profileScope=directory?.scope(),activeSport=profileScope?.sport??sport,all=publicRecords(directory?.model.valid?directory.articleRows():(directory?.profile||following)?[]:projection.rows);const limited=['MLB','CPBL','LoL','baseball'].includes(activeSport),error=activeSport==='all'?projection.errors.length>0:projection.errors.includes(activeSport);
 $('coverage-note').textContent=error?'部分審核資料無法驗證，僅顯示可讀取紀錄':limited?'尚未啟用正式分析結算':'賽前發布證明及已核對賽果結算'+(directState==='available'?' · 含自主發布及已保存結算':directState==='legacy'?' · 長期帳本未啟用，僅顯示近期文章':directState==='partial'?' · 歷史尚未載入完整，累計暫停':directState==='unavailable'?' · 自主發布資料暫不可用'+(directDetail?'（'+directDetail+'）':''):' · 讀取中');const perf=directory?.model.performanceRows??all;const c=countRecords(profileScope?scopePublic(perf,{...profileScope,includeUpcoming:true},now()):filterRecords(perf,{sport:activeSport}));
 const metrics=[['歷史文章',c.articles,''],['命中',c.hit,'hit'],['未中',c.miss,'miss'],['走盤',c.push,''],['待結算',c.pending,''],['命中率',c.rate===null?'—':(c.rate*100).toFixed(1)+'%','rate']];
 $('metrics').replaceChildren(...metrics.map(([name,value,cls])=>{const d=el('div',undefined,'metric '+cls);d.append(el('h3',name),el('strong',limited||error||directState!=='available'||(!directory?.model.valid||directory.model.directComplete===false)?'—':String(value)));return d}));
 const rows=filterRecords(all,{sport:activeSport==='baseball'?'all':activeSport,query:$('search').value});
 const groups=groupMatchAnalyses(rows,{sport:activeSport,date:$('analysis-date').value,match:matchScope,market:$('analysis-market').value,state:$('state').value});$('result-count').textContent=following&&!groups.length&&directory.followCount()&&(directState!=='available'||!directory.model.directComplete||error)?'資料待核對':groups.length+' 場賽事';
 $('match-scope').hidden=!matchScope;$('match-scope-label').textContent=matchScope?'僅顯示所選賽事':'';
 const host=$('records');host.replaceChildren();if(groups.length)renderMatchGroups(host,following?latestFollowedGroups(groups):directory?.profile?[...groups].reverse():groups,{people:directory?.model.people??[],matchLink,showPublishedDate:following,observations});else if(following&&!directory.model.valid)host.append(blank('分析師資料待核對','目前無法核對追蹤對象，請稍後重新讀取。'));else if(following&&!directory.followCount())host.append(blank('尚未追蹤分析師','追蹤之後，這裡就會集中顯示他們的公開文章。','/analysts.html?view=directory','瀏覽分析師名單 ›'));else if(following&&(directState!=='available'||!directory.model.directComplete||error))host.append(blank('尚未取得完整公開分析','目前未讀取到符合條件的分析，不代表分析師沒有發布；請稍後重試或載入更多歷史。'));else if(limited)host.append(blank('尚未啟用公開分析','此類賽事可查閱既有真實賽程；未建立可靠發布與賽果審核之前不計入績效。',sourceLink(activeSport),'查看賽程 ›'));else if(error)host.append(blank('審核資料待核對','來源驗證未通過或暫時不可用，暫不顯示推測績效。'));else if(following)host.append(blank('目前沒有符合條件的公開分析','可切換分析師、運動、日期或盤口，查看其他已發布內容。'));else host.append(blank('目前沒有符合條件的已驗證公開文章','正式發布並核對賽前時間後，文章及績效會出現在這裡。'));
}
function renderReview(){projection=projectCenter(data,now());const rows=filterRecords(projection.rows,{sport});const host=$('review-records');host.replaceChildren();if(rows.length)host.append(...rows.map(r=>record(r,true)));else host.append(blank(projection.errors.length?'目前無可核對紀錄':'尚無已核准文章',projection.errors.length?'部分來源無法驗證，未推測紀錄。':'完成授權審核後，可在此追蹤發布證明、預結算及正式結算。'))}
function setTabs(){for(const b of $('sport-tabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.sport===sport||b.dataset.sport==='baseball'&&['MLB','CPBL'].includes(sport)))}
for(const b of $('sport-tabs').querySelectorAll('button'))b.addEventListener('click',()=>{sport=b.dataset.sport;matchScope='';setTabs();if(workspace)renderReview();else renderPublic()});setTabs();$('search').addEventListener('input',renderPublic);$('state').addEventListener('change',renderPublic);$('analysis-date').addEventListener('change',()=>{matchScope='';renderPublic();});$('analysis-market').addEventListener('change',renderPublic);
let validated=null,inFlight=false,prepFeed=null,preparing=false;const form=$('draft-form'),ruleList=$('rules'),draftSport=$('draft-sport');
const clearValidation=()=>{validated=null;$('confirm').checked=false;$('confirm').disabled=true;$('copy-json').disabled=true;$('download-json').disabled=true;$('draft-preview').textContent='草稿尚未驗證。'};
function feedback(msg,error=false){$('feedback').textContent=msg;$('feedback').classList.toggle('error',error)}
function report(e){feedback(({NOT_PRE_GAME:'賽事未經核對或已開賽，請重新選擇並更新資料。',DUPLICATE_ARTICLE:'文章 ID 或足球賽事已有文章，不可覆寫。',INVALID_ARTICLE:'請核對 ID、內容及方向格式。',INVALID_ARTICLE_TEXT:'標題、摘要及正文不得留空。',INVALID_ANALYSIS_RULE:'請完成分析方向並核對數字。',INVALID_DIRECTION:'分析方向格式不符。',INVALID_FOOTBALL_ANALYSIS:'請核對足球文章與方向格式。',DUPLICATE_DIRECTION:'分析方向不可重複。'})[e?.message]??'資料未通過驗證，請核對欄位及來源。',true)}
const fieldLabels={side:'球隊',direction:'方向',line:'分數線',min:'最小淨勝分',max:'最大淨勝分'};
function addRule(){if(ruleList.childElementCount>=5)return;const wrap=el('div',undefined,'rule'),top=el('div',undefined,'rule-top'),market=el('select'),fields=el('div',undefined,'rule-fields');market.dataset.rule='market';market.setAttribute('aria-label','方向類型');market.append(opt('','選擇類型'),...Object.entries(markets).map(([k,v])=>opt(k,v.label)));top.append(el('strong','分析方向'),button('移除',()=>{wrap.remove();clearValidation();toggleAdd()},'remove'));const label=el('label','方向類型');label.append(market);wrap.append(top,label,fields);ruleList.append(wrap);
 market.addEventListener('change',()=>{fields.replaceChildren();for(const k of markets[market.value]?.fields??[]){const l=el('label',fieldLabels[k]);let f;if(k==='side'||k==='direction'){f=el('select');f.append(opt('','請選擇'),...(k==='side'?[opt('home','主隊'),opt('away','客隊')]:[opt('over','大'),opt('under','小')]))}else{f=el('input');f.type='number';f.step=k==='line'?'0.5':'1';f.inputMode='decimal'}f.dataset.rule=k;l.append(f);fields.append(l)}clearValidation()});toggleAdd();clearValidation();}
function toggleAdd(){$('add-rule').disabled=draftSport.value==='football'||ruleList.childElementCount>=5;}
function fillMatches(){const s=draftSport.value,group=groupFor(s),list=matchesReady(s,group,now()),m=$('draft-match'),old=m.value;
 const extra=s==='NBA'&&data.nba?unreviewedNbaMatches(prepFeed,data.nba.events,now()):[];
 m.replaceChildren(opt('','請選擇賽事'),...list.map(x=>opt(x.id,fmt(x.startAt)+'｜'+x.away+' vs '+x.home+(s==='football'?' · '+x.league:''))));
 if(extra.length){const g=el('optgroup');g.label='同步賽程 · 僅準備稿（待審核）';g.append(...extra.map(x=>opt(x.id,fmt(x.startAt)+'｜'+x.away+' vs '+x.home+' · 待核對')));m.append(g)}
 const requested=old||params.get('match');if([...list,...extra].some(x=>x.id===requested))m.value=requested;
 const failed=projection.errors.includes(s);$('match-status').textContent=failed?'審核資料無法驗證，暫停送審。':list.length||extra.length?'已核對 '+list.length+' 場'+(extra.length?' · 待核對準備稿 '+extra.length+' 場':''):'目前沒有已核對未開賽賽事。'+(s==='NBA'?'可讀取同步賽程準備草稿，送審前仍需核對。':'請先更新審核賽程。');$('validate').disabled=failed||!(list.length||extra.length);$('read-schedule').hidden=s!=='NBA';$('read-schedule').disabled=preparing||failed;$('feed-status').hidden=s!=='NBA';
}
$('read-schedule').addEventListener('click',async()=>{if(preparing||draftSport.value!=='NBA')return;preparing=true;$('read-schedule').disabled=true;$('feed-status').textContent='讀取既有免費同步來源…';try{prepFeed=await readPreparationFeed();$('feed-status').textContent='已讀取來源 '+fmt(prepFeed.observedAt)+'（台灣）；準備稿不代表已核准。'}catch{$('feed-status').textContent='來源暫不可用，保留已核對賽程。'}finally{preparing=false;fillMatches();clearValidation()}});
function switchDraft(){ruleList.replaceChildren();$('category-field').hidden=draftSport.value==='football';$('add-rule').hidden=draftSport.value==='football';if(draftSport.value==='football'){const l=el('label','足球勝負方向'),s=el('select');s.id='football-direction';s.append(opt('','請選擇'),opt('home','主勝'),opt('draw','和局'),opt('away','客勝'));l.append(s);ruleList.append(l);$('rule-note').textContent='僅支援既有已核對的全場勝／和／負規則。'}else $('rule-note').textContent='選填，最多五筆；只填分析師提供的內容，不自動生成。';toggleAdd();fillMatches();clearValidation();feedback('')}
function readDraft(){const common={id:$('draft-id').value.trim(),matchId:$('draft-match').value,source:'analysis-center',title:$('draft-title').value.trim(),summary:$('draft-summary').value.trim(),body:$('draft-body').value.trim()};if(draftSport.value==='football')return {...common,direction:$('football-direction').value};const directions=[...ruleList.children].map(w=>Object.fromEntries([...w.querySelectorAll('[data-rule]')].map(f=>[f.dataset.rule,f.type==='number'?(f.value===''?NaN:Number(f.value)):f.value])));return {schemaVersion:1,...common,category:$('draft-category').value,audience:'public',directions};}
function validate(){const s=draftSport.value,d=readDraft(),group=groupFor(s),prep=s==='NBA'&&!matchesReady(s,group,now()).some(m=>m.id===d.matchId);const result=prep?createPreparationDraft(d,prepFeed,group,now()):createCandidate(s,d,group,now());return {sport:s,draft:result,prep,raw:JSON.stringify(result,null,2)+'\n'}}
form.addEventListener('input',clearValidation);draftSport.addEventListener('change',switchDraft);$('add-rule').addEventListener('click',addRule);
$('validate').addEventListener('click',()=>{clearValidation();for(const f of form.querySelectorAll('input,textarea,select')){if(!f.disabled&&!f.reportValidity())return;}try{validated=validate();const {sport:s,draft:d,prep}=validated,m=(prep?unreviewedNbaMatches(prepFeed,data.nba.events,now()):groupFor(s).events).find(x=>x.id===d.matchId),rules=s==='NBA'?d.directions:[{market:'football',direction:d.direction}];const p=$('draft-preview');p.replaceChildren(el('h3',d.title),el('p',fmt(m.startAt)+'｜'+m.away+' vs '+m.home,'muted'),el('p',d.summary),el('p',d.body));for(const r of rules)p.append(el('p','• '+directionText(r,m)));$('confirm').disabled=false;feedback(prep?'來源準備稿通過格式驗證；賽程未經審核，尚不可發布。':'草稿格式通過；確認後可複製或下載。')}catch(e){report(e)}});
$('confirm').addEventListener('change',()=>{$('copy-json').disabled=$('download-json').disabled=!validated||!$('confirm').checked||inFlight});
async function exportCandidate(copy){if(!validated||!$('confirm').checked||inFlight)return;try{const v=validate();if(v.raw!==validated.raw||v.sport!==validated.sport||v.prep!==validated.prep)throw Error('DRAFT_CHANGED');if(copy){if(!navigator.clipboard?.writeText){feedback('此瀏覽器不支援剪貼簿，請改用下載 JSON。',true);return}inFlight=true;$('copy-json').disabled=$('download-json').disabled=true;await navigator.clipboard.writeText(v.raw);feedback(v.prep?'已複製準備稿；須核對賽程後才能送審。':'已複製待審核 JSON；尚未發布。')}else{const a=el('a'),url=URL.createObjectURL(new Blob([v.raw],{type:'application/json'}));a.href=url;a.download=v.draft.id+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback(v.prep?'已要求下載準備稿；須核對賽程後才能送審。':'已要求下載待審核 JSON；尚未發布。')}}catch(e){if(e?.name==='NotAllowedError'||e?.name==='SecurityError')feedback('無法使用剪貼簿，請改用下載 JSON。',true);else{clearValidation();report(e)}}finally{inFlight=false;$('copy-json').disabled=$('download-json').disabled=!validated||!$('confirm').checked;}}
$('copy-json').addEventListener('click',()=>exportCandidate(true));$('download-json').addEventListener('click',()=>exportCandidate(false));
function managedCandidate(){
 if(!validated||!$('confirm').checked)throw Error('NOT_CONFIRMED');
 const v=validate();if(v.raw!==validated.raw||v.prep!==validated.prep||v.sport!==validated.sport)throw Error('DRAFT_CHANGED');
 const event=(v.prep?unreviewedNbaMatches(prepFeed,data.nba.events,now()):groupFor(v.sport).events).find(m=>m.id===v.draft.matchId);
 if(!event||!event.startAt)throw Error('NOT_PRE_GAME');
 return {...v,startAt:event.startAt};
}
function restoreManaged(payload){
 draftSport.value=payload.sport;switchDraft();
 const d=payload.draft,m=$('draft-match');
 if(![...m.options].some(o=>o.value===d.matchId))m.append(opt(d.matchId,'原草稿賽事 · 需重新核對'));
 m.value=d.matchId;for(const k of ['id','title','summary','body'])$('draft-'+k).value=d[k];
 if(payload.sport==='NBA'){$('draft-category').value=d.category;for(const rule of d.directions){addRule();const w=ruleList.lastElementChild,market=w.querySelector('[data-rule="market"]');market.value=rule.market;market.dispatchEvent(new Event('change'));for(const k of markets[rule.market].fields)w.querySelector('[data-rule="'+k+'"]').value=String(rule[k]);}}
 else $('football-direction').value=d.direction;
 clearValidation();feedback('原草稿已載入；請重新核對賽程、內容與方向。');
}
if(workspace){if(params.get('sport')==='football')draftSport.value='football';switchDraft();renderReview();initDaily(data,projection);if(manage)initManagement(data,{getCandidate:managedCandidate,restoreCandidate:restoreManaged,initialTab:params.get('tab')??'overview'})}else{
 directory=initDirectory({...projection,directComplete:false},params,{onChange:renderPublic});if(['home','following'].includes(directory.mode)||directory.mode==='profile'&&directory.selected)renderPublic();
 // Snapshot pagination is public-only and never writes. Load in bounded batches.
 const status=$('history-status'),more=$('history-more');$('history-control').hidden=false;
 function refreshHistoryUI(){
  projection={...projectCenter(data,now()),directRows,nicknames,paidPerformanceRows,directPerformanceRows:directState==='legacy'?undefined:directPerformanceRows,directComplete:directState==='available'};
  directory.update(projection);directory.refresh();
  if(['home','following'].includes(directory.mode)||directory.mode==='profile'&&directory.selected)renderPublic();
  status.textContent=historyBusy?'正在核對歷史紀錄…':directState==='available'?((!directory.model.valid||directory.model.directComplete===false)?'歷史資料核對異常，績效暫停。':'歷史已完整載入 · '+directPerformanceRows.filter(r=>!r.performanceExcluded).length+' 篇公開發布紀錄（含已下架） · '+paidPerformanceRows.filter(r=>!r.performanceExcluded).length+' 篇付費分析紀錄 · '+[...directPerformanceRows,...paidPerformanceRows].filter(r=>!r.performanceExcluded&&r.settlement.state!=='settled').length+' 篇結果待確認（含 '+historyAwaiting+' 篇待保存）'):directState==='legacy'?'長期帳本尚不可用；僅顯示近期文章，累計績效暫停。':directState==='partial'?'已載入部分歷史，繼續載入後才顯示完整績效。':'歷史暫不可用，請重試。';
  more.hidden=historyBusy;more.disabled=historyBusy;more.textContent=historyNext?'載入更多歷史':'重新整理分析結果';
 }
 async function loadHistory(){
  if(historyBusy||directState==='available')return;historyBusy=true;
  if(!historyAsOf){directRows=[];directPerformanceRows=[];paidPerformanceRows=[];historyAwaiting=0;}
  refreshHistoryUI();
  try{
   for(let step=0;step<5;step++){
    const qs=new URLSearchParams({action:'direct-history',...(historyNext??{})});
    const response=await fetch('/api/analyst-members?'+qs,{credentials:'same-origin',cache:'no-store'}),p=await response.json();
    if(!response.ok||p.available!==true||!Array.isArray(p.rows)||!Array.isArray(p.performanceRows)||p.rows.length>100||p.performanceRows.length>100||typeof p.asOf!=='string'||!Number.isFinite(Date.parse(p.asOf))||historyAsOf&&p.asOf!==historyAsOf||!Number.isInteger(p.awaiting)||p.awaiting<0||p.awaiting>p.performanceRows.length||p.next!==null&&(!p.next||Object.keys(p.next).length!==3||p.next.asOf!==p.asOf||typeof p.next.beforeAt!=='string'||typeof p.next.beforeId!=='string'||JSON.stringify(p.next)===JSON.stringify(historyNext)))throw Error('history');
    const keys=new Set(directPerformanceRows.map(r=>r.key));for(const r of p.performanceRows){if(!r?.key||keys.has(r.key))throw Error('history');keys.add(r.key);}
    if(p.paidPerformanceRows!==undefined&&(!Array.isArray(p.paidPerformanceRows)||p.paidPerformanceRows.length>10000||historyAsOf&&p.paidPerformanceRows.length))throw Error('paid history');
    if(!historyAsOf)paidPerformanceRows=p.paidPerformanceRows??[];
    if(Array.isArray(p.nicknames))nicknames=p.nicknames;historyAsOf=p.asOf;directRows.push(...p.rows);directPerformanceRows.push(...p.performanceRows);historyAwaiting+=p.awaiting;historyNext=p.next;directState=historyNext?'partial':'available';if(!historyNext)break;
   }
  }catch{
   directState=historyAsOf?'partial':'unavailable';
   if(!historyAsOf)try{const r=await fetch('/api/analyst-members?action=direct-public-feed',{credentials:'same-origin',cache:'no-store'}),p=await r.json();if(r.ok&&p.available&&Array.isArray(p.rows)&&p.rows.length<=200){directRows=p.rows;directState='legacy';}}catch{}
  }finally{historyBusy=false;refreshHistoryUI();if(directState==='available'||directState==='legacy'){const asOf=historyAsOf;void readResultObservations(directRows).then(current=>{if(asOf===historyAsOf){observations=current;if(['home','following','profile'].includes(directory.mode))renderPublic();}});}}
 }
 more.addEventListener('click',()=>directState==='available'?pollPerformance():loadHistory());loadHistory();
 // Re-read only while an already-open public rank/profile is visible; retain
 // the normal full snapshot requirement and never invoke a settlement write.
 function pollPerformance(){
  if(document.visibilityState!=='visible'||historyBusy||!['rank','profile','home','following','directory'].includes(directory.mode)||directState==='partial')return;
  historyNext=null;historyAsOf=null;directState='checking';loadHistory();
 }
 setInterval(pollPerformance,300000);
 document.addEventListener('visibilitychange',()=>{if(historyAsOf&&Date.now()-Date.parse(historyAsOf)>=300000)pollPerformance();});
}

