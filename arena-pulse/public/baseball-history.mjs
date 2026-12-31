import {assertHistoryUnchanged,withHistoryWriteLock,pendingHandoffStatus} from './history-write-guard.mjs';
import {BASEBALL_HANDOFF_KEY,inspectBaseballHandoff,discardBaseballHandoff,baseballAdminReturn,baseballAdminSibling} from './baseball-integration-core.mjs';
import {baseballCandidateJSON} from './baseball-import-core.mjs';
import {baseballProgress} from './baseball-core.mjs';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,parseBaseballHistory,serializeBaseballHistory,replayBaseballHistory,previewBaseballPending,previewBaseballCorrection,previewBaseballRollback,previewBaseballRestore,approveBaseballPending,approveBaseballCorrection,approveBaseballRollback,restoreBaseballHistory,demoBaseballPending,demoBaseballCorrection} from './baseball-history-core.mjs';
const $=id=>document.getElementById(id),node=(tag,t)=>{const e=document.createElement(tag);e.textContent=t;return e};
const labels={apply:'候選審核',correct:'比分修正',rollback:'版本回退',new:'新增',updated:'更新',removed:'移除'};
const states={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
const stamp=iso=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'short'}).format(new Date(iso));
const label=e=>e?e.league+' · 第 '+e.gameNumber+' 場 · '+e.home+'（主） vs '+e.away+'（客） · '+stamp(e.startAt)+'（台灣） · '+states[e.status]+' · '+(baseballProgress(e)??'—')+' · '+(e.homeScore??'—')+' : '+(e.awayScore??'—'):'無資料';
const line=e=>e?.innings.length?'逐局 主／客：'+e.innings.map(i=>i.inning+'局 '+(i.homeRuns??'—')+'/'+i.awayRuns).join(' · '):'—';
const errors={BASELINE_MISMATCH:'基準不符目前版本。請在候選審核頁載入本機基準（V0 為空白）再製作候選。',NO_CHANGE:'沒有可保存的差異或新增版本。',PENDING_ONLY:'僅接受 Beta 20 虛構待審核檔。',FINAL_ONLY:'只可修正已完賽的虛構賽事。',ONE_CORRECTION_ONLY:'一次只能修正一場比賽。',CORRECTION_IDENTITY:'不得修改賽事識別、球隊、開賽時間或狀態。',CORRECTION_INNING_STRUCTURE:'只能更正得分，不得變更局數或主隊未打半局。',REVIEW_METADATA:'請提供有效審核代號及至少四字原因。',STALE_REVISION:'資料修訂時間不得倒退。',BACKUP_DIVERGENCE:'備份與目前歷史不同或較舊，拒絕覆蓋。',STORAGE_CHANGED:'其他分頁已更新，請重新載入本頁。',STORAGE_BUSY:'其他分頁正在保存，請稍後重新預覽。',STORAGE_ERROR:'本機儲存無法確認，請保留原資料並重新載入。',HISTORY_LIMIT:'已達 30 個版本上限，不可截斷歷史。',HISTORY_SIZE:'資料大小超過上限。',AMBIGUOUS_MAKEUP:'疑似補賽使用不同 ID，需先人工釐清。'};
let history=emptyBaseballHistory(),stored=null,blocked=false,preview=null,handoff=null;
const search=globalThis.location?.search??'';
$('return-baseball').href=baseballAdminReturn(search);
$('review-link').href=baseballAdminSibling('review',search);
const handoffError=e=>({HANDOFF_EMPTY:'此分頁沒有待審核交接。',HANDOFF_STALE:'交接版本已過期；請清除後重新製作候選。',HANDOFF_CHANGED:'交接內容已變更，請重新載入。'})[e.message]||'交接無法核對，未保存。';
const refreshHandoff=()=>{try{$('handoff-status').textContent=blocked?'目前版本無法確認；請重新載入頁面。':pendingHandoffStatus(sessionStorage,BASEBALL_HANDOFF_KEY,history,inspectBaseballHandoff).text}catch{$('handoff-status').textContent='交接狀態無法讀取。'}};
const assertCurrent=()=>{try{assertHistoryUnchanged(localStorage,BASEBALL_HISTORY_KEY,stored)}catch(e){blocked=true;invalidate();render();throw e}};
const checkHandoff=()=>{assertCurrent();if(handoff){const current=inspectBaseballHandoff(sessionStorage,history);if(current.raw!==handoff.raw||current.pending!==$('payload').value)throw Error('HANDOFF_CHANGED')}};
const feedback=(s,error=false)=>{$('history-status').textContent=s;$('history-status').classList.toggle('error',error)};
const invalidate=()=>{preview=null;$('action-preview').replaceChildren(node('p','尚未預覽。'));$('action-confirm').checked=false;$('action-confirm').disabled=true;$('save-action').disabled=true};
function listChanges(el,changes){for(const c of changes){const d=node('div','');d.className='ed-archive-row';d.append(node('strong',labels[c.type]+'｜'+c.externalId),node('small','原：'+label(c.previous)),node('small',line(c.previous)),node('small','新：'+label(c.next)),node('small',line(c.next)));el.append(d)}}
function render(){
 refreshHandoff();
 const v=replayBaseballHistory(history),n=history.revisions.length;
 $('current-summary').replaceChildren(node('strong','版本 '+n+' · '+v.current.length+' 場虛構賽事'),node('p',n?'本機已審核，未發布。':'尚無已保存版本。'));
 $('current-json').value=baseballCandidateJSON(v.current);
 for(const e of v.current)$('current-summary').append(node('p',label(e)));
 $('history-list').replaceChildren();
 for(const {record:r,changes,count} of [...v.details].reverse()){const d=node('details','');d.className='ed-archive-row';d.append(node('summary','V'+r.version+'｜'+labels[r.type]+' · '+count+' 場'),node('small','代號 '+r.reviewer+' · '+stamp(r.at)+'（台灣）'),node('p',r.reason));if(r.type==='rollback')d.append(node('small','回退目標 V'+r.target+'；歷史仍保留。'));listChanges(d,changes);$('history-list').append(d)}
 const sel=$('rollback-target');sel.replaceChildren();for(let i=n-1;i>=0;i--){const o=node('option','V'+i+' · '+v.snapshots[i].length+' 場');o.value=String(i);sel.append(o)}
 $('backup').disabled=!n||blocked;$('preview-action').disabled=blocked;$('load-example').disabled=blocked;$('load-correction').disabled=blocked;
}
function load(){try{stored=localStorage.getItem(BASEBALL_HISTORY_KEY);if(stored!==null)history=parseBaseballHistory(stored);render();feedback('本機版本資料已載入。')}catch{blocked=true;render();feedback('本機版本資料無法核對或存取，已停用寫入；原資料不覆蓋。',true)}}
function persist(next){
 const value=serializeBaseballHistory(next);
 try{assertHistoryUnchanged(localStorage,BASEBALL_HISTORY_KEY,stored);localStorage.setItem(BASEBALL_HISTORY_KEY,value);if(localStorage.getItem(BASEBALL_HISTORY_KEY)!==value)throw Error('STORAGE_ERROR')}
 catch(e){blocked=true;invalidate();render();throw Error(e.message==='STORAGE_CHANGED'?'STORAGE_CHANGED':'STORAGE_ERROR')}
 stored=value;history=next;invalidate();render();
}
const mode=()=>$('action').value;
function switchMode(){handoff=null;const m=mode();$('handoff-tools').hidden=m!=='apply';$('payload').value='';$('input-block').hidden=m==='rollback';$('rollback-block').hidden=m!=='rollback';$('meta-block').hidden=m==='restore';$('restore-help').hidden=m!=='restore';$('load-example').hidden=m!=='apply';$('load-correction').hidden=m!=='correct';$('payload-label').textContent=m==='restore'?'版本備份 JSON':m==='correct'?'單場已完賽候選 JSON':'待審核 JSON';invalidate()}
for(const id of ['payload','reviewer','reason'])$(id).addEventListener('input',invalidate);
$('action').addEventListener('change',switchMode);$('rollback-target').addEventListener('change',invalidate);
function sample(fn){if(blocked)return;handoff=null;try{$('payload').value=fn(history);invalidate();feedback('已載入虛構範例。')}catch(e){invalidate();feedback(errors[e.message]||'無可用虛構範例。',true)}}
$('load-example').addEventListener('click',()=>sample(demoBaseballPending));$('load-correction').addEventListener('click',()=>sample(demoBaseballCorrection));
$('load-handoff').addEventListener('click',()=>{invalidate();if(blocked||mode()!=='apply')return;try{assertCurrent();const x=inspectBaseballHandoff(sessionStorage,history);handoff=x;$('payload').value=x.pending;feedback('已載入同分頁交接，尚未核准。請填寫資料並預覽差異。')}catch(e){refreshHandoff();feedback(errors[e.message]||handoffError(e),true)}});
$('discard-handoff').addEventListener('click',()=>{try{const raw=sessionStorage.getItem(BASEBALL_HANDOFF_KEY);if(raw===null)throw Error('HANDOFF_EMPTY');discardBaseballHandoff(sessionStorage,raw);if(handoff){handoff=null;$('payload').value='';invalidate()}refreshHandoff();feedback('已清除交接；本機版本未變更。')}catch(e){feedback(handoffError(e),true)}});
const input=()=>mode()==='rollback'?($('rollback-target').value===''?-1:Number($('rollback-target').value)):$('payload').value;
const meta=()=>({reviewer:$('reviewer').value.trim(),reason:$('reason').value.trim(),at:new Date().toISOString()});
const metadataKey=()=>JSON.stringify([$('reviewer').value,$('reason').value]);
$('preview-action').addEventListener('click',()=>{invalidate();if(blocked)return;try{
 checkHandoff();const m=mode(),value=input(),p=m==='apply'?previewBaseballPending(history,value):m==='correct'?previewBaseballCorrection(history,value):m==='rollback'?previewBaseballRollback(history,value):previewBaseballRestore(history,value);
 if(m!=='restore'){const info=meta();if(!/^[A-Za-z0-9_-]{1,24}$/.test(info.reviewer)||info.reason.length<4||info.reason.length>160)throw Error('REVIEW_METADATA')}
 preview={m,value,metadata:metadataKey()};
 $('action-preview').replaceChildren(node('p',p.before.length+' 場 → '+p.after.length+' 場 · '+p.changes.length+' 項異動'));
 if(m==='restore'){ $('action-preview').append(node('p','版本 V'+history.revisions.length+' → V'+p.next.revisions.length+'；備份的歷史紀錄保留。'));for(const {record:r,changes} of p.added){const d=node('details','');d.append(node('summary','V'+r.version+'｜'+labels[r.type]),node('small','代號 '+r.reviewer+' · '+stamp(r.at)+'（台灣）'),node('p',r.reason));listChanges(d,changes);$('action-preview').append(d)}}
 listChanges($('action-preview'),p.changes);$('action-confirm').disabled=false;feedback('差異預覽完成，尚未保存。');
 }catch(e){feedback(errors[e.message]||(e.message.startsWith('HANDOFF_')?handoffError(e):'候選資料或版本驗證失敗，未保存。'),true)}});
