import {assertHistoryUnchanged,withHistoryWriteLock,pendingHandoffStatus} from './history-write-guard.mjs';
import {lolAdminReturn,lolAdminSibling} from './lol-navigation.mjs';
import {LOL_HANDOFF_KEY,inspectLocalHandoff,discardLocalHandoff} from './lol-integration-core.mjs';
import {candidateJSON} from './lol-import-core.mjs';
import {HISTORY_KEY,emptyHistory,parseHistory,serializeHistory,replayHistory,previewPending,previewCorrection,previewRollback,approvePending,approveCorrection,approveRollback,previewLolRestore,approveLolRestore,demoPending} from './lol-history-core.mjs';
const $=id=>document.getElementById(id),node=(tag,t)=>{const e=document.createElement(tag);e.textContent=t;return e};
const labels={apply:'候選審核',correct:'比分修正',rollback:'版本回退',new:'新增',updated:'更新',removed:'移除'};
const search=globalThis.location?.search??globalThis.window?.location?.search??'';
$('return-lol').href=lolAdminReturn(search);
$('review-link').href=lolAdminSibling('review',search);
const states={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
const stamp=iso=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(iso));
const label=e=>e?e.league+' · BO'+e.bestOf+' · '+e.home+' vs '+e.away+' · '+stamp(e.startAt)+' · '+states[e.status]+' · '+(e.homeScore??'—')+' : '+(e.awayScore??'—'):'無資料';
const errors={BASELINE_MISMATCH:'基準版本已變更，請使用目前版本重新製作候選檔。',NO_CHANGE:'沒有可保存的差異。',PENDING_ONLY:'僅接受 Beta 16 本機虛構待審核檔。',FINAL_ONLY:'只可修正已完賽的虛構賽事。',ONE_CORRECTION_ONLY:'一次只能修正一場賽事。',CORRECTION_IDENTITY:'僅能修正完賽比分，不得修改其他識別欄位。',REVIEW_METADATA:'請提供有效審核代號及至少四字原因。',STALE_REVISION:'版本時間不得倒退。',BACKUP_DIVERGENCE:'備份與目前歷史不同或較舊，拒絕覆蓋。',STORAGE_CHANGED:'其他分頁已更新，請重新載入本頁。',STORAGE_BUSY:'其他分頁正在保存，請稍後重新預覽。',STORAGE_ERROR:'本機儲存無法確認，請保留原資料並重新載入。',HISTORY_LIMIT:'已達 30 個版本上限，請先備份；不可直接截斷歷史。'};
let history=emptyHistory(),stored=null,blocked=false,preview=null,handoff=null;
const handoffError=e=>({HANDOFF_STALE:'交接完整版本已過期；請清除並重新驗證。',HANDOFF_CHANGED:'交接已變更，請重新載入。',HANDOFF_LEGACY:'舊版交接未綁定完整歷史，請清除後重新製作候選。',NO_HANDOFF:'目前沒有同分頁交接檔。'})[e.message]||'交接資料無法核對，請重新製作候選。';
const refreshHandoff=()=>{try{$('handoff-status').textContent=blocked?'目前版本無法確認；請重新載入頁面。':pendingHandoffStatus(sessionStorage,LOL_HANDOFF_KEY,history,inspectLocalHandoff).text}catch{$('handoff-status').textContent='交接狀態無法讀取。'}};
const assertCurrent=()=>{try{assertHistoryUnchanged(localStorage,HISTORY_KEY,stored)}catch(e){blocked=true;invalidate();render();throw e}};
const checkHandoff=()=>{assertCurrent();if(handoff){const x=inspectLocalHandoff(sessionStorage,history);if(x.raw!==handoff.raw||x.pending!==$('payload').value)throw Error('HANDOFF_CHANGED')}};
const metadataKey=()=>JSON.stringify([$('reviewer').value,$('reason').value]);
const feedback=(s,error=false)=>{$('history-status').textContent=s;$('history-status').classList.toggle('error',error)};
const invalidate=()=>{preview=null;$('action-preview').replaceChildren(node('p','尚未預覽。'));$('action-confirm').checked=false;$('action-confirm').disabled=true;$('save-action').disabled=true};
function listChanges(el,changes){for(const c of changes){const d=node('div','');d.className='ed-archive-row';d.append(node('strong',labels[c.type]+'｜'+c.externalId),node('small','原：'+label(c.previous)),node('small','新：'+label(c.next)));el.append(d)}}
function render(){
 refreshHandoff();
 const v=replayHistory(history),n=history.revisions.length;
 $('current-summary').replaceChildren(node('strong','版本 '+n+' · '+v.current.length+' 場虛構賽事'),node('p',n?'本機已審核，未發布。':'尚無已保存版本。'));
 $('current-json').value=candidateJSON(v.current);
 for(const e of v.current)$('current-summary').append(node('p',label(e)));
 $('history-list').replaceChildren();
 for(const {record:r,changes,count} of [...v.details].reverse()){const d=node('details','');d.className='ed-archive-row';d.append(node('summary','V'+r.version+'｜'+labels[r.type]+' · '+count+' 場'),node('small','代號 '+r.reviewer+' · '+stamp(r.at)+'（台灣）'),node('p',r.reason));if(r.type==='rollback')d.append(node('small','回退目標 V'+r.target+'；歷史仍保留。'));listChanges(d,changes);$('history-list').append(d)}
 const sel=$('rollback-target');sel.replaceChildren();for(let i=n-1;i>=0;i--){const option=node('option','V'+i+' · '+v.snapshots[i].length+' 場');option.value=String(i);sel.append(option)}
 $('backup').disabled=!n||blocked;$('preview-action').disabled=blocked;$('load-example').disabled=blocked;$('load-handoff').disabled=blocked;
}
function load(){try{stored=localStorage.getItem(HISTORY_KEY);if(stored!==null)history=parseHistory(stored);render();feedback('本機版本資料已載入。')}catch{blocked=true;render();feedback('本機版本資料無法驗證或存取，已停用寫入；請保留原資料。',true)}}
function persist(next){const serialized=serializeHistory(next);try{assertHistoryUnchanged(localStorage,HISTORY_KEY,stored);localStorage.setItem(HISTORY_KEY,serialized);if(localStorage.getItem(HISTORY_KEY)!==serialized)throw Error('STORAGE_ERROR')}catch(e){blocked=true;invalidate();render();throw Error(e.message==='STORAGE_CHANGED'?'STORAGE_CHANGED':'STORAGE_ERROR')}stored=serialized;history=next;invalidate();render()}
const mode=()=>$('action').value;
function switchMode(){handoff=null;$('payload').value='';const m=mode();$('payload-label').textContent=m==='restore'?'版本備份 JSON':m==='correct'?'單場已完賽候選 JSON':'待審核 JSON';$('meta-block').hidden=m==='restore';$('restore-help').hidden=m!=='restore';$('input-block').hidden=m==='rollback';$('rollback-block').hidden=m!=='rollback';$('load-example').hidden=m!=='apply';$('load-handoff').hidden=m!=='apply';$('discard-handoff').hidden=m!=='apply';invalidate()}
for(const id of ['payload','reviewer','reason'])$(id).addEventListener('input',invalidate);
$('rollback-target').addEventListener('change',invalidate);$('action').addEventListener('change',switchMode);
$('load-example').addEventListener('click',()=>{handoff=null;try{$('payload').value=demoPending(history);invalidate();feedback('已載入虛構候選範例。')}catch(e){feedback(errors[e.message]||'沒有可更新的示範賽事。',true)}});
$('preview-action').addEventListener('click',()=>{invalidate();if(blocked)return;try{checkHandoff();const m=mode(),input=m==='rollback'?($('rollback-target').value===''?-1:Number($('rollback-target').value)):$('payload').value;
 const p=m==='apply'?previewPending(history,input):m==='correct'?previewCorrection(history,input):m==='rollback'?previewRollback(history,input):previewLolRestore(history,input);
 preview={m,input,metadata:metadataKey()};$('action-preview').replaceChildren(node('p',p.before.length+' 場 → '+p.after.length+' 場 · '+p.changes.length+' 項異動'));if(m==='restore'){ $('action-preview').append(node('p','版本 V'+history.revisions.length+' → V'+p.next.revisions.length+'；備份的歷史紀錄保留。'));for(const {record:r,changes} of p.added){const d=node('details','');d.append(node('summary','V'+r.version+'｜'+labels[r.type]),node('small','代號 '+r.reviewer+' · '+stamp(r.at)+'（台灣）'),node('p',r.reason));listChanges(d,changes);$('action-preview').append(d)}}listChanges($('action-preview'),p.changes);$('action-confirm').disabled=false;feedback('差異預覽完成，尚未保存。');
 }catch(e){feedback(errors[e.message]||(e.message.startsWith('HANDOFF_')||e.message==='NO_HANDOFF'?handoffError(e):'候選資料或版本驗證失敗，未保存。'),true)}});
