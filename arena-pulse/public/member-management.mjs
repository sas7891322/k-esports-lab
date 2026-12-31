import {demoCan,readDemoScenario} from './member-core.mjs';
import {directory,reasonLabels,actionLabels,decisionLabels,getMember,memberEntitled,filterMembers,readMemberLedger,replayMemberState,previewMemberProposal,submitMemberProposal,decideMemberProposal,previewMemberExecution,executeMemberProposal} from './member-management-core.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const line=(label,value)=>{const n=node('div',undefined,'member-line');n.append(node('span',label),node('strong',value));return n};
const date=iso=>iso?new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso))+'（台灣）':'—';
const subs={none:'無訂閱',active:'有效',canceled:'取消續訂',expired:'已到期'};
const errors={DENIED:'此身份無權操作。',CONFIRM_REQUIRED:'請先確認。',INVALID_PROPOSAL:'變更與會員狀態或原因不相符。',INVALID_LEDGER:'已有未結案申請、資料不合法或審核已完成。',STALE_LEDGER:'審核紀錄已變更，請重新預覽。',LEDGER_LIMIT:'紀錄已達上限。',STORAGE_FAILED:'本機儲存無法確認。',INVALID_FILTER:'搜尋條件不合法。'};
let id='guest',selected=null,records=[],rows=[],executions=[],ledger=null,raw=null,proposal=null,reviewPin=null,executePin=null,blocked=true;
const status=(s,error=false)=>{$('management-status').textContent=s;$('management-status').classList.toggle('error',error)};
function invalidateProposal(){proposal=null;$('proposal-diff').replaceChildren();$('proposal-confirm').checked=false;$('proposal-confirm').disabled=true;$('proposal-submit').disabled=true}
function invalidateDecision(){reviewPin=null;$('decision-diff').replaceChildren();$('decision-confirm').checked=false;$('decision-confirm').disabled=true;$('decision-submit').disabled=true}
function invalidateExecution(){executePin=null;$('execute-diff').replaceChildren();$('execute-confirm').checked=false;$('execute-confirm').disabled=true;$('execute-submit').disabled=true}
function clearDisplays(){for(const key of ['member-overview','member-list','member-detail','request-list','ledger-list','review-proposal','execute-proposal','execution-history'])$(key).replaceChildren();$('member-count').textContent='';$('proposal-tools').hidden=true;$('decision-tools').hidden=true;$('execute-tools').hidden=true;invalidateProposal();invalidateDecision();invalidateExecution()}
function load(){
 blocked=true;id='guest';selected=null;clearDisplays();$('management-content').hidden=true;$('management-denied').hidden=false;
 try{const p=readDemoScenario(sessionStorage);if(!p.ok||!demoCan(p.id,'member.inspect'))return;id=p.id;const s=readMemberLedger(sessionStorage);raw=s.raw;ledger=s.ledger;({records,rows,executions}=replayMemberState(ledger));blocked=false;$('management-denied').hidden=true;$('management-content').hidden=false;render();status('目前為虛構會員資料；核准後須獨立執行才生效。')}
 catch{blocked=true;clearDisplays();$('management-content').hidden=true;$('management-denied').hidden=false;status('本機紀錄無法核對，已停止工作區讀寫；未覆蓋原資料。',true)}
}
function fresh(action){if(blocked)throw Error('DENIED');const p=readDemoScenario(sessionStorage);if(!p.ok||p.id!==id||!demoCan(id,action))throw Error('DENIED')}
function diff(e){return [line('會員',e.memberId),line('變更項目',actionLabels[e.action]),line('申請原因',reasonLabels[e.reason]),line('原權益截止',date(e.before)),line('擬議權益截止',date(e.after)),...(e.target?[line('回退目標','修訂 '+e.target)]:[]),line('生效狀態',e.status==='executed'?'已執行（本機）':e.status==='rolledBack'?'已回退（本機）':'尚未執行')]}
function renderList(){
 let list;try{list=filterMembers($('member-search').value,$('member-status-filter').value,$('subscription-filter').value,rows)}catch(e){status(errors[e.message],true);return}
 $('member-count').textContent=list.length+' 位測試會員';
 $('member-list').replaceChildren(...list.map(m=>{const b=node('button',undefined,'member-directory-row');b.type='button';b.setAttribute('aria-pressed',String(m.id===selected));const info=node('span');info.append(node('strong',m.label),node('small',m.id));b.append(info,node('span',m.status==='suspended'?'停權':subs[m.subscription],'member-tag'));b.addEventListener('click',()=>{try{fresh('member.inspect');selected=m.id;invalidateProposal();renderList();renderDetail()}catch(e){load();status(errors[e.message]||'操作停止。',true)}});return b}));
 if(!list.length)$('member-list').append(node('p','沒有符合條件的會員。'));
 if(!list.some(m=>m.id===selected)){selected=null;invalidateProposal();renderDetail()}
}
function renderDetail(){
 const m=rows.find(x=>x.id===selected);$('member-detail').replaceChildren(...(m?[line('名稱',m.label),line('會員代號',m.id),line('帳號狀態',m.status==='active'?'有效':'停權'),line('訂閱狀態',subs[m.subscription]),line('權益截止',date(m.until)),line('權益來源',m.entitlementSource==='manual'?'本機人工權益':'原始訂閱快照'),line('目前限定內容權益',memberEntitled(m)?'有效':'未授權')]:[node('p','請選擇會員。')]));
 $('proposal-tools').hidden=!m||m.status!=='active'||!demoCan(id,'entitlement.propose');
 if(m&&m.status==='suspended')$('member-detail').append(node('p','停權身份不得提出權益變更。','ed-help'));
}
function renderRequests(){
 $('request-list').replaceChildren(...records.slice().reverse().map(r=>{const d=node('article',undefined,'member-card member-spaced');d.append(node('h3','申請 #'+r.sequence+' · '+decisionLabels[r.status]),...diff(r),line('提出／審核／執行',r.actor+' / '+(r.reviewer??'—')+' / '+(r.executor??'—')));return d}));if(!records.length)$('request-list').append(node('p','尚無權益申請。'));
 const pending=records.filter(r=>r.status==='pending');$('decision-tools').hidden=!demoCan(id,'entitlement.review')||!pending.length;
 $('review-proposal').replaceChildren(...pending.map(r=>{const o=node('option','#'+r.sequence+' · '+r.memberId);o.value=String(r.sequence);return o}));
 $('review-proposal').value=pending.length?String(pending[0].sequence):'';invalidateDecision();if(!$('decision-tools').hidden)renderDecision();
 const approved=records.filter(r=>r.status==='approved');$('execute-tools').hidden=!demoCan(id,'entitlement.execute')||!approved.length;
 $('execute-proposal').replaceChildren(...approved.map(r=>{const o=node('option','#'+r.sequence+' · '+r.memberId);o.value=String(r.sequence);return o}));$('execute-proposal').value=approved.length?String(approved[0].sequence):'';invalidateExecution();
 $('execution-history').replaceChildren(...executions.slice().reverse().map(e=>{const d=node('article',undefined,'member-card member-spaced');d.append(node('h3','修訂 '+e.sequence+' · '+actionLabels[e.action]),line('會員',e.memberId),line('原權益',date(e.before.until)+' · '+(e.before.source==='manual'?'人工':'訂閱')),line('新權益',date(e.after.until)+' · '+(e.after.source==='manual'?'人工':'訂閱')));return d}));if(!executions.length)$('execution-history').append(node('p','尚無已執行權益版本。'));
 $('ledger-list').replaceChildren(...ledger.events.slice().reverse().map(e=>line('修訂 '+e.sequence+' · '+(e.type==='propose'?'提交申請':e.type==='decide'?'審核 #'+e.proposal:'執行 #'+e.proposal),e.actor+' · '+(e.type==='propose'?e.memberId:e.type==='decide'?decisionLabels[e.decision]:e.memberId))));if(!ledger.events.length)$('ledger-list').append(node('p','尚無操作紀錄。'));
}
function renderDecision(){invalidateDecision();const r=records.find(r=>r.sequence===Number($('review-proposal').value)&&r.status==='pending');const decision=$('review-decision').value;if(!r||!['approved','rejected'].includes(decision))return;reviewPin={raw,sequence:r.sequence,decision};$('decision-diff').replaceChildren(...diff(r),line('審核結果',decisionLabels[decision]));$('decision-confirm').disabled=false}
function render(){
 const counts=[['虛構會員',rows.length],['有效權益',rows.filter(memberEntitled).length],['待審核',records.filter(r=>r.status==='pending').length],['核准未執行',records.filter(r=>r.status==='approved').length]];
 $('member-overview').replaceChildren(...counts.map(([l,v])=>{const d=node('div',undefined,'member-metric');d.append(node('span',l),node('strong',String(v)));return d}));renderList();renderDetail();renderRequests()
}
function failAction(e){load();status(errors[e.message]||'本機操作失敗，未確認保存。',true)}
for(const key of ['member-search','member-status-filter','subscription-filter'])$(key).addEventListener(key==='member-search'?'input':'change',()=>{try{fresh('member.inspect');renderList()}catch(e){failAction(e)}});
for(const key of ['proposal-action','proposal-reason'])$(key).addEventListener('change',invalidateProposal);
$('proposal-preview').addEventListener('click',()=>{invalidateProposal();try{fresh('entitlement.propose');proposal=previewMemberProposal(sessionStorage,selected,$('proposal-action').value,$('proposal-reason').value);$('proposal-diff').replaceChildren(...diff(proposal.event));$('proposal-confirm').disabled=false;status('已預覽，尚未提交。')}catch(e){status(errors[e.message]||'無法預覽。',true)}});
$('proposal-confirm').addEventListener('change',()=>{$('proposal-submit').disabled=!proposal||!$('proposal-confirm').checked});
$('proposal-submit').addEventListener('click',()=>{if(!proposal||!$('proposal-confirm').checked)return;try{fresh('entitlement.propose');if(proposal.event.memberId!==selected||proposal.event.action!==$('proposal-action').value||proposal.event.reason!==$('proposal-reason').value)throw Error('INVALID_PROPOSAL');submitMemberProposal(sessionStorage,proposal,true);load();status('已提交待審核申請；未變更會員權益。')}catch(e){failAction(e)}});
for(const key of ['review-proposal','review-decision'])$(key).addEventListener('change',renderDecision);
$('decision-confirm').addEventListener('change',()=>{$('decision-submit').disabled=!reviewPin||!$('decision-confirm').checked});
$('decision-submit').addEventListener('click',()=>{if(!reviewPin||!$('decision-confirm').checked)return;try{fresh('entitlement.review');if(reviewPin.sequence!==Number($('review-proposal').value)||reviewPin.decision!==$('review-decision').value)throw Error('INVALID_LEDGER');decideMemberProposal(sessionStorage,reviewPin.raw,reviewPin.sequence,reviewPin.decision,true);load();status('已保存審核結果；未執行權益變更。')}catch(e){failAction(e)}});
$('execute-proposal').addEventListener('change',invalidateExecution);
$('execute-preview').addEventListener('click',()=>{invalidateExecution();try{fresh('entitlement.execute');executePin=previewMemberExecution(sessionStorage,Number($('execute-proposal').value));const e=executePin.event;$('execute-diff').replaceChildren(line('會員',e.memberId),line('原權益截止',date(e.before)),line('新權益截止',date(e.after)),line('原／新來源',(e.beforeSource==='manual'?'人工':'訂閱')+' / '+(e.afterSource==='manual'?'人工':'訂閱')));$('execute-confirm').disabled=false;status('已預覽核准申請，尚未執行。')}catch(e){status(errors[e.message]||'無法預覽執行。',true)}});
$('execute-confirm').addEventListener('change',()=>{$('execute-submit').disabled=!executePin||!$('execute-confirm').checked});
$('execute-submit').addEventListener('click',()=>{if(!executePin||!$('execute-confirm').checked)return;try{fresh('entitlement.execute');if(executePin.event.proposal!==Number($('execute-proposal').value))throw Error('INVALID_LEDGER');executeMemberProposal(sessionStorage,executePin,true);load();status('已執行本機虛構權益版本；原訂閱、金流與正式資料未變更。')}catch(e){failAction(e)}});
window.addEventListener('pageshow',load);load();