$('action-confirm').addEventListener('change',()=>{$('save-action').disabled=!preview||!$('action-confirm').checked||blocked});
$('save-action').addEventListener('click',()=>{if(!preview||!$('action-confirm').checked||blocked)return;const requested=preview;return withHistoryWriteLock(BASEBALL_HISTORY_KEY,()=>{if(preview!==requested||!$('action-confirm').checked||blocked)return;try{
 const {m,value,metadata}=preview;if(m!==mode()||value!==input()||metadata!==metadataKey())throw Error('CHANGED');
 checkHandoff();const info=meta(),next=m==='apply'?approveBaseballPending(history,value,info,true):m==='correct'?approveBaseballCorrection(history,value,info,true):m==='rollback'?approveBaseballRollback(history,value,info,true):restoreBaseballHistory(history,value,true);
 const consumed=handoff;persist(next);handoff=null;let cleanup='';if(consumed){try{discardBaseballHandoff(sessionStorage,consumed.raw)}catch{cleanup=' 交接未能清除，請手動清除。'}}refreshHandoff();feedback('已保存本機 V'+next.revisions.length+'；未公開發布。'+cleanup);
 }catch(e){invalidate();feedback(errors[e.message]||(e.message.startsWith('HANDOFF_')?handoffError(e):'保存失敗，請重新驗證。'),true)}},e=>{invalidate();feedback(errors[e.message]||'寫入鎖無法取得，請重新預覽。',true)});});
$('backup').addEventListener('click',()=>{if(blocked||!history.revisions.length)return;try{const data=serializeBaseballHistory(history),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=node('a','');a.href=url;a.download='arena-pulse-baseball-demo-history.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback('已要求下載本機版本備份。')}catch{feedback('備份失敗。',true)}});
window.addEventListener('storage',e=>{if(e.key===BASEBALL_HANDOFF_KEY){invalidate();refreshHandoff();return}if(e.key===BASEBALL_HISTORY_KEY||e.key===null){blocked=true;invalidate();render();feedback('其他分頁已變更版本，請重新載入。',true)}});
load();switchMode();
