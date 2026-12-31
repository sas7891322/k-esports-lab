import {assertHistoryUnchanged,withHistoryWriteLock,pendingHandoffStatus} from './history-write-guard.mjs';
import {FOOTBALL_HANDOFF_KEY,inspectFootballHandoff,discardFootballHandoff} from './football-integration-core.mjs';
import {footballAdminReturn,footballAdminSibling} from './football-history-navigation.mjs';
import {footballCandidateJSON} from './football-import-core.mjs';
import {footballProgress} from './football-core.mjs';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,parseFootballHistory,serializeFootballHistory,replayFootballHistory,previewFootballPending,previewFootballCorrection,previewFootballRollback,previewFootballRestore,approveFootballPending,approveFootballCorrection,approveFootballRollback,restoreFootballHistory,demoFootballPending,demoFootballCorrection,validateFootballReviewMeta} from './football-history-core.mjs';
const $=id=>document.getElementById(id),node=(tag,t)=>{const e=document.createElement(tag);e.textContent=t;return e};
const labels={apply:'候選審核',correct:'比分修正',rollback:'版本回退',new:'新增',updated:'更新',removed:'移除'};
const states={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
const stamp=iso=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(iso));
const label=e=>e?e.league+' · '+e.season+' · 第 '+e.round+' 輪 · '+e.home+'（主） vs '+e.away+'（客） · '+stamp(e.startAt)+'（台灣） · '+states[e.status]+' · '+(footballProgress(e)??'—')+' · '+(e.homeScore??'—')+' : '+(e.awayScore??'—'):'無資料';
const line=e=>e?.halfTime?'半場 主／客：'+e.halfTime.home+' : '+e.halfTime.away:'半場：—';
const errors={BASELINE_MISMATCH:'基準不符目前版本。請在候選審核頁載入本機基準（V0 為空白）再製作候選。',NO_CHANGE:'沒有可保存的差異或新增版本。',PENDING_ONLY:'僅接受 Beta 24 虛構待審核檔。',FINAL_ONLY:'只可修正已完賽的虛構賽事。',ONE_CORRECTION_ONLY:'一次只能修正一場比賽。',CORRECTION_IDENTITY:'不得修改賽事識別、球隊、開賽時間或狀態。',CORRECTION_HALF_TIME_STRUCTURE:'只能修正已知比分，不可新增或刪除半場紀錄。',REVIEW_METADATA:'請提供有效審核代號及至少四字原因。',STALE_REVISION:'資料修訂時間不得倒退。',BACKUP_DIVERGENCE:'備份與目前歷史不同或較舊，拒絕覆蓋。',STORAGE_CHANGED:'其他分頁已更新，請重新載入本頁。',STORAGE_BUSY:'其他分頁正在保存，請稍後重新預覽。',STORAGE_ERROR:'本機儲存無法確認，請保留原資料並重新載入。',HISTORY_LIMIT:'已達 30 個版本上限，不可截斷歷史。',HISTORY_SIZE:'資料大小超過上限。',REVIEW_TIME_REGRESSION:'本機時鐘早於既有審核時間，請校正時間。',AMBIGUOUS_FIXTURE:'疑似重複賽事或補賽，需先人工釐清。'};
let history=emptyFootballHistory(),stored=null,blocked=false,preview=null,handoff=null;
const search=globalThis.location?.search??'';
$('return-football').href=footballAdminReturn(search);
$('review-link').href=footballAdminSibling('review',search);
const handoffError=e=>({HANDOFF_EMPTY:'此分頁沒有待審核交接。',HANDOFF_STALE:'交接完整版本已過期；請清除後重新製作候選。',HANDOFF_CHANGED:'交接內容已變更，請重新載入或清除。',HANDOFF_STORAGE:'交接暫存無法確認。'})[e.message]||'交接無法核對，未保存。';
const refreshHandoff=()=>{try{$('handoff-status').textContent=blocked?'目前版本無法確認；請重新載入頁面。':pendingHandoffStatus(sessionStorage,FOOTBALL_HANDOFF_KEY,history,inspectFootballHandoff).text}catch{$('handoff-status').textContent='交接狀態無法讀取。'}};
const assertCurrent=()=>{try{assertHistoryUnchanged(localStorage,FOOTBALL_HISTORY_KEY,stored)}catch(e){blocked=true;invalidate();render();throw e}};
const checkHandoff=()=>{assertCurrent();if(handoff){const x=inspectFootballHandoff(sessionStorage,history);if(x.raw!==handoff.raw||x.pending!==$('payload').value)throw Error('HANDOFF_CHANGED')}};
const feedback=(s,error=false)=>{$('history-status').textContent=s;$('history-status').classList.toggle('error',error)};
const invalidate=()=>{preview=null;$('action-preview').replaceChildren(node('p','尚未預覽。'));$('action-confirm').checked=false;$('action-confirm').disabled=true;$('save-action').disabled=true};
function listChanges(el,changes){for(const c of changes){const d=node('div','');d.className='ed-archive-row';d.append(node('strong',labels[c.type]+'｜'+c.externalId),node('small','原：'+label(c.previous)),node('small',line(c.previous)),node('small',c.previous?'原觀測 '+c.previous.updatedAt:'—'),node('small','新：'+label(c.next)),node('small',line(c.next)),node('small',c.next?'新觀測 '+c.next.updatedAt:'—'));el.append(d)}}
function render(){
 refreshHandoff();
 const v=replayFootballHistory(history),n=history.revisions.length;
 $('current-summary').replaceChildren(node('strong','版本 '+n+' · '+v.current.length+' 場虛構賽事'),node('p',n?'本機已審核，未發布。':'尚無已保存版本。'));
 $('current-json').value=footballCandidateJSON(v.current);
 for(const e of v.current)$('current-summary').append(node('p',label(e)));
 $('history-list').replaceChildren();
 for(const {record:r,changes,count} of [...v.details].reverse()){const d=node('details','');d.className='ed-archive-row';d.append(node('summary','V'+r.version+'｜'+labels[r.type]+' · '+count+' 場'),node('small','代號 '+r.reviewer+' · '+stamp(r.at)+'（台灣）'),node('p',r.reason));if(r.type==='rollback')d.append(node('small','回退目標 V'+r.target+'；歷史仍保留。'));listChanges(d,changes);$('history-list').append(d)}
 const sel=$('rollback-target');sel.replaceChildren();for(let i=n-1;i>=0;i--){const o=node('option','V'+i+' · '+v.snapshots[i].length+' 場');o.value=String(i);sel.append(o)}
 $('backup').disabled=!n||blocked;$('preview-action').disabled=blocked;$('load-example').disabled=blocked;$('load-correction').disabled=blocked;
}
function load(){try{stored=localStorage.getItem(FOOTBALL_HISTORY_KEY);if(stored!==null)history=parseFootballHistory(stored);render();feedback('本機版本資料已載入。')}catch{blocked=true;render();$('current-summary').replaceChildren(node('strong','版本無法核對'),node('p','原本機資料仍保留，無法確認目前內容。'));$('current-json').value='';feedback('本機版本資料無法核對或存取，已停用寫入；原資料不覆蓋。',true)}}
function persist(next){
 const value=serializeFootballHistory(next);
 try{assertHistoryUnchanged(localStorage,FOOTBALL_HISTORY_KEY,stored);localStorage.setItem(FOOTBALL_HISTORY_KEY,value);if(localStorage.getItem(FOOTBALL_HISTORY_KEY)!==value)throw Error('STORAGE_ERROR')}
 catch(e){blocked=true;invalidate();render();throw Error(e.message==='STORAGE_CHANGED'?'STORAGE_CHANGED':'STORAGE_ERROR')}
 stored=value;history=next;invalidate();render();
}
const mode=()=>$('action').value;
function switchMode(){handoff=null;const m=mode();$('handoff-tools').hidden=m!=='apply';$('payload').value='';$('input-block').hidden=m==='rollback';$('rollback-block').hidden=m!=='rollback';$('meta-block').hidden=m==='restore';$('restore-help').hidden=m!=='restore';$('load-example').hidden=m!=='apply';$('load-correction').hidden=m!=='correct';$('payload-label').textContent=m==='restore'?'版本備份 JSON':m==='correct'?'單場已完賽候選 JSON':'待審核 JSON';invalidate()}
for(const id of ['payload','reviewer','reason'])$(id).addEventListener('input',invalidate);
$('action').addEventListener('change',switchMode);$('rollback-target').addEventListener('change',invalidate);
function sample(fn){if(blocked)return;handoff=null;try{$('payload').value=fn(history);invalidate();feedback('已載入虛構範例。')}catch(e){$('payload').value='';invalidate();feedback(errors[e.message]||'無可用虛構範例。',true)}}
$('load-example').addEventListener('click',()=>sample(demoFootballPending));$('load-correction').addEventListener('click',()=>sample(demoFootballCorrection));
$('load-handoff').addEventListener('click',()=>{invalidate();if(blocked||mode()!=='apply')return;try{assertCurrent();const x=inspectFootballHandoff(sessionStorage,history);handoff=x;$('payload').value=x.pending;feedback('已載入同分頁交接（V'+history.revisions.length+'），尚未核准；請填寫資料並預覽。')}catch(e){refreshHandoff();feedback(errors[e.message]||handoffError(e),true)}});
$('discard-handoff').addEventListener('click',()=>{try{const raw=sessionStorage.getItem(FOOTBALL_HANDOFF_KEY);if(raw===null)throw Error('HANDOFF_EMPTY');discardFootballHandoff(sessionStorage,raw);if(handoff){handoff=null;$('payload').value='';invalidate()}refreshHandoff();feedback('已清除交接；本機版本未變更。')}catch(e){feedback(handoffError(e),true)}});
const input=()=>mode()==='rollback'?($('rollback-target').value===''?-1:Number($('rollback-target').value)):$('payload').value;
const meta=()=>({reviewer:$('reviewer').value.trim(),reason:$('reason').value.trim(),at:new Date().toISOString()});
const metadataKey=()=>JSON.stringify([$('reviewer').value,$('reason').value]);
$('preview-action').addEventListener('click',()=>{invalidate();if(blocked)return;try{
 checkHandoff();const m=mode(),value=input(),p=m==='apply'?previewFootballPending(history,value):m==='correct'?previewFootballCorrection(history,value):m==='rollback'?previewFootballRollback(history,value):previewFootballRestore(history,value);
 if(m!=='restore'){const info=meta();validateFootballReviewMeta(info);if(history.revisions.length&&info.at<history.revisions.at(-1).at)throw Error('REVIEW_TIME_REGRESSION')}
 preview={m,value,metadata:metadataKey()};
 $('action-preview').replaceChildren(node('p',p.before.length+' 場 → '+p.after.length+' 場 · '+p.changes.length+' 項異動'));
 if(m==='restore'){ $('action-preview').append(node('p','版本 V'+history.revisions.length+' → V'+p.next.revisions.length+'；備份的歷史紀錄保留。'));for(const {record:r,changes} of p.added){const d=node('details','');d.append(node('summary','V'+r.version+'｜'+labels[r.type]),node('small','代號 '+r.reviewer+' · '+stamp(r.at)+'（台灣）'),node('p',r.reason));listChanges(d,changes);$('action-preview').append(d)}}
 listChanges($('action-preview'),p.changes);$('action-confirm').disabled=false;feedback('差異預覽完成，尚未保存。');
 }catch(e){feedback(errors[e.message]||(e.message.startsWith('HANDOFF_')?handoffError(e):'候選資料或版本驗證失敗，未保存。'),true)}});
