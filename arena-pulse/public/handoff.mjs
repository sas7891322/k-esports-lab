import {nbaHistory} from './nba-archive-data.mjs';
import {publishedArticles,settlementAudit,settlementReviewLog} from './analysis-data.mjs';
import {validateHistory} from './nba-archive.mjs';
import {combineDrafts,parseHandoff,serializeHandoff,publicationReport,MAX_BATCH_BYTES} from './handoff-core.mjs';
import {markets} from './editor-core.mjs';
const $=id=>document.getElementById(id),now=()=>new Date().toISOString();
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const label=a=>a.category==='featured'?'焦點賽事':'一般賽事';
let events=[],verified=null,revision=0,ready=false;
const status=(s,error=false)=>{$('handoff-status').textContent=s;$('handoff-status').classList.toggle('error',error)};
const reset=()=>{verified=null;$('handoff-review').checked=false;$('handoff-review').disabled=true;$('handoff-export').disabled=true;$('handoff-preview').replaceChildren(node('p','尚無通過驗證的交接內容。'))};
const matchLabel=id=>{const m=events.find(m=>m.id===id);return m.date+' '+m.time+'｜'+m.away+'（客） vs '+m.home+'（主）'};
const stamp=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(t));
try{
 events=validateHistory(nbaHistory).flatMap(s=>s.events);
 const report=publicationReport(publishedArticles,events,settlementAudit,now(),settlementReviewLog),rows=report.rows.filter(r=>r.visible);
 $('handoff-report').append(node('p','公開文章 '+rows.length+' 篇 · 可結算方向 '+report.eligible+' 筆 · 已結算 '+report.settled+' 筆'));
 if(!rows.length)$('handoff-report').append(node('p','目前尚無已核准公開文章；無真實績效紀錄。','ed-help'));
 for(const r of rows){const card=node('div',undefined,'ed-archive-row');const a=node('a',r.title);a.href='/#article/'+encodeURIComponent(r.id);card.append(a,node('small',label(r)+'｜'+matchLabel(r.matchId)),node('small',r.publishedAt?'已核對賽前發布 '+stamp(r.publishedAt):'核准 '+stamp(r.approvedAt)+' · 發布證明待核對'),node('small',r.finalScore?'完賽比分（主：客）'+r.finalScore.home+' : '+r.finalScore.away:'尚無核對完賽比分'),node('small','已結算 '+r.settled+'／'+r.directions.length+' 筆；命中率 '+(r.summary.winRate===null?'—':(r.summary.winRate*100).toFixed(1)+'%')));$('handoff-report').append(card)}
 ready=true;
}catch{$('handoff-report').textContent='公開資料待核對；交接功能已停用。';$('handoff-files').disabled=true}
$('handoff-files').addEventListener('change',async()=>{
 if(!ready)return;const version=++revision;reset();const files=[...$('handoff-files').files];if(!files.length){status('尚未選取檔案');return}
 try{
  if(files.length>20||files.reduce((sum,f)=>sum+f.size,0)>MAX_BATCH_BYTES)throw Error('HANDOFF_TOO_LARGE');
  const texts=await Promise.all(files.map(f=>f.text()));if(version!==revision)return;
  const data=texts.map(t=>JSON.parse(t)),time=now();
  const batch=data.length===1&&data[0]?.kind==='arena-pulse-analysis-handoff'?parseHandoff(texts[0],events,publishedArticles,time):combineDrafts(data,events,publishedArticles,time);
  verified=serializeHandoff(batch,events,publishedArticles,time);$('handoff-preview').replaceChildren();
  for(const a of batch.articles){
   const d=node('details',undefined,'ed-archive-row');d.append(node('summary',label(a)+'｜'+a.title),node('small',a.id+' · '+matchLabel(a.matchId)),node('p',a.summary),node('p',a.body,'ed-body'));
   for(const r of a.directions)d.append(node('small',markets[r.market].label+'｜'+Object.entries(r).filter(([k])=>k!=='market').map(([k,v])=>k+'：'+v).join('、')));
   $('handoff-preview').append(d);
  }
  $('handoff-review').disabled=false;status('整批驗證通過：'+batch.articles.length+' 篇，尚未核准。');
 }catch(e){if(version===revision){reset();status(({DUPLICATE_ARTICLE:'文章 ID 重複；整批停止。',NOT_PRE_GAME:'包含已開賽或非未開賽賽事；整批停止。',HANDOFF_TOO_LARGE:'檔案數或大小超出限制；整批停止。'})[e?.message]||'交接格式或賽事核對失敗；整批停止。',true)}}
});
$('handoff-review').addEventListener('change',()=>{$('handoff-export').disabled=!verified||!$('handoff-review').checked});
$('handoff-export').addEventListener('click',()=>{
 if(!ready||!verified||!$('handoff-review').checked)return;
 try{
  const raw=serializeHandoff(parseHandoff(verified,events,publishedArticles,now()),events,publishedArticles,now());if(raw!==verified)throw Error('CHANGED');
  const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=node('a');a.href=url;a.download='arena-pulse-handoff.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);status('已要求下載整批待審核檔；未核准、未發布。');
 }catch{reset();status('資料已失效，請重新核對交接檔。',true)}
});
