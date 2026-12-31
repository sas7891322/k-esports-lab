import {nbaHistory} from './nba-archive-data.mjs';
import {publishedArticles} from './article-data.mjs';
import {validateHistory} from './nba-archive.mjs';
import {markets,availableMatches,localCandidate,parseCandidate,serializeCandidate,archiveRows} from './editor-core.mjs';
const $=id=>document.getElementById(id);
const now=()=>new Date().toISOString();
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const option=(value,label)=>{const o=node('option',label);o.value=value;return o};
const fields=['match','article-id','category','title','summary','body'];
let events=[],verified=null,revision=0,ready=false;
const message=(s,error=false)=>{$('feedback').textContent=s;$('feedback').classList.toggle('error',error)};
const errors={UNVERIFIED_MATCH:'賽事未經驗證。',NOT_PRE_GAME:'僅可交付未開賽的已驗證賽事，請更新賽程或重新選擇。',DUPLICATE_ARTICLE:'文章 ID 已存在，不能覆寫。',INVALID_ARTICLE_TEXT:'請核對標題、摘要、正文及字數。',INVALID_ARTICLE:'請核對文章 ID、分類、賽事及格式。',INVALID_ANALYSIS_RULE:'請完成方向欄位並核對數值。',INVALID_DIRECTION:'分析方向格式不符。',DUPLICATE_DIRECTION:'分析方向不可重複。',DRAFT_TOO_LARGE:'JSON 檔案不得超過 64 KB。'};
function report(e){message(errors[e?.message]||'無法驗證資料；請檢查 JSON 格式或欄位內容。',true)}
function invalidate(){revision++;verified=null;$('review').checked=false;$('review').disabled=true;$('export').disabled=true;$('preview-status').textContent='尚未驗證';$('preview-content').replaceChildren(node('p','請驗證目前草稿以更新預覽。'))}
const matchLabel=m=>m.date+' '+m.time+'｜'+m.away+'（客） vs '+m.home+'（主）';
function populateMatches(){
 const previous=$('match').value;
 const list=availableMatches(events,now());
 $('match').replaceChildren(option('','請選擇已驗證未開賽賽事'),...list.map(m=>option(m.id,matchLabel(m))));
 if(list.some(m=>m.id===previous))$('match').value=previous;
 $('match-info').textContent=list.length?'可選 '+list.length+' 場；非即時快照，送審前須再次核對。':'目前無可選未開賽賽事，請等待經核對的賽程同步。';
}
const labels={side:'球隊',direction:'方向',line:'分數線',min:'最小淨勝分',max:'最大淨勝分'};
function addDirection(rule=null){
 const wrap=node('div',undefined,'ed-direction'),top=node('div',undefined,'ed-subhead');
 const title=node('strong','分析方向'),remove=node('button','移除','ed-secondary');remove.type='button';
 top.append(title,remove);wrap.append(top);
 const market=node('select');market.dataset.key='market';market.setAttribute('aria-label','方向類型');
 market.append(option('','請選擇類型'),...Object.entries(markets).map(([key,m])=>option(key,m.label)));
 const area=node('div',undefined,'ed-fields');
 function render(rule){
  area.replaceChildren();
  for(const key of markets[market.value]?.fields||[]){
   const group=node('div'),label=node('label',labels[key]);let input;
   if(key==='side'||key==='direction'){
    input=node('select');input.append(option('','請選擇'),...(key==='side'?[option('home','主隊'),option('away','客隊')]:[option('over','大'),option('under','小')]));
   }else{input=node('input');input.type='number';input.step=key==='line'?'0.5':'1';input.inputMode='decimal';}
   input.dataset.key=key;input.setAttribute('aria-label',labels[key]);if(rule&&Object.hasOwn(rule,key))input.value=String(rule[key]);label.append(input);group.append(label);area.append(group);
  }
 }
 market.addEventListener('change',()=>{render();invalidate()});
 remove.addEventListener('click',()=>{wrap.remove();invalidate();updateDirections()});
 const label=node('label','方向類型');label.append(market);wrap.append(label,area);$('directions').append(wrap);
 if(rule)market.value=rule.market;render(rule);updateDirections();
}
function updateDirections(){$('add-direction').disabled=$('directions').children.length>=5}
function readDraft(){
 const directions=Array.from($('directions').children,wrap=>{
  const r={};for(const el of wrap.querySelectorAll('[data-key]')){const k=el.dataset.key;r[k]=el.type==='number'?(el.value.trim()===''?NaN:Number(el.value)):el.value}return r;
 });
 return {schemaVersion:1,id:$('article-id').value,matchId:$('match').value,source:'analysis-center',category:$('category').value,audience:'public',title:$('title').value,summary:$('summary').value,body:$('body').value,directions};
}
function showDraft(d){
 $('match').value=d.matchId;$('article-id').value=d.id;$('category').value=d.category;$('title').value=d.title;$('summary').value=d.summary;$('body').value=d.body;$('directions').replaceChildren();d.directions.forEach(addDirection);updateDirections();invalidate();
}
function renderPreview(d){
 const m=events.find(e=>e.id===d.matchId);
 const p=$('preview-content');p.replaceChildren(node('small',(d.category==='featured'?'焦點賽事':'一般賽事')+' · '+matchLabel(m)),node('h3',d.title),node('p',d.summary),node('p',d.body,'ed-body'));
 if(d.directions.length){p.append(node('strong','分析方向'));const ul=node('ul');for(const r of d.directions){
  const values=markets[r.market].fields.map(k=>labels[k]+'：'+({home:'主隊',away:'客隊',over:'大',under:'小'}[r[k]]??r[k]));
  ul.append(node('li',markets[r.market].label+'｜'+values.join('、')));
 }p.append(ul)}
}
try{
 events=validateHistory(nbaHistory).flatMap(s=>s.events);const rows=archiveRows(publishedArticles,events,now());
 populateMatches();
 if(!rows.length)$('archive').append(node('p','目前沒有已公開文章。','ed-help'));
 for(const r of rows){const m=events.find(e=>e.id===r.matchId);const row=node('div',undefined,'ed-archive-row');row.append(node('strong',r.title),node('small',matchLabel(m)),node('small',r.status+'｜可結算方向 '+r.eligible+' 筆'));$('archive').append(row)}
 ready=true;
}catch{$('archive').textContent='資料驗證失敗；編輯功能已停用。';$('preview').disabled=true;$('import-file').disabled=true}
for(const id of fields)$(id).addEventListener('input',invalidate);
$('directions').addEventListener('input',invalidate);
$('add-direction').addEventListener('click',()=>{if($('directions').children.length<5){addDirection();invalidate()}});
$('clear').addEventListener('click',()=>{if(!window.confirm('清空此分頁的未匯出草稿？'))return;for(const id of fields)$(id).value=id==='category'?'general':'';$('directions').replaceChildren();$('import-file').value='';populateMatches();updateDirections();invalidate();message('草稿已清空。')});
$('import-file').addEventListener('change',async()=>{
 const f=$('import-file').files[0];if(!f||!ready)return;const version=revision;try{if(f.size>64000)throw Error('DRAFT_TOO_LARGE');const raw=await f.text();if(version!==revision){message('草稿已變更，取消匯入。',true);return}const d=parseCandidate(raw,events,publishedArticles,now());populateMatches();showDraft(d);message('已匯入本機草稿，請驗證並預覽。')}catch(e){report(e)}finally{$('import-file').value=''}
});
$('preview').addEventListener('click',()=>{
 if(!ready)return;invalidate();try{const d=localCandidate(readDraft(),events,publishedArticles,now());verified=serializeCandidate(d,events,publishedArticles,now());renderPreview(d);$('preview-status').textContent='格式驗證通過・尚未核准';$('review').disabled=false;message('預覽已更新；確認內容後可匯出待審核檔。')}catch(e){report(e)}
});
$('review').addEventListener('change',()=>{$('export').disabled=!verified||!$('review').checked});
$('export').addEventListener('click',()=>{
 if(!ready||!verified||!$('review').checked)return;
 try{const raw=serializeCandidate(readDraft(),events,publishedArticles,now());if(raw!==verified){invalidate();message('草稿已變更，請重新驗證。',true);return}const a=node('a');const url=URL.createObjectURL(new Blob([raw],{type:'application/json'}));a.href=url;a.download=JSON.parse(raw).id+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('已要求瀏覽器下載待審核 JSON；未核准、未發布。')}catch(e){invalidate();report(e)}
});