$('action-confirm').addEventListener('change',()=>{$('save-action').disabled=!preview||!$('action-confirm').checked||blocked});
$('save-action').addEventListener('click',()=>{if(!preview||!$('action-confirm').checked||blocked)return;const requested=preview;return withHistoryWriteLock(HISTORY_KEY,()=>{if(preview!==requested||!$('action-confirm').checked||blocked)return;try{const {m,input,metadata}=preview;if(metadata!==metadataKey()||m!==mode()||input!==(m==='rollback'?Number($('rollback-target').value):$('payload').value))throw Error('CHANGED');
 checkHandoff();const meta={reviewer:$('reviewer').value.trim(),reason:$('reason').value.trim(),at:new Date().toISOString()};
 const next=m==='apply'?approvePending(history,input,meta,true):m==='correct'?approveCorrection(history,input,meta,true):m==='rollback'?approveRollback(history,input,meta,true):approveLolRestore(history,input,true);const consumed=handoff;persist(next);handoff=null;let remaining=false;if(consumed){try{discardLocalHandoff(sessionStorage,consumed.raw)}catch{remaining=true}}refreshHandoff();feedback('已保存本機 V'+next.revisions.length+'；未公開發布。'+(remaining?'交接暫存未能清除。':''));
 }catch(e){invalidate();feedback(errors[e.message]||(e.message.startsWith('HANDOFF_')||e.message==='NO_HANDOFF'?handoffError(e):'保存失敗，請重新驗證。'),true)}},e=>{invalidate();feedback(errors[e.message]||'寫入鎖無法取得，請重新預覽。',true)});});
