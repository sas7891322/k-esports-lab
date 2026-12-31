import {previewMeta,previewEvents,reviewedPreviewEvents,officialReviewSummary,activeReview,selectPreview,shiftPreviewDate,previewVisual} from './openfootball-preview-core.mjs';
const $=id=>document.getElementById(id),el=(tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=String(text);return x};
const failed=new Set();
const fields=['start-date','days','league','status','view-mode'];
function mark(team){
 const v=previewVisual(team.teamId),m=el('span','team-mark direct'+(Number.isInteger(v.spriteCell)?' football-sprite sprite-'+v.spriteCell:''));m.setAttribute('aria-hidden','true');m.title='官方網站來源圖像（授權未確認）';m.append(el('span','',v.text));
 if(v.src&&!failed.has(v.src)){
  const img=el('img');img.alt='';img.width=36;img.height=36;img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('load',()=>img.classList.add('logo-ready'));img.addEventListener('error',()=>{failed.add(v.src);for(const old of document.querySelectorAll('.of-grid img'))if(old.src===v.src){old.hidden=true;old.classList.remove('logo-ready')}m.title='隊徽無法載入，使用縮寫'});img.src=v.src;
  if(Number.isInteger(v.spriteCell)){const w=el('span','sprite-window');w.append(img);m.append(w)}else m.append(img);
 }
 return m;
}
function card(r){
 const a=el('article','match'),meta=el('div','match-meta');
 const label=r.review?.scoreChecked?'官方抽查比分':r.review?.kickoffChecked?'官方抽查開球時間':r.status==='source-result'?'來源已附比分':r.status==='result-missing'?'過往賽果缺漏':'來源排程待核對';
 meta.append(el('span','status pending',label),el('span','',r.time?r.time+(r.review?.kickoffChecked?'（台灣時間／官方時程換算）':'（台灣推算）'):'時間未提供 · 當地日期'));a.append(meta);
 for(const [i,team] of [r.home,r.away].entries()){
  const line=el('div','match-row'),t=el('span','team');t.append(mark(team),el('span','team-name',team.zhTW),el('small','side',i===0?'主':'客'));line.append(t,el('strong','match-score',r.ft?.[i]??'—'));a.append(line);
 }
 a.append(el('div','match-footer','第 '+r.round+' 輪 · 半場 '+(r.ht?r.ht.join(' : '):'—')+' · OpenFootball'),el('p','of-source-label','來源日期 '+r.sourceDate+(r.sourceTime?' '+r.sourceTime+'（當地時間假設）':'（無開球時間）')));
 if(r.review){
 const box=el('p','of-source-label','官方抽查 '+r.review.checked+' · '+r.review.localDate+(r.review.kickoffChecked?' '+r.review.localTime+'（當地時間）':'（時間未獨立核對）')+' · '+(r.review.changes.length?'已校正':'已核對部分欄位')+' · ');
 const ref=el('a','back','官方依據');ref.href=r.review.refs[0];box.append(ref);a.append(box);
 }
 return a;
}
function render(){
 let from=$('start-date').value||previewMeta.observedDate;const days=Number($('days').value),league=$('league').value,status=$('status').value,mode=$('view-mode').value,reviewed=mode!=='raw';let list;
 try{list=selectPreview({from,days,league,status,reviewed,revision:mode==='beta38'?'beta38':mode==='beta40'?'beta40':'active'})}catch{$('range').textContent='日期或篩選無效';$('results').replaceChildren();return}
 $('range').textContent=from+' 至 '+shiftPreviewDate(from,days-1)+' · '+list.length+' 場來源記錄（'+(mode==='beta38'?'Beta 38 前版校正':mode==='beta40'?'Beta 40 前版校正':reviewed?'Beta 42 官方抽查校正版':'原始快照')+'；非即時；缺時間以當地日期篩選）';$('results').replaceChildren();
 if(!list.length){$('results').append(el('section','empty','這段期間沒有符合條件的來源記錄；不代表正式沒有賽事。'));return}
 const groups=new Map();for(const r of list){const key=r.displayDate;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)}
 for(const [date,rows] of groups){const sec=el('section','of-day');sec.append(el('h2','',date));for(const s of previewMeta.summaries){const matches=rows.filter(x=>x.league===s.league);if(!matches.length)continue;sec.append(el('h3','of-league',s.league+' · '+matches.length+' 場'));const grid=el('div','of-grid');for(const m of matches)grid.append(card(m));sec.append(grid)}$('results').append(sec)}
}
for(const s of previewMeta.summaries){const a=el('div','of-summary'),b=el('button');b.type='button';b.append(el('strong','',s.league),el('span','',s.total+' 場'),el('small','',s.teams+' 隊 · '+s.scoreKnown+' 場有比分'),el('small','',s.dateOnly+' 場未定時間'),el('small','',s.overdueNoScore+' 場過往缺賽果'));b.addEventListener('click',()=>{$('league').value=s.league;render()});a.append(b);$('coverage').append(a)}
const rep=officialReviewSummary;
$('revision-summary').textContent='目前版本 '+activeReview.version+' · 新核對 '+activeReview.changes.length+' 場 · 新增比分 '+activeReview.changes.filter(x=>x.scoreAdded).length+' 場 · 補缺少時間 '+activeReview.changes.filter(x=>x.kickoffAdded).length+' 場。前版可切換比對；不自動發布或結算。';
$('review-summary').textContent=rep.checks+' 場抽查 · '+rep.changed+' 場校正 · '+rep.confirmed+' 場核對欄位一致；日期修正 '+rep.dateChanged+'、補時間 '+rep.timeFilled+'、時間變更 '+rep.timeChanged+'、補比分 '+rep.scoreFilled+'（可重疊）。';
for(const r of reviewedPreviewEvents.filter(x=>x.review)){
 const orig=previewEvents.find(x=>x.id===r.id),line=el('p');line.append(el('strong','',r.league+' · '+r.home.zhTW+' vs '+r.away.zhTW));
 const desc=el('span','','原始 '+orig.sourceDate+' '+(orig.sourceTime??'時間缺漏')+' · '+(orig.ft?.join(':')??'比分缺漏')+'；官方 '+r.review.localDate+' '+(r.review.localTime??'時間未核對')+' · '+(r.review.ft?.join(':')??'比分未核對')+' · '+(r.review.changes.length?'校正':'核對欄位一致')+' ');
 for(const [i,url] of r.review.refs.entries()){const a=el('a','back','依據 '+(i+1)+' ');a.href=url;desc.append(a)}line.append(desc);$('audit-list').append(line)
}
for(const f of fields)$(f).addEventListener('change',render);
for(const [id,n] of [['prev',-1],['next',1]])$(id).addEventListener('click',()=>{const d=shiftPreviewDate($('start-date').value||previewMeta.observedDate,n*Number($('days').value));if(d>='2026-08-01'&&d<='2027-06-30'){$('start-date').value=d;render()}});
$('snapshot').addEventListener('click',()=>{$('start-date').value=previewMeta.observedDate;render()});
render();
