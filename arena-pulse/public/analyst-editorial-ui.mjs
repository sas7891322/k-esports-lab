const $=id=>document.getElementById(id);
const el=(tag,content,cls)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=content;if(cls)n.className=cls;return n;};
const button=(label,fn,primary=false)=>{const b=el('button',label,'button '+(primary?'primary':'secondary'));b.type='button';b.addEventListener('click',fn);return b;};
export const stageLabels={'direct-published':'已自主發布',withdrawn:'已下架',draft:'草稿',preparation:'待核對賽程',submitted:'等待審核',returned:'已退回',accepted:'已覆核', 'git-pending':'已覆核／待 Git 審核','proof-pending':'待發布證明',published:'已證實發布','settlement-review':'賽後待覆核',settled:'已正式結算',blocked:'待處理／不可發布'};
const outcome={hit:'命中',miss:'未中',push:'走盤',pending:'待結算',review:'待覆核',unverified:'待證明'};
const time=v=>v?new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false}):'未提供';
const scope=(r,k)=>{
 const s=r.editorial?.stage;
 switch(k){case'review':return r.state==='submitted';case'drafts':return r.owned&&['draft','returned'].includes(r.state);case'publish':return r.state==='accepted'&&['git-pending','proof-pending','accepted'].includes(s);case'published':return ['published','direct-published','settlement-review','settled'].includes(s);case'blocked':return ['blocked','preparation','returned','settlement-review','withdrawn'].includes(s);default:return true;}
};
export function filterEditorial(rows,{stage='all',sport='all',query=''}={}){
 const q=query.trim().toLocaleLowerCase('zh-TW');
 return rows.filter(r=>scope(r,stage)&&(sport==='all'||r.editorial?.sport===sport)&&(!q||[r.request?.payload?.draft?.title,r.request?.payload?.name,r.editorial?.authorName,r.editorial?.match?.home,r.editorial?.match?.away,r.request?.payload?.draft?.matchId].some(v=>typeof v==='string'&&v.toLocaleLowerCase('zh-TW').includes(q))));
}
export function editorialUI({api,guard,msg,refresh,edit}){
 let rows=[],identity=null,direct={available:false,publications:[]},legacy=true,releases={available:false,manager:false,receipts:[]};
 const host=$('member-rows');
 function reset(){rows=[];identity=null;direct={available:false,publications:[]};releases={available:false,manager:false,receipts:[]};host.replaceChildren();$('editorial-metrics').replaceChildren();$('editorial-notice').textContent='';$('editorial-filter').value='all';$('editorial-sport').value='all';$('editorial-search').value='';}
 function releaseCard(row,info){
  const receipt=releases.receipts.find(x=>x.requestId===row.id&&x.version===row.version);
  if(receipt){
   const area=el('div',undefined,'release-confirm-card');area.append(el('h4','已保存發布確認單'),el('p','確認時間：'+time(receipt.confirmedAt)+'（台灣）','muted'),el('p',info.evidence?'此稿件已有公開發布證明。':info.canHandoff?'待授權 Git 操作者核對及發布。尚未公開。':'已保存歷史確認；目前不可再次交接或補發。','note'));
   const label=el('label','確認編號'),code=el('input');code.readOnly=true;code.value=receipt.id;code.setAttribute('aria-label','發布確認編號');label.append(code);area.append(label);
   area.append(button('複製確認編號',()=>{const value=code.value;if(navigator.clipboard?.writeText)navigator.clipboard.writeText(value).then(()=>msg('已複製確認編號。'),()=>msg('請長按上方欄位手動複製。'));else msg('請長按上方欄位手動複製。');}));
   return area;
  }
  if(!releases.available||!releases.manager||!info.canHandoff||info.profile)return null;
  const area=el('div',undefined,'release-confirm-card');area.append(el('h4','發布確認'),el('p','只建立獨立測試站的確認單；真正發布仍須授權 Git 審核與實際賽前公開證明。','muted note'));
  const preview=el('div',undefined,'release-preview');preview.hidden=true;
  const start=button('預覽發布確認單',()=>guard(async()=>{
   const data=await api('release-preview',{id:row.id,version:row.version});
   preview.replaceChildren(el('p',data.title,'editorial-summary'),el('p',data.sport+' · '+data.matchId+' · 開賽 '+time(data.startAt)+'（台灣）','muted'),el('p','版本 '+data.version+'｜'+(stageLabels[data.stage]??data.stage)+'｜核對時間 '+time(data.checkedAt),'muted'));
   const label=el('label',undefined,'check'),confirm=el('input');confirm.type='checkbox';label.append(confirm,el('span','確認此已獨立覆核的版本，送交測試站發布執行；此操作不是實際發文。'));preview.append(label);
   const save=button('確認送出發布請求',()=>guard(async()=>{
    if(!confirm.checked)return;
    const result=await api('release-confirm',{id:row.id,version:row.version,token:data.token});
    msg('已保存雲端發布確認單 '+result.receipt.id+'；尚未發布。');await refresh();
   }),true);save.disabled=true;confirm.addEventListener('change',()=>{save.disabled=!confirm.checked;});preview.append(save);preview.hidden=false;
  }),true);area.append(start,preview);return area;
 }
 function makeCard(row){
  const info=row.editorial??{},p=row.request?.payload,d=p?.draft,card=el('article',undefined,'member-card editorial-card');
  const head=el('div',undefined,'editorial-card-head'),stage=info.stage;
  head.append(el('span',stageLabels[stage]??'待核對','tag '+(['published','direct-published','settled'].includes(stage)?'hit':'review')),el('span',row.owned?'本人稿件':'其他作者','muted note'));
  if(info.canHandoff&&releases.receipts.some(x=>x.requestId===row.id&&x.version===row.version))head.append(el('span','已確認／待執行','tag review'));
  card.append(head,el('h3',d?.title??p?.name??'公開交接包'),el('p',(info.authorName??p?.analystId??'')+(info.sport?' · '+(info.sport==='football'?'五大足球':info.sport):'')+' · 版本 '+row.version,'muted'));
  if(info.match)card.append(el('p',(info.sport==='LoL'?info.match.home+' vs '+info.match.away:info.match.away+' @ '+info.match.home)+' · '+(info.matchStartAt?time(info.matchStartAt):info.matchDate?info.matchDate+'（時間未公布）':'未提供')+'（台灣）','editorial-match'));
  else if(info.matchStartAt)card.append(el('p','開賽：'+time(info.matchStartAt)+'（台灣） · '+(d?.matchId??'待核對'),'muted'));
  if(row.planned_publish_at)card.append(el('p','預定發稿：'+time(row.planned_publish_at)+(info.planValid===false?'（計畫已失效）':'（非自動發布）'),'muted'));
  if(info.reason)card.append(el('p',info.reason,'note'));
  if(row.review_note)card.append(el('p','審核意見：'+row.review_note,'editorial-review-note'));
  if(d){
   const details=el('details'),sum=el('summary','閱讀完整文章及分析方向');details.append(sum,el('p',d.summary,'editorial-summary'),el('p',d.body,'publication-body-preview'));
   if(info.directions?.length){const ul=el('ul');for(const dir of info.directions)ul.append(el('li',dir));details.append(ul);}
   if(row.state==='submitted'&&!row.owned)details.open=true;
   card.append(details);
  }
  if(info.evidence){
   const evidence=el('details',undefined,'editorial-evidence');evidence.append(el('summary','發布及結算證明'),el('p','核准：'+time(info.evidence.approvedAt)),el('p','實際發布：'+time(info.evidence.publishedAt)),el('p','部署紀錄：'+(info.evidence.deploymentRef??'待核對')));
   if(info.evidence.finalScore)evidence.append(el('p','最終比分（主／客）：'+info.evidence.finalScore.join(' : ')));
   for(const dir of info.evidence.directions)evidence.append(el('p',dir.label+'｜'+(outcome[dir.state]??'待核對')));
   if(!info.evidence.directions.length)evidence.append(el('p','純文字文章，沒有計入方向績效。','muted'));
   card.append(evidence);
  }else if(info.directPublication)card.append(el('p',info.directPublication.hiddenAt?'此文章已下架；原始紀錄保留。':'自主發布：'+time(info.directPublication.publishedAt)+'（台灣），原始版本已鎖定。','muted note'));else if(d)card.append(el('p','尚無本稿件可採認的發布證明；不計入網站績效。','muted note'));
  if(row.request){const details=el('details');details.append(el('summary','檢視交接包 JSON'),el('pre',JSON.stringify(row.request,null,2)));card.append(details);}
  if(d&&!info.directPublication&&legacy&&row.state==='accepted'){const release=releaseCard(row,info);if(release)card.append(release);}
  const actions=el('div',undefined,'actions');
  if(row.owned&&row.request&&!info.directPublication&&['draft','returned'].includes(row.state))actions.append(button('編輯稿件',()=>edit(row)));
  if(row.owned&&info.canSubmit&&(info.profile||legacy))actions.append(button('送交審核',()=>guard(async()=>{await api('submit',{id:row.id,version:row.version});await refresh();msg('已送交審核，尚未發布。');}),true));
  if(identity?.role==='admin'&&!row.owned&&row.state==='submitted'&&row.request&&(info.profile||legacy)){
   const area=el('div',undefined,'editorial-review-form'),label=el('label','審核意見'),note=el('textarea');note.rows=3;note.maxLength=300;note.placeholder='具體寫下覆核或退回原因（不要填私人資訊）';label.append(note);area.append(label);
   const confirm=el('label',undefined,'check'),box=el('input');box.type='checkbox';confirm.append(box,el('span','已閱讀全文、核對賽程及公開方向，確認本次決定。'));area.append(confirm);
   const reviewActions=el('div',undefined,'actions'),buttons=[];
   for(const [decision,label] of [['accepted','通過覆核'],['returned','退回修訂']]){
    const allowed=decision==='accepted'?info.canAccept:info.canReturn||info.profile;
    const b=button(label,()=>guard(async()=>{if(!allowed||!box.checked||!note.value.trim())return;await api('review',{id:row.id,version:row.version,decision,note:note.value});await refresh();msg(decision==='accepted'?'已通過線上覆核，仍須 Git 審核。':'已退回給原作者修訂。');}),decision==='accepted');
    b.disabled=true;buttons.push({b,allowed});reviewActions.append(b);
   }
   const sync=()=>buttons.forEach(({b,allowed})=>b.disabled=!allowed||!box.checked||!note.value.trim());note.addEventListener('input',sync);box.addEventListener('change',sync);
   area.append(reviewActions);card.append(area);
  }
  if(info.canHandoff&&(info.profile||legacy))actions.append(button('重新核對並複製發布交接包',()=>guard(async()=>{const result=await api('editorial-handoff',{id:row.id,version:row.version});await navigator.clipboard.writeText(JSON.stringify(result.request,null,2));msg('已複製經重新核對的交接包，仍須 Git 授權審核及賽前發布證明。');}),true));
  if(info.canDirectPublish&&!info.directPublication){
   const label=el('label',undefined,'check'),box=el('input');box.type='checkbox';label.append(box,el('span','確認立即公開，發布後不可修改原始預測。'));card.append(label);
   const publish=button('立即發布這篇分析',()=>guard(async()=>{if(!box.checked)return;const result=await api('direct-publish',{id:row.id,version:row.version});if(!result.published||result.hidden)throw Error('DIRECT_UNCONFIRMED');await refresh();msg('已公開發布，原文、方向與時間已鎖定。');}),true);
   publish.disabled=true;box.addEventListener('change',()=>{publish.disabled=!box.checked;});actions.append(publish);
  }
  if(actions.childElementCount)card.append(actions);
  return card;
 }
 function render(){
  host.replaceChildren();const selected=filterEditorial(rows,{stage:$('editorial-filter').value,sport:$('editorial-sport').value,query:$('editorial-search').value});
  $('editorial-result-count').textContent=selected.length+' 筆符合篩選';
  if(!selected.length)host.append(el('p','目前沒有符合條件的紀錄。','empty'));
  // Keep actual waiting reviews at the top, then imminent kickoff. Preserve API order otherwise.
  const sorted=[...selected].sort((a,b)=>Number(b.state==='submitted')-Number(a.state==='submitted')||(a.state==='submitted'&&b.state==='submitted'?(a.editorial?.matchStartAt??'9999').localeCompare(b.editorial?.matchStartAt??'9999'):0));
  for(const row of sorted)host.append(makeCard(row));
 }
 function show(result,who){
  identity=who;rows=result.rows??[];legacy=!result.direct;direct=result.direct??{available:false,publications:[]};releases=result.releases??{available:false,manager:false,receipts:[]};$('editorial-metrics').replaceChildren();
  for(const [k,label] of [['review','歷史待審'],['publish','歷史交接'],['published','已公開'],['blocked','待處理']]){
   const n=el('button',undefined,'editorial-metric');n.type='button';n.setAttribute('aria-label',label+'，篩選紀錄');n.append(el('strong',String(rows.filter(r=>scope(r,k)).length)),el('span',label));n.addEventListener('click',()=>{$('editorial-filter').value=k;render();});$('editorial-metrics').append(n);
  }
  $('editorial-notice').textContent='資料核對時間：'+time(result.checkedAt)+(result.limited?'｜目前最多列出最近 100 筆可見紀錄，數字僅反映本頁範圍。':'｜只顯示此帳號有權查看的紀錄。')+(who.role==='admin'&&!releases.available?'｜發布確認單暫時不可用，原審核交接仍可使用。':'');
  render();
 }
 $('editorial-filter').addEventListener('change',render);$('editorial-sport').addEventListener('change',render);$('editorial-search').addEventListener('input',render);
 return {show,reset};
}
