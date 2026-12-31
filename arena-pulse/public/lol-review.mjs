import {lolAdminReturn,lolAdminSibling} from './lol-navigation.mjs';
import {localBaseline,localHistory,verifyLolHandoffBaseline,stageLocalHandoff} from './lol-integration-core.mjs';
import {demoPending,readPending} from './lol-history-core.mjs';
import {demoLolImport,reviewLolCandidates,exportLolReview,candidateJSON} from './lol-import-core.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
const search=globalThis.location?.search??globalThis.window?.location?.search??'';
$('return-lol').href=lolAdminReturn(search);
$('history-link').href=lolAdminSibling('history',search);
const states={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
const labels={new:'新增',updated:'更新',unchanged:'未變更'};
const errors={SOURCE_BLOCKED:'來源未授權：僅接受本地虛構 demo。',TEAM_ID_CONFLICT:'同一戰隊 ID 對應不同名稱。',TEAM_NAME_CONFLICT:'同名戰隊對應不同 ID。',DUPLICATE_CONFLICT:'同一賽事 ID 出現衝突內容。',STALE_REVISION:'候選版本早於既有版本。',REVISION_CONFLICT:'相同更新時間但內容不同。',IDENTITY_CONFLICT:'賽事識別或賽制不一致。',STATUS_REGRESSION:'賽事狀態轉移不合法。',TERMINAL_CORRECTION:'已終結賽事修正需另行審核。',SCORE_REGRESSION:'進行中比分倒退。',ROW_LIMIT:'筆數超出限制或候選清單為空。',SIZE_LIMIT:'檔案大小超過限制。'};
let verified=null;
const feedback=(text,error=false)=>{$('review-status').textContent=text;$('review-status').classList.toggle('error',error)};
function reset(){verified=null;$('review-confirm').checked=false;$('review-confirm').disabled=true;$('review-export').disabled=true;$('review-transfer').disabled=true;$('review-preview').replaceChildren(node('p','請先驗證候選資料。'));feedback('尚未驗證')}
for(const id of ['base-json','candidate-json'])$(id).addEventListener('input',reset);
$('sample').addEventListener('click',()=>{const sample=demoLolImport();$('base-json').value=sample.baseline;$('candidate-json').value=sample.candidate;reset()});
$('validate').addEventListener('click',()=>{
 reset();try{const r=reviewLolCandidates($('base-json').value,$('candidate-json').value),s=r.summary;
 $('review-preview').replaceChildren(node('p','新增 '+s.new+' · 更新 '+s.updated+' · 未變更 '+s.unchanged+' · 保留 '+s.preserved+' · 去重 '+s.duplicates+' · 合計 '+s.total));
 for(const {type,event:e,previous} of r.changes){const d=node('div','');d.className='ed-archive-row';d.append(node('strong',labels[type]+'｜'+e.league+' · BO'+e.bestOf),node('small',e.date+' '+e.time+'（台灣）｜'+e.home+' vs '+e.away),node('small',states[e.status]+' · '+(e.homeScore??'—')+' : '+(e.awayScore??'—')),node('small',e.id+' · '+e.updatedAt));if(previous)d.append(node('small','原資料：'+previous.date+' '+previous.time+' · '+states[previous.status]+' · '+(previous.homeScore??'—')+' : '+(previous.awayScore??'—')));$('review-preview').append(d)}
 verified={base:$('base-json').value,candidate:$('candidate-json').value,history:null};$('review-confirm').disabled=false;
 try{const h=localHistory(localStorage);verified.history=verifyLolHandoffBaseline(h,verified.base,verified.candidate);feedback('整批驗證通過；已核對本機 V'+h.revisions.length+' 完整歷史，尚未核准。')}catch{feedback('候選格式驗證通過，但基準或本機歷史無法核對；可匯出，不能交接。')}
 }catch(e){feedback(errors[e.message]||'JSON 格式、戰隊或賽事內容不合法；整批停止。',true)}
});
$('review-confirm').addEventListener('change',()=>{$('review-export').disabled=!verified||!$('review-confirm').checked;$('review-transfer').disabled=!verified?.history||!$('review-confirm').checked});
$('review-export').addEventListener('click',()=>{
 if(!verified||!$('review-confirm').checked)return;if(verified.base!==$('base-json').value||verified.candidate!==$('candidate-json').value){reset();feedback('資料已變更，請重新驗證。',true);return}
 try{const json=exportLolReview($('base-json').value,$('candidate-json').value,true),url=URL.createObjectURL(new Blob([json],{type:'application/json'})),a=node('a','');a.href=url;a.download='arena-pulse-lol-pending-review.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback('已要求下載待審核檔；未核准、未發布。')}catch{reset();feedback('資料已變更，請重新驗證。',true)}
});

$('local-baseline').addEventListener('click',()=>{try{$('base-json').value=localBaseline(localStorage);reset();feedback('已載入本機目前版本基準，請重新驗證候選。')}catch{reset();feedback('本機版本無法核對；未載入基準。',true)}});
$('review-transfer').addEventListener('click',()=>{if(!verified?.history||!$('review-confirm').checked)return;if(verified.base!==$('base-json').value||verified.candidate!==$('candidate-json').value){reset();feedback('資料已變更，請重新驗證。',true);return}try{stageLocalHandoff(sessionStorage,localHistory(localStorage),verified.base,verified.candidate,verified.history,true);window.location.assign(lolAdminSibling('history',search))}catch(e){if(e.message==='HANDOFF_STALE'){reset();feedback('驗證後完整版本已變更，請重新驗證。',true);return}feedback(e.message==='HANDOFF_EXISTS'?'已有不同的待審核交接暫存，請先至版本管理處理或清除；也可仍然匯出 JSON。':'交接暫存失敗，請使用 JSON 匯出。',true)}});

$('local-example').addEventListener('click',()=>{reset();try{const p=readPending(demoPending(localHistory(localStorage)));$('base-json').value=candidateJSON(p.baseline);$('candidate-json').value=candidateJSON(p.candidate);feedback('已載入目前本機基準的虛構更新範例。')}catch{feedback('本機基準無法核對或無可更新範例。',true)}});
