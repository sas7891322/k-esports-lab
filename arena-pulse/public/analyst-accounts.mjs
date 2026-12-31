const $=id=>document.getElementById(id);
const e=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const errors={ACCOUNT_MANAGER_REQUIRED:'此帳號沒有帳號管理權限。',NOT_AUTHORIZED:'此帳號已停權或沒有會員權限。',SIGN_IN_REQUIRED:'登入已失效，請重新登入。',ACCOUNT_SERVICE_UNAVAILABLE:'帳號服務尚未啟用。',AUTH_IDENTITY_NOT_FOUND:'找不到此 Neon Auth 登入帳號，請先完成獨立登入帳號建立。',ACCOUNT_ALREADY_EXISTS:'該帳號已授權，或作者 ID 已被使用。',STALE_ACCOUNT:'資料已由其他工作階段更新，請重新整理再操作。',PROTECTED_ACCOUNT:'帳號管理員不能在本頁被修改。',ACCOUNT_HISTORY_LOCKED:'此作者已有文章紀錄，不可變更角色或作者 ID。',INVALID_ACCOUNT_INPUT:'欄位格式不正確，請核對內容。',NO_ACCOUNT_CHANGE:'沒有需要保存的變更。',SUSPEND_BEFORE_ROLE_CHANGE:'請先停權，保存後再變更角色或作者 ID；變更後須另行啟用。',ACCOUNT_LIMIT:'已達目前會員數量上限。'};
let roster=[],history=[],busy=false,ready=false;
const roleName=v=>v==='admin'?'審核員':'分析師';
const date=v=>new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'});
const msg=(t,bad=false)=>{$('account-status').textContent=t;$('account-status').classList.toggle('error',bad);};
async function api(action,body){
 const res=await fetch('/api/analyst-members?action='+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
 let data;try{data=await res.json();}catch{throw Error('SERVICE_UNAVAILABLE');}
 if(!res.ok){const err=Error(data.error??'SERVICE_UNAVAILABLE');err.status=res.status;throw err;}return data;
}
function lock(){ready=false;roster=[];history=[];$('account-work').hidden=true;$('account-blocked').hidden=false;$('accounts').replaceChildren();$('account-audit').replaceChildren();$('create-form').reset();$('operations-results').replaceChildren();$('operations-status').textContent='尚未執行檢查。';}
const isUnauthorized=err=>err.status===401||['NOT_AUTHORIZED','SIGN_IN_REQUIRED','ACCOUNT_MANAGER_REQUIRED'].includes(err.message);
async function run(fn){if(busy||!ready)return;busy=true;try{await fn();}catch(err){if(isUnauthorized(err))lock();msg(errors[err.message]??'暫時無法完成操作；未確認的變更不視為已保存。',true);}finally{busy=false;}}
function label(text,el){const l=e('label',text);l.append(el);return l;}
function field(type,value='',max=200){const f=e('input');f.type=type;f.value=value;f.maxLength=max;f.autocomplete='off';return f;}
function selectRole(value){const s=e('select');for(const [v,l] of [['analyst','分析師'],['admin','審核員']]){const o=e('option',l);o.value=v;s.append(o);}s.value=value;return s;}
function render(){
 $('count-all').textContent=roster.length;$('count-active').textContent=roster.filter(x=>x.active).length;$('count-inactive').textContent=roster.filter(x=>!x.active).length;
 const search=$('search').value.trim().toLowerCase(),filter=$('filter').value,rows=roster.filter(r=>(!search||[r.email,r.analyst_id].some(x=>x?.toLowerCase().includes(search)))&&(filter==='all'||r.active===(filter==='active')));
 const host=$('accounts');host.replaceChildren();if(!rows.length)host.append(e('p','沒有符合的會員。','empty'));
 for(const row of rows){
  const card=e('article',undefined,'member-card account-card');card.append(e('h3',row.email??'登入身份已不存在'));
  const meta=e('div',undefined,'account-meta');meta.append(e('span',row.protected?'帳號管理員':roleName(row.role),'tag'),e('span',row.active?'已啟用':'已停權','tag '+(row.active?'hit':'review')));card.append(meta);
  card.append(e('p',row.analyst_id?'公開作者 ID：'+row.analyst_id:'無公開作者 ID','muted'),e('p','權限版本 '+row.revision,'muted'));
  if(row.protected){card.append(e('p','受保護帳號 · 只能由已授權的資料庫擁有者調整。','muted'));host.append(card);continue;}
  const details=e('details'),summary=e('summary','變更權限／啟停'),form=e('form',undefined,'account-form');details.append(summary,form);
  const role=selectRole(row.role),id=field('text',row.analyst_id??'',48),active=e('select'),reason=field('text'),confirm=e('input');confirm.type='checkbox';confirm.required=true;
  id.pattern='[a-z0-9][a-z0-9-]{1,47}';reason.required=true;reason.placeholder='說明這次變更原因';
  for(const [v,t] of [['true','已啟用'],['false','已停權']]){const o=e('option',t);o.value=v;active.append(o);}active.value=String(row.active);
  if(!row.auth_exists){active.value='false';active.disabled=true;}
  const idLabel=label('公開作者 ID',id);const adjust=()=>{idLabel.hidden=role.value==='admin';id.required=role.value==='analyst';};role.addEventListener('change',adjust);adjust();
  if(row.active||row.has_requests){role.disabled=true;id.readOnly=true;}
  if(row.has_requests){role.disabled=true;id.readOnly=true;form.append(e('p','已有文章紀錄，保護作者身分與角色，只能調整啟停。','muted'));}
  form.append(label('角色',role),idLabel,label('帳號狀態',active),label('變更原因',reason));
  const check=e('label',undefined,'check');check.append(confirm,document.createTextNode('確認以上變更將影響此帳號的存取權'));form.append(check);
  const save=e('button','儲存權限變更','button primary member-wide');save.type='submit';form.append(save);
  form.addEventListener('submit',ev=>{ev.preventDefault();run(async()=>{if(!confirm.checked)return;await api('account-change',{userId:row.user_id,revision:row.revision,role:role.value,analystId:role.value==='analyst'?id.value.trim():null,active:active.value==='true',reason:reason.value.trim()});await refresh();msg('已儲存權限變更並寫入稽核紀錄。');});});
  card.append(details);host.append(card);
 }
 const audit=$('account-audit');audit.replaceChildren();const nameOf=id=>roster.find(r=>r.user_id===id)?.email??'已登記身份';
 const state=s=>s?roleName(s.role)+'／'+(s.active?'啟用':'停權'):'未授權';
 for(const a of history){const card=e('article',undefined,'member-card');card.append(e('h3',a.operation==='open'?'新增會員授權':'變更會員權限'),e('p',nameOf(a.target_id)),e('p',state(a.before_state)+' → '+state(a.after_state)),e('p',a.reason),e('p',date(a.recorded_at)+' · 操作者：'+nameOf(a.actor_id),'muted'));audit.append(card);}
 if(!history.length)audit.append(e('p','目前沒有帳號操作紀錄。','empty'));
}
async function refresh(){const [list,aud]=await Promise.all([api('account-list'),api('account-history')]);roster=list.rows;history=aud.rows;render();}
const adjustCreate=()=>{$('create-id-label').hidden=$('create-role').value==='admin';$('create-id').required=$('create-role').value==='analyst';};
$('create-role').addEventListener('change',adjustCreate);
$('create-form').addEventListener('submit',ev=>{ev.preventDefault();run(async()=>{const role=$('create-role').value;if(!$('create-confirm').checked)return;await api('account-open',{email:$('create-email').value.trim(),role,analystId:role==='analyst'?$('create-id').value.trim():null,reason:$('create-reason').value.trim()});$('create-form').reset();adjustCreate();await refresh();msg('已新增未啟用會員，請核對身份後啟用。');});});
$('account-refresh').addEventListener('click',()=>run(async()=>{await refresh();msg('已更新會員及操作紀錄。');}));
$('operations-refresh').addEventListener('click',()=>run(async()=>{
 const host=$('operations-results'),status=$('operations-status');host.replaceChildren();status.textContent='正在核對保存歷史…';
 try{
  const result=await api('operations-readiness');
  if(result.state!=='complete'){status.textContent=result.state==='partial'?'歷史超過單次檢查範圍，不顯示不完整統計。':'歷史服務暫時無法核對，不代表沒有待結算紀錄。';return;}
  for(const [sport,name] of [['NBA','NBA'],['football','五大足球']]){
   const x=result.sports[sport],card=e('article',undefined,'member-card');card.append(e('h3',name),e('p','歷史 '+x.total+' 篇（含下架 '+x.hidden+' 篇） · 已保存結算 '+x.settled+' 篇'),e('p','待保存／補正 '+x.awaitingLedger+' 篇 · 待核對 '+x.review+' 篇 · 已開賽待賽果 '+x.startedPending+' 篇 · 未開賽 '+x.upcoming+' 篇'),e('p','已排除測試 '+x.excluded+' 篇 · 最近結算保存：'+(x.lastRecordedAt?date(x.lastRecordedAt):'無紀錄'),'muted'));host.append(card);
  }
  status.textContent='歷史檢查時間：'+date(result.asOf)+'；此資料不代表 Worker 最近執行時間或即時比分來源狀態。';
 }catch(err){status.textContent='核對失敗，請稍後重試；沒有變更資料。';throw err;}
}));
$('search').addEventListener('input',render);$('filter').addEventListener('change',render);
(async()=>{try{const result=await api('account-status');if(!result.enabled)throw Error('ACCOUNT_MANAGER_REQUIRED');await refresh();ready=true;$('account-work').hidden=false;msg('已驗證帳號管理權限。');}catch(err){lock();msg(errors[err.message]??'無法驗證帳號管理服務。',true);}})();
