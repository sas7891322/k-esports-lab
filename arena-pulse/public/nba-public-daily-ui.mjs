import {parseDaily,prepareDaily,dailyPerformance,taipeiToday} from './nba-public-daily-core.mjs';
import {directionText} from './analyst-center-core.mjs';
import {readPreparationFeed} from './analyst-center-data.mjs';
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const statusNames={ready:'可送既有發布審核',review:'賽程待核對',conflict:'來源賽程衝突',closed:'已開賽／鎖定時間不符',missing:'無完全相符的賽程',duplicate:'已有文章，不可覆寫'};
const errors={DAILY_SCHEMA:'請確認日期、公開批次格式與真實分析鎖定時間。',DAILY_ENTRY:'請核對時間、主客隊代碼及主要／次要方向。',PRIVATE_CONTENT:'偵測到可能含私人資料，請僅保留公開分析。',DAILY_DUPLICATE:'批次包含重複賽事。',DAILY_FEED_STALE:'同步來源過期，請重新讀取。',DAILY_SIZE:'批次檔案過大。',DAILY_ARCHIVE:'審核資料不可用。',INVALID_DIRECTION:'方向欄位不正確。',INVALID_ARTICLE_TEXT:'標題、摘要、正文不得留空或超長。',DUPLICATE_DIRECTION:'同一場的兩個方向重複。'};
const clock=()=>new Date().toISOString();
export function initDaily(data,projection){
 let feed=null,last=null,busy=false;
 const input=$('daily-input'),confirm=$('daily-confirm'),preview=$('daily-preview'),copy=$('daily-copy'),download=$('daily-download'),message=$('daily-message');
 const write=(s,bad=false)=>{message.textContent=s;message.classList.toggle('error',bad)};
 function buttons(){copy.disabled=download.disabled=busy||!last?.canStage||!confirm.checked;}
 function clear(){last=null;confirm.checked=false;confirm.disabled=true;preview.replaceChildren(el('p','尚未驗證每日批次。','muted'));buttons();}
 function run(){
  if(!data.nba||projection.errors.includes('NBA'))throw Error('DAILY_ARCHIVE');
  return prepareDaily(parseDaily(input.value,clock()),{events:data.nba.events,articles:data.nba.articles,feed,now:clock()});
 }
 function show(result){
  preview.replaceChildren(el('h3',result.date+'｜'+result.rows.length+' 場交接'));
  const list=el('div',undefined,'daily-rows');
  for(const r of result.rows){
   const d=el('div',undefined,'daily-row'),title=r.entry.time+'　'+(r.match?r.match.away+' vs '+r.match.home:r.entry.away+' vs '+r.entry.home);
   d.append(el('strong',title),el('span',statusNames[r.state],r.state==='ready'?'tag hit':'tag review'),el('p',r.entry.title));
   if(r.match){for(const [i,rule] of [r.entry.primary,r.entry.secondary].entries())if(rule)d.append(el('p',(i?'次要：':'主要：')+directionText(rule,r.match),'muted'));}
   const details=el('details');details.append(el('summary','檢視公開原文'),el('p',r.entry.summary,'muted'),el('p',r.entry.body,'daily-body'));d.append(details);list.append(d);
  }
  preview.append(list);if(result.omitted.length)preview.append(el('p','另有 '+result.omitted.length+' 場已知未開賽賽事未在批次中：'+result.omitted.map(m=>m.time+' '+m.away+' vs '+m.home).join('；'),'notice'));confirm.disabled=!result.canStage;
  write(result.canStage?'全部已核對，可匯出既有批次送審 JSON。':'暫不開放送審：'+(result.preparationOnly?'同步賽程仍需編輯核對。':'請修正標示問題；不會自動省略賽事。'),!result.canStage);
 }
 input.addEventListener('input',()=>{clear();write('')});
 $('daily-source').addEventListener('click',async()=>{
  if(busy)return;busy=true;clear();$('daily-source').disabled=$('daily-validate').disabled=true;write('讀取免費 NBA 同步來源…');
  try{feed=await readPreparationFeed();write('來源已讀取；請驗證原始公開批次。')}catch{feed=null;write('同步來源暫不可用；未經核對的賽事不會送審。',true)}
  finally{busy=false;$('daily-source').disabled=$('daily-validate').disabled=false;buttons();}
 });
 $('daily-validate').addEventListener('click',()=>{clear();try{last=run();show(last);buttons()}catch(e){write(errors[e?.message]??'批次未通過驗證，請確認 JSON 及公開內容。',true)}});
 confirm.addEventListener('change',buttons);
 async function deliver(toClipboard){
  if(!last?.canStage||!confirm.checked||busy)return;
  try{const checked=run();if(!checked.canStage||checked.exportText!==last.exportText)throw Error('CHANGED');
   busy=true;buttons();
   if(toClipboard){await navigator.clipboard.writeText(checked.exportText);}
   else{const a=el('a'),url=URL.createObjectURL(new Blob([checked.exportText],{type:'application/json'}));a.href=url;a.download='NBA-public-handoff-'+checked.date+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
   write('已匯出待審核批次；沒有發布或寫入正式資料。');
  }catch(e){if(e.name==='NotAllowedError'||e.name==='SecurityError'||!navigator.clipboard)write('複製可能被瀏覽器阻擋，請改用下載。',true);else{clear();write('批次狀態已改變，請重新驗證。',true);}}
  finally{busy=false;buttons();}
 }
 copy.addEventListener('click',()=>deliver(true));download.addEventListener('click',()=>deliver(false));
 const date=$('daily-report-date'),report=$('daily-report');date.value=taipeiToday();
 function render(){
  report.replaceChildren();
  if(projection.errors.includes('NBA')){report.append(el('p','NBA 審核紀錄暫不可驗證。','muted'));return;}
  let r;try{r=dailyPerformance(projection.rows,date.value)}catch{report.append(el('p','請選擇日期。','muted'));return;}
  report.append(el('p','已核准 '+r.approved+' 篇 · 有賽前發布證明 '+r.published+' 篇 · 待證明 '+r.unverified+' 篇','muted'));
  const cards=el('div',undefined,'daily-metrics');
  for(const [name,c] of [['主要方向',r.primary],['次要方向',r.secondary]]){
   const card=el('div',undefined,'metric');card.append(el('h3',name),el('strong',c.rate===null?'—':(c.rate*100).toFixed(1)+'%'),el('p','命中 '+c.hit+' · 未中 '+c.miss+' · 走盤 '+c.push+' · 待結算 '+c.pending,'muted'));cards.append(card);
  }
  report.append(cards);
  if(!r.approved)report.append(el('p','此日期尚無每日批次的已核准文章。','muted'));
 }
 date.addEventListener('change',render);render();clear();
}
