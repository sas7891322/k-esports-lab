import {analystDirectory} from './analyst-directory-data.mjs';
import {leagues,projectCenter,directionText} from './analyst-center-core.mjs';
import {editorialId,projectDirectory,periodLabels,marketLabels} from './analyst-directory-core.mjs';
import {makeRequest,validateRequest,inspectRequest,requestKey,queueKey,queueFrom,addToQueue,removeFromQueue,markHandoff,managementStats} from './analyst-management-core.mjs';
const $=id=>document.getElementById(id),now=()=>new Date().toISOString();
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const opt=(v,t)=>{const o=el('option',t);o.value=v;return o;};
const button=(t,fn,cls='button secondary')=>{const b=el('button',t,cls);b.type='button';b.addEventListener('click',fn);return b;};
const sportName=s=>s==='all'?'全部運動':leagues[s]??s;
const labels={register:'新增分析師',update:'編輯個人資料',assign:'作者歸屬',article:'分析文章'};
const states={ready:'可交接審核',preparation:'賽程待核對',approved:'已核准／待發布',published:'賽前已發布',verified:'已核對完成',expired:'已開賽／失效',conflict:'資料衝突',blocked:'資料不可用',invalid:'格式不符'};
const errors={REQUEST_EXISTS:'已有相同對象的本機請求，請先編輯或移除舊請求。',QUEUE_LIMIT:'本機清單已達上限，請先下載或移除已處理項目。',PRIVATE_CONTENT:'偵測到可能含私人資料，只能使用準備公開的內容。',INVALID_PERSON:'請核對公開名稱、ID、縮寫、簡介及專長。',NOT_CONFIRMED:'請先完成文章驗證並勾選公開內容確認。',AUTHOR_NAME_LOCKED:'已署名的分析師不可更改公開名稱。',STALE_PROFILE:'名冊已變更，請重新選擇分析師。'};
const matchTime=t=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t));
export function initManagement(data,{getCandidate,restoreCandidate,initialTab='overview'}){
 const section=$('manager-view');section.hidden=false;$('profile-header').hidden=true;$('sport-tabs').hidden=true;$('page-title').textContent='分析師管理後台';document.title='分析師管理後台｜ARENA PULSE 競技脈動';
 const workspace=$('workspace-view');$('manager-article').append(workspace);workspace.hidden=false;
 $('manager-author-wrap').hidden=false;$('manager-save-wrap').hidden=false;
 let queue=[],storage=true,tab='overview',editKey=null,profileOp='register',editingProfile=null;
 try{queue=queueFrom(localStorage.getItem(queueKey)??'[]',now());}catch{storage=false;}
 let cached=null,cacheTime=0;const current=()=>{const t=Date.now();if(cached&&t-cacheTime<1000)return cached;const projection=projectCenter(data,now());cacheTime=t;return cached={registry:analystDirectory,data,projection,model:projectDirectory(analystDirectory,projection,now())};};
 function message(t,bad=false){$('manager-message').textContent=t;$('manager-message').classList.toggle('error',bad);}
 function persist(){try{localStorage.setItem(queueKey,JSON.stringify(queue));storage=true;}catch{storage=false;}$('manager-storage').textContent=storage?'公開草稿僅存在目前瀏覽器。':'本機儲存不可用，資料只保留於本次頁面。';}
 function show(name){tab=['overview','people','article','review','performance'].includes(name)?name:'overview';for(const p of section.querySelectorAll('[data-manager-panel]'))p.hidden=p.dataset.managerPanel!==tab;for(const b of $('manager-tabs').querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.managerTab===tab));message('');render();}
 for(const b of $('manager-tabs').querySelectorAll('button'))b.addEventListener('click',()=>show(b.dataset.managerTab));
 function entryStatus(e){return inspectRequest(e.request,current(),now());}
 const title=r=>r.operation==='article'?r.payload.draft.title:r.operation==='assign'?r.payload.articleId:r.payload.name;
 function store(r){const result=inspectRequest(r,current(),now());if(!['ready','preparation'].includes(result.state))throw Error(result.reason||result.state);queue=addToQueue(queue,r,{replace:editKey===requestKey(r),now:now()});editKey=null;persist();show('review');message(result.state==='preparation'?'已存為待核對準備稿，尚不可發布。':'已加入本機待審核清單，尚未送出或核准。');}
 function fail(e){message(errors[e.message]??'未通過審核檢查：'+e.message,true);}
 function personOptions(select,{editorial=false,all=false,sport=null}={}){
  const old=select.value,{model}=current(),list=model.people.filter(p=>(editorial||p.kind==='person')&&(!sport||p.sports.includes(sport)));
  select.replaceChildren(...(all?[opt('','全部作者')]:editorial?[]:[opt('','選擇已核准分析師')]),...list.map(p=>opt(p.id,p.name)));
  if([...select.options].some(o=>o.value===old))select.value=old;
 }
 function fillAuthor(){personOptions($('manager-author'),{editorial:true,sport:$('draft-sport').value});if(!$('manager-author').value)$('manager-author').value=editorialId;}
 $('draft-sport').addEventListener('change',fillAuthor);
 $('manager-save').addEventListener('click',()=>{try{const c=getCandidate(),r=makeRequest('article',{sport:c.sport,analystId:$('manager-author').value,matchStartAt:c.startAt,preparationOnly:c.prep,draft:c.draft},now());store(r);}catch(e){fail(e);}});
 function setProfile(id){
  const p=current().model.people.find(x=>x.kind==='person'&&x.id===id);
  profileOp=p?'update':'register';editingProfile=p??null;$('manager-profile-id').disabled=!!p;
  $('manager-profile-id').value=p?.id??'';$('manager-profile-name').value=p?.name??'';$('manager-profile-initials').value=p?.initials??'';$('manager-profile-bio').value=p?.bio??'';
  for(const c of $('manager-profile-sports').querySelectorAll('input'))c.checked=p?.sports?.includes(c.value)??false;
  $('manager-profile-confirm').checked=false;$('manager-profile-confirm').disabled=true;$('manager-profile-title').textContent=p?'編輯 '+p.name:'建立分析師';$('manager-profile-preview').textContent='';$('manager-profile-add').disabled=true;
 }
 function profileRequest(){
  const p={id:$('manager-profile-id').value.trim(),name:$('manager-profile-name').value.trim(),initials:$('manager-profile-initials').value.trim(),bio:$('manager-profile-bio').value.trim(),sports:[...$('manager-profile-sports').querySelectorAll('input:checked')].map(c=>c.value)};
  if(editingProfile)p.expected=Object.fromEntries(['id','name','initials','bio','sports','registeredAt'].map(k=>[k,editingProfile[k]]));
  return makeRequest(profileOp,p,now());
 }
 $('manager-profile-select').addEventListener('change',()=>{editKey=null;setProfile($('manager-profile-select').value);});
 const profileFields=$('manager-profile-fields');
 profileFields.addEventListener('input',()=>{$('manager-profile-confirm').checked=false;$('manager-profile-confirm').disabled=true;$('manager-profile-add').disabled=true;$('manager-profile-preview').textContent='';});
 $('manager-profile-validate').addEventListener('click',()=>{try{const r=profileRequest(),v=inspectRequest(r,current(),now());if(v.state!=='ready')throw Error(v.reason||v.state);$('manager-profile-preview').textContent=r.payload.name+'｜'+r.payload.sports.map(sportName).join('、')+'\n'+r.payload.bio;$('manager-profile-confirm').disabled=false;message('公開名冊請求已驗證。');}catch(e){fail(e);}});
 $('manager-profile-confirm').addEventListener('change',()=>{$('manager-profile-add').disabled=!$('manager-profile-confirm').checked;});
 $('manager-profile-add').addEventListener('click',()=>{if(!$('manager-profile-confirm').checked)return;try{store(profileRequest());$('manager-profile-select').value='';setProfile('');}catch(e){fail(e);}});
 function renderPeople(){
  const {model}=current(),s=$('manager-profile-select'),old=s.value;s.replaceChildren(opt('','＋ 建立新分析師'),...model.people.filter(p=>p.kind==='person').map(p=>opt(p.id,p.name)));if([...s.options].some(x=>x.value===old))s.value=old;
  const host=$('manager-people-list');host.replaceChildren();
  if(!model.valid){host.append(el('p','名冊驗證失敗，暫停送審。','notice'));return;}
  for(const p of model.people){const d=el('div',undefined,'manager-row'),desc=el('div');desc.append(el('strong',p.name),el('p',p.kind==='editorial'?'編輯室（系統歸屬）':p.sports.map(sportName).join(' · '),'muted'));d.append(desc);if(p.kind==='person')d.append(button('編輯',()=>{editKey=null;s.value=p.id;setProfile(p.id)}));host.append(d);}
 }
 function renderAssignments(){
  const {model,projection}=current(),select=$('manager-assign-article'),old=select.value;
  const existing=new Set(analystDirectory.assignments.map(a=>a.sport+':'+a.articleId));
  const rows=projection.rows.filter(r=>!r.publishedAt&&!r.visible&&r.match.status==='scheduled'&&r.match.startAt>now()&&!existing.has(r.key));
  select.replaceChildren(opt('','選擇待署名文章'),...rows.map(r=>opt(r.key,r.title+'｜'+sportName(r.sport))));if(rows.some(r=>r.key===old))select.value=old;
  const row=rows.find(r=>r.key===select.value);
  if(row)personOptions($('manager-assign-author'),{sport:row.sport});else $('manager-assign-author').replaceChildren(opt('','先選擇文章'));
  $('manager-assign-add').disabled=!model.valid||!row||!$('manager-assign-author').value;
 }
 $('manager-assign-article').addEventListener('change',renderAssignments);$('manager-assign-author').addEventListener('change',()=>{$('manager-assign-add').disabled=!$('manager-assign-author').value;});
 $('manager-assign-add').addEventListener('click',()=>{try{const r=current().projection.rows.find(x=>x.key===$('manager-assign-article').value);if(!r)throw Error('NO_ARTICLE');store(makeRequest('assign',{sport:r.sport,articleId:r.id,analystId:$('manager-assign-author').value},now()));}catch(e){fail(e);}});
 function editEntry(e){
  const r=e.request;editKey=requestKey(r);
  if(['register','update'].includes(r.operation)){show('people');setProfile(r.operation==='update'?r.payload.id:'');const p=r.payload;$('manager-profile-select').value=r.operation==='update'?p.id:'';for(const k of ['id','name','initials','bio'])$('manager-profile-'+k).value=p[k];for(const c of $('manager-profile-sports').querySelectorAll('input'))c.checked=p.sports.includes(c.value);message('編輯本機請求，重新驗證後保存即更新原項目。');}
  else if(r.operation==='article'){show('article');restoreCandidate(r.payload);fillAuthor();$('manager-author').value=r.payload.analystId;message('已載入草稿。請重新核對賽程及作者，再驗證保存。');}
 }
 async function exportEntry(e,copy){
  const v=entryStatus(e);if(!['ready','preparation','approved'].includes(v.state)){message('目前狀態不能送審，請重新核對。',true);renderQueue();return;}
  const raw=JSON.stringify(v.request,null,2)+'\n';
  try{if(copy){if(!navigator.clipboard?.writeText)throw Error('CLIPBOARD');await navigator.clipboard.writeText(raw);message('已複製交接請求，貼回授權開發對話進行審核。尚未送出。');}
  else{const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=el('a');a.href=url;a.download='arena-pulse-'+e.request.operation+'-'+requestKey(e.request).replaceAll(':','-')+'.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);message('已要求下載交接檔；尚未送出。');}}catch{message('瀏覽器無法複製，請使用下載 JSON。',true);}
 }
 function renderQueue(){
  const host=$('manager-queue');host.replaceChildren();const filter=$('manager-queue-filter').value;
  for(const e of queue){
   const r=e.request,v=entryStatus(e);if(filter!=='all'&&filter!==r.operation)continue;
   const card=el('article',undefined,'manager-queue-card'),h=el('div',undefined,'manager-row'),left=el('div');left.append(el('strong',title(r)),el('p',labels[r.operation]+' · '+matchTime(e.savedAt)+' 台灣','muted'));h.append(left,el('span',states[v.state]??v.state,'tag '+(v.state==='published'||v.state==='verified'?'hit':v.state==='ready'?'pending':'review')));card.append(h,el('p',v.reason||'等待授權編輯者核對。','muted'));if(e.handedOff)card.append(el('p','本機標記：已交接（非正式審核狀態）','muted'));
   const detail=el('details');detail.append(el('summary','檢視交接內容'),el('pre',JSON.stringify(r,null,2),'manager-json'));card.append(detail);
   const actions=el('div',undefined,'actions'),exportable=['ready','preparation','approved'].includes(v.state);
   if(exportable){actions.append(button('複製交接包',()=>exportEntry(e,true),'button primary'),button('下載 JSON',()=>exportEntry(e,false)));if(!e.handedOff)actions.append(button('標記已交接',()=>{queue=markHandoff(queue,requestKey(r));persist();render();}));}
   if(r.operation!=='assign'&&['ready','preparation','conflict','expired'].includes(v.state))actions.append(button('編輯請求',()=>editEntry(e)));
   const remove=button('移除本機項目',()=>{remove.disabled=true;const confirm=el('div',undefined,'actions');confirm.append(button('確認移除',()=>{queue=removeFromQueue(queue,requestKey(r));persist();render();}),button('取消',()=>{confirm.remove();remove.disabled=false;}));card.append(confirm);});actions.append(remove);card.append(actions);host.append(card);
  }
  if(!host.childElementCount)host.append(el('p','暫無符合條件的本機待審核項目。','empty'));
 }
 $('manager-queue-filter').addEventListener('change',renderQueue);
 $('manager-import-add').addEventListener('click',()=>{try{
  const text=$('manager-import-json').value;if(new TextEncoder().encode(text).length>65536)throw Error('REQUEST_TOO_LARGE');
  const r=validateRequest(JSON.parse(text),now());editKey=null;store(r);$('manager-import-json').value='';
 }catch(e){fail(e);}});
 function renderPublished(){
  const {model,projection}=current(),host=$('manager-reviewed');host.replaceChildren();if(!model.valid||projection.errors.length)host.append(el('p','部分資料待核對，暫不顯示推測績效。','notice'));
  const selected=$('manager-review-author').value;
  const rows=model.rows.filter(r=>!selected||r.analystId===selected);
  for(const r of rows.slice(0,30)){const d=el('div',undefined,'manager-row'),l=el('div');l.append(el('strong',r.title),el('p',r.match.date+' · '+sportName(r.sport)+' · '+(model.people.find(p=>p.id===r.analystId)?.name??'待核對'),'muted'));d.append(l,el('span',r.publishedAt?'已發布':'待發布證明','tag '+(r.publishedAt?'hit':'review')));host.append(d);}
  if(!rows.length)host.append(el('p','尚無已核准文章。','empty'));
 }
 $('manager-review-author').addEventListener('change',renderPublished);
 function renderStats(){
  const c=current(),scope={analystId:$('manager-perf-author').value||null,sport:$('manager-perf-sport').value,period:$('manager-perf-period').value,market:$('manager-perf-market').value},m=managementStats(c.registry,c.projection,scope,now()),s=m.stats;
  const host=$('manager-perf-metrics');host.replaceChildren(...[['公開文章',s.articles],['命中',s.hit],['未中',s.miss],['走盤',s.push],['待結算',s.pending],['命中率',s.rate===null?'—':(s.rate*100).toFixed(1)+'%']].map(([name,value])=>{const d=el('div',undefined,'metric');d.append(el('h3',name),el('strong',m.available?String(value):'—'));return d;}));$('manager-perf-note').textContent=m.available?'有效 '+s.decided+' 個方向 · '+s.decidedMatches+' 場不同賽事（依台灣賽事日）':'此範圍尚無可靠正式結算資料，或審核資料待核對。';
 }
 for(const k of ['manager-perf-author','manager-perf-sport','manager-perf-period','manager-perf-market'])$(k).addEventListener('change',renderStats);
 function renderOverview(){const c=current(),m=managementStats(c.registry,c.projection,{},now()),host=$('manager-overview-metrics'),pending=queue.filter(e=>['ready','preparation','approved'].includes(entryStatus(e).state)).length;host.replaceChildren(...[['已審核個人作者',m.model.valid?m.authors:'—'],['本機待處理',pending],['已核准文章',m.available?m.approved:'—'],['已證明發布',m.available?m.published:'—']].map(([label,val])=>{const d=el('div',undefined,'metric');d.append(el('h3',label),el('strong',String(val)));return d;}));}
 function render(){renderOverview();renderPeople();fillAuthor();renderAssignments();personOptions($('manager-review-author'),{editorial:true,all:true});personOptions($('manager-perf-author'),{editorial:true,all:true});renderQueue();renderPublished();renderStats();$('manager-storage').textContent=storage?'公開草稿僅存在目前瀏覽器。':'本機儲存不可用，資料只保留於本次頁面。';}
 $('manager-perf-period').replaceChildren(...['7','30','all'].map(k=>opt(k,periodLabels[k])));$('manager-perf-period').value='all';
 $('manager-perf-sport').replaceChildren(...['all',...Object.keys(leagues)].map(k=>opt(k,sportName(k))));
 $('manager-perf-market').replaceChildren(...Object.entries(marketLabels).map(([k,v])=>opt(k,v)));
 for(const k of Object.keys(leagues)){const label=el('label',undefined,'check'),c=el('input');c.type='checkbox';c.value=k;label.append(c,el('span',sportName(k)));$('manager-profile-sports').append(label);}
 setProfile('');show(initialTab);
}
