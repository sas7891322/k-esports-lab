const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const time=t=>new Date(t).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
export function directUI({api,guard,msg,refresh}){
 function clear(){$('direct-publications').hidden=true;$('direct-rows').replaceChildren();$('direct-notice').textContent='';}
 function show(direct){
  if(!direct?.available){clear();return;}
  $('direct-publications').hidden=false;$('direct-title').textContent=direct.manager?'公開文章管理／事後下架':'我的自主發布紀錄';
  $('direct-notice').textContent='發布時間由資料庫保存，原始文章不可修改。'+(direct.manager?'下架不刪除原始紀錄或發文時間。':'')+(direct.limited?'目前最多列出最近 200 篇。':'');
  const host=$('direct-rows');host.replaceChildren();
  for(const r of direct.publications){
   const c=el('article',undefined,'member-card');c.append(el('span',r.hiddenAt?'已下架':'已公開','tag '+(r.hiddenAt?'review':'hit')),el('h3',r.title),el('p',r.analystId+' · '+r.sport+' · '+time(r.publishedAt)+'（台灣）','muted'));
   if(r.hiddenAt)c.append(el('p','下架時間：'+time(r.hiddenAt),'muted'));
   else if(direct.manager){
    const field=el('label','下架原因'),reason=el('textarea');reason.maxLength=300;reason.rows=2;field.append(reason);
    const confirm=el('label',undefined,'check'),box=el('input');box.type='checkbox';confirm.append(box,el('span','確認從公開主頁下架；保留發文紀錄。'));
    const b=el('button','確認下架','button secondary');b.type='button';b.disabled=true;const sync=()=>b.disabled=!box.checked||!reason.value.trim();box.addEventListener('change',sync);reason.addEventListener('input',sync);
    b.addEventListener('click',()=>guard(async()=>{if(!box.checked||!reason.value.trim())return;await api('direct-hide',{id:r.id,reason:reason.value.trim()});await refresh();msg('文章已下架；原始發布紀錄仍保留。');}));c.append(field,confirm,b);
   }
   host.append(c);
  }
  if(!direct.publications.length)host.append(el('p','目前尚無自主發布紀錄。','empty'));
 }
 return {clear,show};
}