$('backup').addEventListener('click',()=>{if(blocked)return;try{const data=serializeHistory(history),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=node('a','');a.href=url;a.download='arena-pulse-lol-demo-history.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback('已要求下載本機版本備份。')}catch{feedback('備份失敗。',true)}});
window.addEventListener('storage',e=>{if(e.key===LOL_HANDOFF_KEY){invalidate();refreshHandoff();return}if(e.key===HISTORY_KEY||e.key===null){blocked=true;invalidate();render();feedback('其他分頁已變更版本，請重新載入。',true)}});
$('load-handoff').addEventListener('click',()=>{if(blocked)return;try{assertCurrent();handoff=inspectLocalHandoff(sessionStorage,history);$('payload').value=handoff.pending;invalidate();feedback('已載入同分頁虛構待審核檔，請預覽差異及人工確認。')}catch(e){invalidate();refreshHandoff();feedback(errors[e.message]||handoffError(e),true)}});
$('discard-handoff').addEventListener('click',()=>{try{const raw=sessionStorage.getItem(LOL_HANDOFF_KEY);if(raw!==null)discardLocalHandoff(sessionStorage,raw);if(handoff){handoff=null;$('payload').value=''}invalidate();refreshHandoff();feedback('已清除交接暫存；本機版本紀錄未變更。')}catch{feedback('無法清除交接暫存。',true)}});
load();switchMode();
