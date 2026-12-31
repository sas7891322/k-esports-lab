import {unifiedAccess,requireUnifiedRole,wrapUnifiedInputs,prepareUnified,confirmedUnifiedExport,publicationOverview,sportLabels,unifiedLimit,unifiedMax} from './unified-publication-core.mjs';
import {unifiedData} from './unified-publication-data.mjs';
import {scenarios} from './member-core.mjs';
import {leagueScope} from './contract.mjs';
const $=id=>document.getElementById(id),node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const now=()=>new Date().toISOString(),ctx=unifiedData();
const tabs={basketball:['/#basketball','/#analysis','/#performance','/editor.html','/handoff.html'],baseball:['/#baseball','/#baseball-analysis','/#baseball-performance','/baseball-review.html','/baseball-history.html'],football:['/#football','/#football-analysis','/#football-performance','/football-publication.html','/football-review.html'],lol:['/#lol','/#lol-analysis','/#lol-performance','/lol-review.html','/lol-history.html']};
const errorText={DENIED:'目前示範身份不能執行此操作。',INPUT_SIZE:'檔案、篇數或大小超過限制。',INVALID_BATCH:'批次格式或篇數無效。',INVALID_SPORT:'賽事分類不符合契約。',DUPLICATE_ARTICLE:'文章 ID 重複，整批停止。',DUPLICATE_BATCH:'足球稿件或賽事重複，整批停止。',DUPLICATE_ARTICLE_OR_MATCH:'文章或賽事已存在。',UNKNOWN_INPUT:'無法辨識交接檔案。',INVALID_HELD_DRAFT:'未核驗稿件欄位或聯盟無效；不得使用虛構賽事 ID。',UNVERIFIED_MATCH:'含未核驗的賽事。',NOT_PRE_GAME:'包含已開賽或未核驗賽事。',PRE_GAME_OFFICIAL_KICKOFF_REQUIRED:'足球需要已官方核對的未開賽時間。',SOURCE_HOLD:'存在未核驗真實來源；整批不匯出。',STALE_PREVIEW:'賽事或稿件已變動，請重新預覽。',CONFIRM_REQUIRED:'需逐篇確認。'};
const statusLabels={'proof-pending':'待賽前發布證明','result-pending':'待完賽核對','review-pending':'待結果核准','revision-pending':'版本變更待核對',hit:'命中',miss:'未中'};
let role='',identity=null,raw=null,preview=null,token=0;
const params=new URLSearchParams(location.search),initial=params.get('sport');
$('sport').value=Object.hasOwn(sportLabels,initial)?initial:'all';
const back=$('return-sport');back.href=(tabs[$('sport').value]??tabs.basketball)[params.get('tab')==='performance'?2:params.get('tab')==='schedule'?0:1];
function msg(s,error=false){$('feedback').textContent=s;$('feedback').classList.toggle('error',error)}
const link=(s,url)=>{const a=node('a',s,'back');a.href=url;return a};
const opt=(v,label)=>{const e=node('option',label);e.value=v;return e};
const stamp=t=>t===null?'—':/^\d{4}-\d{2}-\d{2}$/.test(t)?t+'（來源觀測日）':new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(t))+'（台灣）';
const val=v=>v===null?'—':String(v),rate=p=>p?.rate===null||!p?'—':(100*p.rate).toFixed(1)+'%';
function metric(k,v){const d=node('div',undefined,'unified-metric');d.append(node('span',k),node('strong',val(v)));return d}
function leagueOptions(){const s=$('sport').value,old=$('league').value,options=s==='all'?[]:leagueScope[s];$('league').replaceChildren(opt('all','全部聯盟／賽區'),...options.map(l=>opt(l,l)));$('league').disabled=s==='all';$('league').value=options.includes(old)?old:'all'}
function updateOverview(){
 const s=$('sport').value,l=$('league').value,overview=publicationOverview(ctx,now()).filter(r=>s==='all'||r.sport===s);
 $('overview').replaceChildren(...overview.map(r=>{
  const d=node('article',undefined,'unified-card');d.dataset.sport=r.sport;
  const selected=r.leagues.find(v=>v.league===l),p=l==='all'?r.performance:selected?.performance??null;
  d.append(node('h3',sportLabels[r.sport]),node('p',r.source),node('p','來源觀測：'+stamp(r.observedAt)+(r.revision?'｜資料版本 '+r.revision:'')));
  const metrics=node('div',undefined,'unified-metrics');metrics.append(metric('真實來源賽事',selected?selected.events:r.events),metric('已核驗完賽',selected?selected.final:r.final),metric('核准文章',selected?selected.articles:r.articles),metric('有效樣本',p?.decided??null),metric('命中率',rate(p)),metric('待核對',p?.held??null));d.append(metrics);
  if(r.state==='snapshot')d.append(node('p','全專區目前可交接 '+r.eligible+' 場；匯出再核對開賽時間。'+(r.sport==='basketball'?' 資料為既有快照，未啟動新增同步。':' 既有每日來源檢查；非即時、排程狀態見 GitHub。')));
  else d.append(node('p',r.state==='invalid'?'資料或績效驗證失敗；不以零或模擬結果替代。':'未取得核驗真實來源；不允許正式文章發布與績效結算。'));
  const links=node('div',undefined,'unified-links');for(const [i,t] of ['賽程','公開分析','歷史績效'].entries())links.append(link(t+' ›',tabs[r.sport][i]));
  if(r.sport==='football')links.append(link('每日來源檢查紀錄 ›','https://github.com/sas7891322/arena-pulse/actions/workflows/beta41-football-refresh.yml'));
  if(r.sport==='basketball')links.append(link('既有 NBA 免費同步測試紀錄 ›','https://github.com/sas7891322/arena-pulse/actions/workflows/nba-free-smoke.yml'));
  if(role==='edit'&&r.sport==='basketball')links.append(link('NBA 單篇編輯 ›',tabs.basketball[3]),link('NBA 批次交接 ›',tabs.basketball[4]));
  if(['edit','review','inspect'].includes(role)&&r.sport==='football')links.append(link('足球發布工作區 ›',tabs.football[3]));
  if(role==='review'&&['baseball','lol'].includes(r.sport))links.append(link('賽程候選審核 ›',tabs[r.sport][3]),link('版本管理 ›',tabs[r.sport][4]));
  d.append(links);const leagues=node('details');leagues.append(node('summary','聯盟／賽區績效'));
  for(const v of r.leagues.filter(v=>l==='all'||v.league===l)){const row=node('div',undefined,'unified-league');row.append(node('strong',v.league),node('p','真實賽事 '+v.events+'｜已核驗完賽 '+v.final+'｜文章 '+v.articles),node('p',v.performance?'命中 '+v.performance.hit+'｜未中 '+v.performance.miss+(v.performance.push===null?'':'｜退回 '+v.performance.push)+'｜命中率 '+rate(v.performance):'未開放正式績效'));leagues.append(row)}d.append(leagues);return d;
 }));
 $('archive').replaceChildren(...overview.map(r=>{const d=node('div',undefined,'ed-archive-row');d.append(node('h3',sportLabels[r.sport]));const rows=r.rows.filter(a=>l==='all'||a.league===l);if(!rows.length)d.append(node('p',r.state==='snapshot'?'目前尚無獨立分析中心已核准文章。':'無可核驗正式發布紀錄。','ed-help'));for(const a of rows)d.append(node('strong',a.title),node('small',a.league+'｜'+a.id+'｜'+a.matchId),node('small',(statusLabels[a.status]??a.status)+'｜已審核結算 '+a.settled+' 筆'));return d}));
}
function invalidate(){preview=null;$('confirm').checked=false;$('confirm').disabled=true;$('export-nba').disabled=true;$('export-football').disabled=true;$('preview-list').replaceChildren(node('p','尚未驗證整批。'))}
function clear(){token++;raw=null;invalidate();$('batch-files').value='';$('preview').disabled=true;msg('')}
function access(){try{return unifiedAccess(sessionStorage)}catch{return {id:'guest'}}}
function render(){
 const a=access(),next=a.edit?'edit':a.review?'review':a.inspect?'inspect':'';
 if(identity!==a.id||role!==next){clear();identity=a.id;role=next}
 $('identity').textContent=(scenarios[a.id]?.label??'訪客')+' · 示範身份';$('denied').hidden=!!role;$('workspace').hidden=!role;$('intake').hidden=!['edit','review'].includes(role);if(role){leagueOptions();updateOverview()}
}
function checkRole(){if(!['edit','review'].includes(role))throw Error('DENIED');requireUnifiedRole(sessionStorage,role)}
$('sport').addEventListener('change',()=>{leagueOptions();updateOverview()});$('league').addEventListener('change',updateOverview);
$('clear').addEventListener('click',clear);
$('batch-files').addEventListener('change',async()=>{const t=++token,oldRole=role;raw=null;invalidate();$('preview').disabled=true;try{checkRole();const files=[...$('batch-files').files];if(!files.length)return;if(files.length>unifiedMax||files.reduce((n,f)=>n+f.size,0)>unifiedLimit)throw Error('INPUT_SIZE');const texts=await Promise.all(files.map(f=>f.text()));if(t!==token||role!==oldRole)return;checkRole();raw=wrapUnifiedInputs(texts);$('preview').disabled=false;msg('已載入檔案，請核對整批。')}catch(e){if(t===token)msg(errorText[e.message]??'無法讀取檔案。',true)}});
$('preview').addEventListener('click',()=>{invalidate();try{checkRole();preview=prepareUnified(raw,ctx,now());$('preview-list').replaceChildren(...preview.rows.map(r=>{const d=node('details',undefined,'ed-archive-row');d.open=true;d.append(node('summary',sportLabels[r.sport]+'｜'+r.league+'｜'+r.draft.title),node('small',r.held?'未核驗賽事 ID：'+r.draft.matchId+' · 禁止正式發布':r.match.home+'（主） vs '+r.match.away+'（客）｜'+stamp(new Date(r.match.startAt).toISOString())),node('p',r.draft.summary),node('p',r.draft.body,'ed-body'));if(r.draft.direction)d.append(node('small','賽果方向：'+r.draft.direction));for(const v of r.draft.directions??[])d.append(node('small',JSON.stringify(v)));return d}));$('confirm').disabled=!preview.exportable;msg(preview.exportable?'整批 '+preview.rows.length+' 篇通過；尚未核准或發布。':'整批 '+preview.rows.length+' 篇中有 '+preview.held+' 篇未核驗來源，禁止匯出。',!preview.exportable)}catch(e){invalidate();msg(errorText[e.message]??'整批驗證失敗，請核對欄位及賽事。',true)}});
$('confirm').addEventListener('change',()=>{for(const [id,s] of [['export-nba','basketball'],['export-football','football']])$(id).disabled=!(preview?.exportable&&Object.hasOwn(preview.formats,s)&&$('confirm').checked)});
function download(raw,name){const u=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=node('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000)}
for(const [id,s,name] of [['export-nba','basketball','arena-pulse-nba-handoff.json'],['export-football','football','arena-pulse-football-batch.json']])$(id).addEventListener('click',()=>{try{checkRole();const data=confirmedUnifiedExport(sessionStorage,role,raw,preview?.previewKey,$('confirm').checked,ctx,now(),s);download(data,name);msg('已要求下載 '+name+'；尚未核准或發布。')}catch(e){invalidate();msg(errorText[e.message]??'候選已失效；請重新核對。',true)}});
render();window.addEventListener('pageshow',render);
