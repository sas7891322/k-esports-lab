import {readLocalFootballHistory,verifyFootballHandoffBaseline,stageFootballHandoff} from './football-integration-core.mjs';
import {demoFootballImport,footballCandidateJSON,reviewFootballCandidates,exportFootballReview} from './football-import-core.mjs';
import {footballProgress} from './football-core.mjs';
import {footballAdminReturn,footballAdminSibling} from './football-history-navigation.mjs';
import {loadFootballBaseline,demoFootballPending,readFootballPending} from './football-history-core.mjs';
const $=id=>document.getElementById(id),node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
const search=globalThis.location?.search??'';
$('return-football').href=footballAdminReturn(search);
$('history-link').href=footballAdminSibling('history',search);
const states={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
const labels={new:'新增',updated:'更新',unchanged:'未變更'};
const errors={SOURCE_BLOCKED:'來源未授權，只接受本地虛構 demo。',INVALID_DEMO_TEAM:'僅允許明確虛構測試隊名稱。',INVALID_DEMO_ID:'賽事或隊伍識別碼不符合測試格式。',DUPLICATE_CONFLICT:'同一賽事 ID 有不同內容，整批停止。',AMBIGUOUS_FIXTURE:'疑似重複賽事或補賽使用不同 ID，須先人工釐清。',TEAM_ID_CONFLICT:'隊伍 ID 對應不同名稱。',TEAM_NAME_CONFLICT:'同名隊伍對應不同 ID。',STALE_REVISION:'候選版本早於基準。',REVISION_CONFLICT:'相同更新時間內容有衝突。',IDENTITY_CONFLICT:'聯賽、賽季、輪次或主客身份不一致。',STATUS_REGRESSION:'賽事狀態轉移不合法。',TERMINAL_CORRECTION:'已終結賽事修正需另行審核。',STARTED_TIME_CHANGE:'已開賽賽事開賽時間不得改動。',SCORE_REGRESSION:'比分倒退需另行審核。',HALF_TIME_CORRECTION:'半場比分修正或前半場已知進球遺失，需另行審核。',PROGRESS_REGRESSION:'比賽進度倒退或遺失，需另行審核。',INVALID_SEASON:'賽季格式不合法。',SEASON_DATE_MISMATCH:'開賽日期不在示範賽季範圍；須另行釐清。',INVALID_TIME:'已開賽資料的觀測時間早於開賽。',INVALID_PROGRESS:'比賽進度或補時格式不合法。',ROW_LIMIT:'資料筆數超限或候選為空。',SIZE_LIMIT:'資料大小超限。'};
let verified=null;
const transferStatus=(s)=>{$('transfer-status').textContent=s};
const feedback=(s,error=false)=>{$('review-status').textContent=s;$('review-status').classList.toggle('error',error)};
function reset(){verified=null;$('review-confirm').checked=false;$('review-confirm').disabled=true;$('review-export').disabled=true;$('review-transfer').disabled=true;transferStatus('交接須使用目前本機版本基準。');$('review-preview').replaceChildren(node('p','請先驗證候選資料。'));feedback('尚未驗證')}
const fail=e=>feedback(errors[e.message]||'格式或賽事內容不合法；整批停止。',true);
for(const id of ['base-json','candidate-json'])$(id).addEventListener('input',reset);
$('football-sample').addEventListener('click',()=>{const s=demoFootballImport();$('base-json').value=s.baseline;$('candidate-json').value=s.candidate;reset()});
$('local-baseline').addEventListener('click',()=>{reset();try{$('base-json').value=loadFootballBaseline(localStorage);feedback('已載入本機版本基準，請重新驗證候選。')}catch{feedback('本機版本無法核對，未載入基準。',true)}});
$('empty-base').addEventListener('click',()=>{$('base-json').value=footballCandidateJSON([]);reset()});
$('local-example').addEventListener('click',()=>{reset();try{const p=readFootballPending(demoFootballPending(readLocalFootballHistory(localStorage)));$('base-json').value=footballCandidateJSON(p.baseline);$('candidate-json').value=footballCandidateJSON(p.candidate);feedback('已載入目前本機基準的虛構範例。')}catch{feedback('本機基準無法核對或沒有可用範例。',true)}});
function describe(e){return e.date+' '+e.time+'（台灣） · '+states[e.status]+' · '+(footballProgress(e)??'—')+' · 主客 '+(e.homeScore??'—')+' : '+(e.awayScore??'—')+' · 半場 '+(e.halfTime?e.halfTime.home+' : '+e.halfTime.away:'—')}
$('validate').addEventListener('click',()=>{reset();try{
 const base=$('base-json').value,candidate=$('candidate-json').value,r=reviewFootballCandidates(base,candidate),s=r.summary;
 $('review-preview').replaceChildren(node('p','新增 '+s.new+' · 更新 '+s.updated+' · 未變更 '+s.unchanged+' · 保留 '+s.preserved+' · 去重 '+s.duplicates+' · 合計 '+s.total));
 for(const {type,event:e,previous} of r.changes){const d=node('div','');d.className='ed-archive-row';d.append(node('strong',labels[type]+'｜'+e.league+' · '+e.season+' · 第 '+e.round+' 輪'),node('small',e.home+'（主） vs '+e.away+'（客）'),node('small',describe(e)),node('small',e.id+' · '+e.updatedAt));if(previous)d.append(node('small','原資料：'+describe(previous)));$('review-preview').append(d)}
 verified={base,candidate,history:null};$('review-confirm').disabled=false;feedback('整批驗證通過，尚未核准。');
 try{const history=readLocalFootballHistory(localStorage);verified.history=verifyFootballHandoffBaseline(history,base,candidate);transferStatus('已核對本機 V'+history.revisions.length+' 完整版本歷史，可在確認後交接。')}
 catch(e){transferStatus(({BASELINE_MISMATCH:'基準與本機版本不同；請載入本機基準或更新範例，重新驗證。',NO_CHANGE:'沒有可交接的異動。'})[e.message]||'目前不能核對本機版本；仍可手動匯出待審核檔。')}
 }catch(e){fail(e)}});
$('review-confirm').addEventListener('change',()=>{$('review-export').disabled=!verified||!$('review-confirm').checked;$('review-transfer').disabled=!verified?.history||!$('review-confirm').checked});
$('review-export').addEventListener('click',()=>{
 if(!verified||!$('review-confirm').checked)return;
 if(verified.base!==$('base-json').value||verified.candidate!==$('candidate-json').value){reset();feedback('資料已變更，請重新驗證。',true);return}
 try{const data=exportFootballReview(verified.base,verified.candidate,true),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=node('a','');a.href=url;a.download='arena-pulse-football-pending-review.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback('已要求下載待審核檔；未核准、未發布。')}catch(e){reset();fail(e)}
});

$('review-transfer').addEventListener('click',()=>{
 if(!verified?.history||!$('review-confirm').checked)return;
 if(verified.base!==$('base-json').value||verified.candidate!==$('candidate-json').value){reset();feedback('資料已變更，請重新驗證。',true);return}
 try{stageFootballHandoff(sessionStorage,readLocalFootballHistory(localStorage),verified.base,verified.candidate,verified.history,true);globalThis.location.assign(footballAdminSibling('history',search))}
 catch(e){if(e.message==='HANDOFF_STALE'){reset();feedback('驗證後本機完整版本已變更；請重新驗證。',true);return}feedback(({HANDOFF_EXISTS:'已有另一份待審核交接，請先至版本管理處理或清除。',BASELINE_MISMATCH:'基準不符目前版本，請重新載入基準。',NO_CHANGE:'沒有可交接的異動。'})[e.message]||'交接無法儲存；可保留待審核 JSON 手動審核。',true)}
});
