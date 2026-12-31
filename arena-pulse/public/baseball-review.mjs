import {readLocalBaseballHistory,stageBaseballHandoff,verifyBaseballHandoffBaseline,baseballAdminReturn,baseballAdminSibling} from './baseball-integration-core.mjs';
import {loadBaseballBaseline,demoBaseballPending,readBaseballPending} from './baseball-history-core.mjs';
import {demoBaseballImport,demoMlbFixture,convertMlbFixture,baseballCandidateJSON,reviewBaseballCandidates,exportBaseballReview} from './baseball-import-core.mjs';
import {baseballProgress} from './baseball-core.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e};
const states={scheduled:'未開賽',live:'進行中',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'};
const labels={new:'新增',updated:'更新',unchanged:'未變更'};
const errors={SOURCE_BLOCKED:'來源未授權，只接受本地虛構 demo。',INVALID_DEMO_TEAM:'隊伍必須為明確虛構測試隊。',INVALID_DEMO_ID:'賽事或隊伍識別碼不符合測試格式。',DUPLICATE_CONFLICT:'同一賽事 ID 有不同資料。',AMBIGUOUS_GAME:'同聯盟、日期、對戰及場次序號有多個 ID，請先釐清。',AMBIGUOUS_MAKEUP:'可能為補賽，但 ID 不同；須先人工釐清。',TEAM_ID_CONFLICT:'隊伍 ID 對應不同名稱。',TEAM_NAME_CONFLICT:'同名隊伍對應不同 ID。',STALE_REVISION:'候選版本早於基準。',REVISION_CONFLICT:'相同更新時間的內容有衝突。',IDENTITY_CONFLICT:'賽事身份或場次序號不一致。',STATUS_REGRESSION:'賽事狀態轉移不合法。',TERMINAL_CORRECTION:'已終結賽事修正需另行審核。',STARTED_TIME_CHANGE:'已開賽賽事開賽時間不得改動。',SCORE_REGRESSION:'比分倒退需另行審核。',INNING_REGRESSION:'局數或逐局得分倒退需另行審核。',INNING_CORRECTION:'已完成局數修正需另行審核。',INVALID_MLB_LINE:'MLB 逐局得分與總分不相符或資料缺失。',LIVE_PROGRESS_REQUIRED:'進行中賽事須有已知局數及上下半局。',ROW_LIMIT:'資料筆數超限或候選為空。',SIZE_LIMIT:'資料大小超限。'};
let verified=null;
const search=globalThis.location?.search??'';
$('return-baseball').href=baseballAdminReturn(search);
$('history-link').href=baseballAdminSibling('history',search);
const feedback=(s,error=false)=>{$('review-status').textContent=s;$('review-status').classList.toggle('error',error)};
function reset(){verified=null;$('review-confirm').checked=false;$('review-confirm').disabled=true;$('review-export').disabled=true;$('review-transfer').disabled=true;$('review-preview').replaceChildren(node('p','請先驗證候選資料。'));feedback('尚未驗證')}
const fail=e=>feedback(errors[e.message]||'格式或賽事內容不合法；整批停止。',true);
for(const id of ['base-json','candidate-json','mlb-json'])$(id).addEventListener('input',reset);
$('cpbl-sample').addEventListener('click',()=>{const x=demoBaseballImport();$('base-json').value=x.baseline;$('candidate-json').value=x.candidate;$('mlb-json').value='';$('mlb-tools').open=false;reset()});
$('mlb-sample').addEventListener('click',()=>{$('base-json').value=baseballCandidateJSON([]);$('candidate-json').value='';$('mlb-json').value=demoMlbFixture();$('mlb-tools').open=true;reset();feedback('已載入 MLB 虛構樣本，請先轉換。')});
$('convert').addEventListener('click',()=>{reset();try{$('candidate-json').value=convertMlbFixture($('mlb-json').value);feedback('離線轉換完成；請驗證整批候選。')}catch(e){$('candidate-json').value='';fail(e)}});
$('local-baseline').addEventListener('click',()=>{reset();try{$('base-json').value=loadBaseballBaseline(localStorage);feedback('已載入本機版本基準，請重新驗證候選。')}catch{feedback('本機版本無法核對，未載入基準。',true)}});
$('local-example').addEventListener('click',()=>{reset();try{const p=readBaseballPending(demoBaseballPending(readLocalBaseballHistory(localStorage)));$('base-json').value=baseballCandidateJSON(p.baseline);$('candidate-json').value=baseballCandidateJSON(p.candidate);$('mlb-json').value='';$('mlb-tools').open=false;feedback('已載入目前本機基準的虛構範例。')}catch{feedback('本機基準無法核對或沒有可用範例。',true)}});
function describe(e){return e.date+' '+e.time+'（台灣） · '+states[e.status]+' · '+(baseballProgress(e)??'—')+' · '+(e.homeScore??'—')+' : '+(e.awayScore??'—')}
$('validate').addEventListener('click',()=>{reset();try{
 const base=$('base-json').value,candidate=$('candidate-json').value,r=reviewBaseballCandidates(base,candidate),s=r.summary;
 $('review-preview').replaceChildren(node('p','新增 '+s.new+' · 更新 '+s.updated+' · 未變更 '+s.unchanged+' · 保留 '+s.preserved+' · 去重 '+s.duplicates+' · 合計 '+s.total));
 for(const {type,event:e,previous} of r.changes){const d=node('div','');d.className='ed-archive-row';d.append(node('strong',labels[type]+'｜'+e.league+' · 第 '+e.gameNumber+' 場'),node('small',e.home+'（主） vs '+e.away+'（客）'),node('small',describe(e)),node('small',e.id+' · '+e.updatedAt));if(previous)d.append(node('small','原資料：'+describe(previous)));$('review-preview').append(d)}
 if(r.warnings.length){for(const w of r.warnings)$('review-preview').append(node('p','疑似補賽不同 ID：'+w.oldId+' → '+w.newId));fail(Error('AMBIGUOUS_MAKEUP'));return}
 verified={base,candidate,history:null};$('review-confirm').disabled=false;
 try{const h=readLocalBaseballHistory(localStorage);verified.history=verifyBaseballHandoffBaseline(h,base,candidate);feedback('整批驗證通過；已核對本機 V'+h.revisions.length+' 完整歷史，尚未核准。')}catch{feedback('候選格式驗證通過，但基準或本機歷史無法核對；可匯出，不能交接。')}
 }catch(e){fail(e)}});
$('review-confirm').addEventListener('change',()=>{$('review-export').disabled=!verified||!$('review-confirm').checked;$('review-transfer').disabled=!verified?.history||!$('review-confirm').checked});
$('review-export').addEventListener('click',()=>{
 if(!verified||!$('review-confirm').checked)return;
 if(verified.base!==$('base-json').value||verified.candidate!==$('candidate-json').value){reset();feedback('資料已變更，請重新驗證。',true);return}
 try{const data=exportBaseballReview(verified.base,verified.candidate,true),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=node('a','');a.href=url;a.download='arena-pulse-baseball-pending-review.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);feedback('已要求下載待審核檔；未核准、未發布。')}catch(e){reset();fail(e)}
});

$('review-transfer').addEventListener('click',()=>{
 if(!verified?.history||!$('review-confirm').checked)return;
 if(verified.base!==$('base-json').value||verified.candidate!==$('candidate-json').value){reset();return}
 try{stageBaseballHandoff(sessionStorage,readLocalBaseballHistory(localStorage),verified.base,verified.candidate,verified.history,true);globalThis.location.assign(baseballAdminSibling('history',search))}
 catch(e){if(e.message==='HANDOFF_STALE'){reset();feedback('驗證後完整版本已變更，請重新驗證。',true);return}feedback(({HANDOFF_EXISTS:'已有待審核交接，請先至版本管理處理或清除。',BASELINE_MISMATCH:'基準不符本機目前版本，請重新載入基準並驗證。',NO_CHANGE:'沒有可交接的異動。'})[e.message]||'無法交接；可保留待審核 JSON 手動審核。',true)}
});