$('action-confirm').addEventListener('change',()=>{$('save-action').disabled=!preview||!$('action-confirm').checked||blocked});
$('save-action').addEventListener('click',()=>{if(!preview||!$('action-confirm').checked||blocked)return;const requested=preview;return withHistoryWriteLock(FOOTBALL_HISTORY_KEY,()=>{if(preview!==requested||!$('action-confirm').checked||blocked)return;try{
 const {m,value,metadata}=preview;if(m!==mode()||value!==input()||metadata!==metadataKey())throw Error('CHANGED');
 checkHandoff();const info=meta(),next=m==='apply'?approveFootballPending(history,value,info,true):m==='correct'?approveFootballCorrection(history,value,info,true):m==='rollback'?approveFootballRollback(history,value,info,true):restoreFootballHistory(history,value,true);
 const consumed=handoff;persist(next);handoff=null;let cleanup='';if(consumed){try{discardFootballHandoff(sessionStorage,consumed.raw)}catch{cleanup=' 交接未能清除，請手動清除。'}}refreshHandoff();feedback('已保存本機 V'+next.revisions.length+'；未公開發布。'+cleanup);
 }catch(e){invalidate();feedback(errors[e.message]||(e.message.startsWith('HANDOFF_')?handoffError(e):'保存失敗，請重新驗證。'),true)}},e=>{invalidate();feedback(errors[e.message]||'寫入鎖無法取得，請重新預覽。',true)});});
$('backup').addEventListener('click',()=>{if(blocked||!history.revisions.length)return;try{const data=serializeFootballHistory(history),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=node('a','');a.href=url;a.download='arena-pulse-football-demo-history.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback('已要求下載本機版本備份。')}catch{feedback('備份失敗。',true)}});
window.addEventListener('storage',e=>{if(e.key===FOOTBALL_HANDOFF_KEY){invalidate();refreshHandoff();return}if(e.key===FOOTBALL_HISTORY_KEY||e.key===null){blocked=true;invalidate();render();feedback('其他分頁已變更版本，請重新載入。',true)}});
load();switchMode();
