import {directUI} from './analyst-direct-ui.mjs';
import {editorialUI} from './analyst-editorial-ui.mjs';
import {dailyInboxUI} from './analyst-daily-inbox-ui.mjs';
import {publicationUI} from './analyst-publication-ui.mjs';
const $=id=>document.getElementById(id);
const errors={NICKNAME_INVALID:'請輸入 1 至 24 個中英文、數字或空格、底線、連字號、點號組成的暱稱。',NICKNAME_TAKEN:'此暱稱已被使用，請改用其他名稱。',NICKNAME_FORBIDDEN:'目前帳號沒有可設定暱稱的公開作者身分。',NICKNAME_UNAVAILABLE:'暱稱服務尚未啟用或暫時無法連線。',DIRECT_HISTORY_SCHEMA_PENDING:'長期帳本尚未啟用。',DIRECT_HISTORY_INVALID:'歷史紀錄未通過核對，暫停保存。',DIRECT_SETTLEMENT_STALE:'結算已有新版本，請重新核對。',DIRECT_SETTLEMENT_INVALID:'結算資料未通過核對。',DIRECT_UNAVAILABLE:'自主發布服務尚未啟用或暫不可用，草稿保留。',DIRECT_FORBIDDEN:'無權發布這篇文章或執行下架。',DIRECT_NOT_READY:'賽程未核對、已開賽或稿件已變更；不可發布。',DIRECT_STALE:'稿件已更新，請重新核對。',DIRECT_DUPLICATE:'此文章或同一作者的該賽事已發布。',DIRECT_UNCONFIRMED:'未能確認發布結果，請更新紀錄；不要重複建立文章。',RELEASE_MANAGER_ONLY:'只有站長帳號管理員可確認發布。',RELEASE_SERVICE_UNAVAILABLE:'發布確認服務尚未完成連線。',RELEASE_NOT_READY:'稿件未具備發布條件，請重新核對。',RELEASE_STALE:'稿件版本或核對結果已變更，請重新預覽。',RELEASE_UNCONFIRMED:'未能確認雲端保存，請更新紀錄後再試。',HANDOFF_FORBIDDEN:'無權取用此稿件。',HANDOFF_NOT_READY:'稿件未通過獨立覆核、時間已過或發布狀態已變更，無法交接。',DAILY_MANAGER_ONLY:'每日交接只限站長操作。',DAILY_INBOX_CHANGED:'交接資料已更新，請重新核對後再匯入。',DAILY_INBOX_BLOCKED:'本批尚不可匯入，請先核對賽程與既有稿件。',DAILY_INBOX_UNCONFIRMED:'寫入回應未確認，請更新清單後再試。',DAILY_INBOX_INVALID:'每日交接資料格式未通過驗證。',INVALID_PUBLICATION_PLAN:'預定發稿時間必須在現在之後、開賽之前；請重新設定。',ANALYST_ONLY:'目前無文章撰寫權限。',NOT_CONFIGURED:'會員服務尚未啟用。',SIGN_IN_FAILED:'登入失敗，請確認帳號或聯繫管理員。',NOT_AUTHORIZED:'此帳號尚未獲得本中心授權。',SIGN_IN_REQUIRED:'登入已失效，請重新登入。',STALE_VERSION:'另一裝置的資料可能已更新。請保留你的內容，更新清單後再核對。',AUTHOR_MISMATCH:'只能保存本人公開 ID 的交接包。',INVALID_PUBLIC_REQUEST:'交接包格式不符或可能包含非公開內容。',NEEDS_VERIFIED_SCHEDULE:'賽程仍待核對，暫不可送審。',REQUEST_NOT_ELIGIBLE:'賽事或資料版本已變更，請重新核對。',REVIEW_FORBIDDEN:'目前沒有此審核權限。',DRAFT_LOCKED:'草稿已送審或已鎖定。',TRY_LATER:'操作過於頻繁，請稍後再試。',RECOVERY_UNAVAILABLE:'驗證服務暫時無法使用，請稍候。',RECOVERY_CODE_INVALID:'驗證碼無效或已過期，請確認驗證碼或重新寄送。',INVALID_RECOVERY_INPUT:'請確認信箱、驗證碼與新密碼格式。'};
let identity=null,editing=null,busy=false,generation=0,settlementCursor=null;
function msg(text,bad=false){$('member-message').textContent=text;$('member-message').classList.toggle('error',bad);}
function view(name){for(const k of ['disabled','login','work','recovery'])$('member-'+k).hidden=k!==name;}
function clearSession(){clearNickname();generation++;settlementCursor=null;$('settlement-panel').hidden=true;$('settlement-status').textContent='';$('settlement-sync').textContent='核對並保存結算';daily.clear();publication.clear();direct.clear();editorial.reset();$('jump-compose').hidden=true;$('manage-accounts').hidden=true;identity=null;editing=null;$('request-json').value='';$('password').value='';$('email').value='';$('public-confirm').checked=false;$('member-rows').replaceChildren();$('cancel-edit').hidden=true;}
async function api(action,body){
 const response=await fetch('/api/analyst-members?action='+action,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{headers:{'content-type':'application/json'},body:JSON.stringify(body)})});
 let data;try{data=await response.json();}catch{throw Error('SERVICE_UNAVAILABLE');}
 if(!response.ok){const err=Error(data.error??'SERVICE_UNAVAILABLE');err.status=response.status;throw err;}return data;
}
function resetEdit(){editing=null;$('request-json').value='';$('public-confirm').checked=false;$('cancel-edit').hidden=true;$('compose-title').textContent='我的雲端草稿';$('save-draft').disabled=true;}
function edit(row){if(publication.edit(row))return;editing={id:row.id,version:row.version};$('request-json').value=JSON.stringify(row.request,null,2);$('public-confirm').checked=false;$('save-draft').disabled=true;$('cancel-edit').hidden=false;$('compose-title').textContent='編輯雲端草稿';$('member-compose').scrollIntoView({block:'start'});}
function failed(error){if(error.status===401||error.message==='NOT_AUTHORIZED'){clearSession();view('login');}msg(errors[error.message]??'暫時無法連線或完成操作；沒有確認的變更不視為已保存。',true);}
async function guard(fn){if(busy)return;busy=true;try{await fn();}catch(err){failed(err);}finally{busy=false;}}
function renderIdentity(data){
 clearNickname();identity=data;view('work');$('settlement-panel').hidden=true;$('manage-accounts').hidden=true;$('member-role').textContent=data.role==='admin'?'管理員／審核員':'分析師';
 $('member-identity').textContent=data.analystId?'公開作者 ID：'+data.analystId:'僅審核已送出的公開交接包';
 $('member-compose').hidden=data.role!=='analyst';$('list-title').textContent='稿件與發布紀錄';$('jump-compose').hidden=data.role!=='analyst';
 $('list-note').textContent=data.role==='admin'?'已開通作者可直接發布，站長保留事後下架權。':'已核對賽程的本人稿件可立即發布，發布後即鎖定。';
}
async function refresh(){const token=generation;const result=await api('editorial-queue');if(token!==generation||!identity)return;editorial.show(result,identity);direct.show(result.direct);publication.setDirectEnabled(result.direct?.available);let author=identity.role==='analyst';if(identity.role==='admin'){try{const cap=await api('account-status');if(token!==generation)return;$('manage-accounts').hidden=!cap.enabled;$('settlement-panel').hidden=!cap.enabled;if(cap.enabled){author=true;daily.show();$('member-role').textContent='站長／帳號管理員';$('member-identity').textContent='編輯室撰文、管理會員及公開文章。';$('jump-compose').hidden=false;$('list-note').textContent=result.direct?.available?'站長與分析師都可使用上方表單直接發布；站長另有下架權限。':'自主發布服務暫不可用，草稿仍可正常保存。';}else{daily.clear();$('jump-compose').hidden=true;}}catch{$('settlement-panel').hidden=true;$('manage-accounts').hidden=true;daily.clear();$('jump-compose').hidden=true;}}if(token===generation){if(author){if(!nicknameLoaded)await loadNickname();if(!publication.shown){try{await publication.load();updateNicknameByline();}catch(error){if(error.status===401||error.message==='NOT_AUTHORIZED')throw error;msg('會員已登入，但發布中心賽程暫時無法載入。請更新清單重試。',true);}}}else{publication.clear();clearNickname();}}}
let nicknameLoaded=false,nicknameRecord=null;
function clearNickname(){nicknameLoaded=false;nicknameRecord=null;$('nickname-panel').hidden=true;$('nickname-panel').open=false;$('nickname-input').value='';$('nickname-current').textContent='';$('nickname-save').disabled=true;$('nickname-reset').disabled=true;}
function showNickname(record){nicknameRecord=record;nicknameLoaded=true;$('nickname-panel').hidden=false;$('nickname-input').value=record.nickname??'';$('nickname-current').textContent='目前公開名稱：'+(record.nickname??record.defaultName);$('nickname-save').disabled=false;$('nickname-reset').disabled=record.nickname===null;updateNicknameByline();}
function updateNicknameByline(){if(nicknameRecord&&publication.shown)$('publication-author').textContent='公開署名：'+(nicknameRecord.nickname??nicknameRecord.defaultName)+'（'+nicknameRecord.authorId+'）';}
async function loadNickname(){const token=generation;try{const record=await api('nickname-read');if(token!==generation||!identity)return;showNickname(record);}catch(err){if(token!==generation)return;if(err.status===401)throw err;$('nickname-panel').hidden=false;$('nickname-current').textContent=errors[err.message]??'暱稱暫時無法讀取。';}}
async function saveNickname(value){const token=generation;if(!identity||!nicknameLoaded)return;const record=await api('nickname-save',{nickname:value});if(token!==generation||!identity)return;showNickname(record);msg(value===null?'已恢復預設公開名稱。':'公開暱稱已儲存。');}
$('nickname-form').addEventListener('submit',ev=>{ev.preventDefault();guard(()=>saveNickname($('nickname-input').value));});
$('nickname-reset').addEventListener('click',()=>guard(()=>saveNickname(null)));
const direct=directUI({api,guard,msg,refresh});
const editorial=editorialUI({api,guard,msg,refresh,edit});
$('jump-compose').addEventListener('click',()=>{if(!$('publication-center').hidden)$('publication-center').scrollIntoView({block:'start'});else if(!$('member-compose').hidden)$('member-compose').scrollIntoView({block:'start'});});
const publication=publicationUI({api,guard,msg,refresh});
const daily=dailyInboxUI({api,guard,msg,refresh});
let recoveryEmail=null,sendUntil=0;
function clearRecovery(){recoveryEmail=null;$('recovery-otp').value='';$('recovery-password').value='';$('recovery-confirm').value='';$('recovery-password-form').hidden=true;}
$('recovery-open').addEventListener('click',()=>{clearRecovery();$('recovery-email').value=$('email').value;view('recovery');msg('請使用核准的站長信箱。');});
$('recovery-back').addEventListener('click',()=>{clearRecovery();view('login');msg('請使用已開通的帳號登入。');});
$('recovery-email').addEventListener('input',clearRecovery);
$('recovery-code-form').addEventListener('submit',ev=>{ev.preventDefault();guard(async()=>{
 if(Date.now()<sendUntil){msg('請稍候再寄送驗證碼。',true);return;}
 const email=$('recovery-email').value.trim().toLowerCase();
 await api('password-code',{email});recoveryEmail=email;sendUntil=Date.now()+60000;
 $('recovery-password-form').hidden=false;msg('若信箱符合已核准身分，將收到一次性驗證碼。請檢查收件匣及垃圾郵件。');
});});
$('recovery-password-form').addEventListener('submit',ev=>{ev.preventDefault();guard(async()=>{
 if(!recoveryEmail||$('recovery-email').value.trim().toLowerCase()!==recoveryEmail)return;
 const password=$('recovery-password').value;if(password!==$('recovery-confirm').value){msg('兩次新密碼不同。',true);return;}
 const email=recoveryEmail;try{await api('password-setup',{email,otp:$('recovery-otp').value.trim(),password});clearRecovery();$('email').value=email;view('login');msg('密碼已設定。請待站長權限核准後登入。');}finally{$('recovery-password').value='';$('recovery-confirm').value='';}
});});
$('login-form').addEventListener('submit',ev=>{ev.preventDefault();guard(async()=>{const email=$('email').value,password=$('password').value;try{const result=await api('login',{email,password});renderIdentity(result);await refresh();msg('已登入會員中心。');}finally{$('password').value='';}});});
$('logout').addEventListener('click',()=>guard(async()=>{try{if(location.origin==='https://k-esports-lab.vercel.app'){const r=await fetch('/api/community?action=logout',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json'},body:'{}'});if(!r.ok)throw Error('SIGN_OUT_FAILED');}else await api('logout',{});clearSession();view('login');msg('已登出。');}catch(err){clearSession();view('login');msg('已清除頁面資料；遠端登出未確認，請再次登出或等待登入到期。',true);}}));
$('refresh-list').addEventListener('click',()=>guard(async()=>{await refresh();if(publication.shown)await publication.load();updateNicknameByline();msg('已更新。');}));
$('public-confirm').addEventListener('change',()=>{$('save-draft').disabled=!$('public-confirm').checked;});
$('request-json').addEventListener('input',()=>{$('public-confirm').checked=false;$('save-draft').disabled=true;});
$('cancel-edit').addEventListener('click',resetEdit);
$('save-draft').addEventListener('click',()=>guard(async()=>{if(!identity||identity.role!=='analyst'||!$('public-confirm').checked)return;
 let request;try{request=JSON.parse($('request-json').value);}catch{msg('請貼上有效的 JSON。',true);return;}
 const result=await api('save',{id:editing?.id??null,version:editing?.version??null,request});
 resetEdit();await refresh();msg('已保存雲端草稿，尚未發布。');}));
(async()=>{try{const status=await api('status');$('recovery-open').hidden=!status.recovery;if(!status.enabled){view('disabled');msg('尚未連接獨立會員資料庫。');return;}
 try{renderIdentity(await api('session'));await refresh();msg('已登入會員中心。');}catch(err){if(err.status===401||err.status===403){view('login');msg('請使用已開通的帳號登入。');}else throw err;}}
 catch{view('disabled');msg('會員服務未完成連線檢查，暫停登入。',true);}})();




$('settlement-sync').addEventListener('click',()=>guard(async()=>{
 if(!identity||$('settlement-panel').hidden)return;
 const b=$('settlement-sync'),status=$('settlement-status'),token=generation;b.disabled=true;status.textContent='核對本頁結算…';
 try{
  const r=await api('direct-settlement-sync',{cursor:settlementCursor});if(token!==generation)return;
  if(![r.scanned,r.written,r.unchanged,r.held].every(n=>Number.isInteger(n)&&n>=0)||r.written+r.unchanged>r.scanned)throw Error('DIRECT_HISTORY_INVALID');
  settlementCursor=r.next??null;status.textContent='本頁核對 '+r.scanned+' 篇、新保存 '+r.written+' 篇、已存在 '+r.unchanged+' 篇、待核對 '+r.held+' 篇。'+(settlementCursor?'尚有歷史，請繼續下一頁。':'本次歷史核對完成。');
  b.textContent=settlementCursor?'繼續保存下一頁':'再次核對並保存';
 }catch(e){settlementCursor=null;b.textContent='重新核對並保存';status.textContent='未確認的寫入不列為完成。';throw e;}finally{b.disabled=false;}
}));

