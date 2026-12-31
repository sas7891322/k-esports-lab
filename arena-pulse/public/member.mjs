import {scenarios,DEMO_NOW,readDemoScenario,selectDemoScenario,demoCan,sportScopes} from './member-core.mjs';
import {readScenarioEntitlement} from './member-management-core.mjs';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const sports={basketball:'籃球｜NBA',baseball:'棒球｜MLB・CPBL',football:'足球｜五大聯賽',lol:'英雄聯盟｜職業賽事'};
const roles={guest:'訪客',member:'會員',editor:'內容編輯',reviewer:'內容審核',admin:'管理員',entitlementReviewer:'權益審核員',entitlementOperator:'權益執行員'};
const subs={none:'無訂閱',active:'有效（虛構）',canceled:'取消續訂（虛構）',expired:'已到期（虛構）'};
const page=document.body.dataset.memberPage;
let id='guest',storageOk=true;
const status=(message,error=false)=>{const el=$('member-feedback');el.textContent=message;el.classList.toggle('error',error)};
const read=()=>{try{const r=readDemoScenario(sessionStorage);id=r.id;storageOk=r.ok}catch{id='guest';storageOk=false}};
const line=(label,value)=>{const r=node('div',undefined,'member-line');r.append(node('span',label),node('strong',value));return r};
const access=(yes)=>node('span',yes?'可使用':'未授權','member-tag '+(yes?'is-allowed':'is-denied'));
const link=(text,href)=>{const a=node('a',text,'back');a.href=href;return a};
function card(title,description,href){const d=node('article',undefined,'member-card');d.append(node('h3',title),node('p',description));if(href)d.append(link('開啟離線工作區 ›',href));return d}
const taipei=iso=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'}).format(new Date(iso));
function accountEntitlement(){try{return readScenarioEntitlement(sessionStorage,id)}catch{return {member:null,entitled:false,ok:false}}}
function renderAccount(){
 const p=scenarios[id],state=accountEntitlement(),ent=state.entitled,m=state.member;$('scenario').value=id;
 $('member-summary').replaceChildren(line('目前身份',p.label),line('帳號狀態',p.status==='suspended'?'停權':p.status==='active'?'有效（示範）':'未登入'),line('管理角色',roles[p.role]),line('訂閱狀態',subs[p.subscription]),line('權益截止',!state.ok?'無法核對':m?.until?taipei(m.until)+'（台灣）':'—'),line('權益來源',!state.ok?'無法核對':m?.entitlementSource==='manual'?'本機人工權益':m?'原始訂閱快照':'—'),line('固定測試時間',taipei(DEMO_NOW)+'（台灣）'));
 $('entitlements').replaceChildren(line('公開賽程、比分與績效','所有訪客'),line('個人會員中心',demoCan(id,'account.view')?'可使用':'未授權'),line('會員限定內容',ent?'有效':state.ok?'未授權':'無法核對'),line('管理後台',demoCan(id,'admin.view')?'可使用':'未授權'));
 $('sport-access').replaceChildren(...sportScopes.map(s=>{const d=card(sports[s],'公開資訊保持可瀏覽。');const r=node('div',undefined,'member-line');r.append(node('span','限定內容權益'),access(ent));d.append(r,link('查看賽事 ›','/#'+s));return d}));
}
function renderAdmin(){
 $('admin-identity').textContent=scenarios[id].label;
 const can=demoCan(id,'admin.view');$('admin-denied').hidden=can;$('admin-content').hidden=!can;$('member-admin-entry').hidden=!demoCan(id,'member.inspect');$('operations-entry').hidden=!demoCan(id,'system.inspect');
 $('admin-actions').replaceChildren();$('admin-sports').replaceChildren();
 if(!can)return;
 const actions=$('admin-actions');
 if(demoCan(id,'article.draft')||demoCan(id,'article.review')||demoCan(id,'system.inspect'))actions.append(card('統一分析發布中心','四大專區資料狀態、跨專區稿件交接、各運動獨立績效。','/unified-publication.html'));
 if(demoCan(id,'article.draft'))actions.append(card('文章草稿','整理獨立分析中心稿件；不公開發布。','/editor.html'),card('批次文章交接','候選資料預覽及待審核匯出。','/handoff.html'));
 if(demoCan(id,'article.review'))actions.append(card('文章及結算審核','規劃獨立審核角色；本版不執行伺服器發布與結算。'));
 if(demoCan(id,'article.draft')||demoCan(id,'article.review')||demoCan(id,'system.inspect'))actions.append(card('足球分析發布中心',demoCan(id,'article.draft')?'分析中心稿件與賽事交接。':demoCan(id,'article.review')?'真實賽果、稿件及發布證明候選審核。':'只讀檢視文章、賽果及績效狀態。','/football-publication.html'));
 for(const [s,review,history] of [['baseball','/baseball-review.html','/baseball-history.html'],['football','/football-review.html','/football-history.html'],['lol','/lol-review.html','/lol-history.html']])if(demoCan(id,'fixture.review',s)){const d=card(sports[s],'僅核對虛構候選與本機版本。',review);d.append(link('本機版本管理 ›',history));actions.append(d)}
 if(demoCan(id,'fixture.review','basketball'))actions.append(card('NBA 賽事及結算','現有已驗證快照與審核腳本保留；不觸發同步或正式結算。'));
 if(demoCan(id,'member.inspect')&&demoCan(id,'entitlement.propose'))actions.append(card('會員與權益','虛構會員清單及權益變更申請；不修改實際權益。'),card('角色管理','規劃角色分工；不提供真實角色指派。'));
 if(demoCan(id,'entitlement.execute'))actions.append(card('權益執行','獨立確認核准結果，只執行本機虛構權益。'));
 if(demoCan(id,'entitlement.review'))actions.append(card('權益審核','核對虛構權益申請；不執行變更。'));
 if(demoCan(id,'system.inspect'))actions.append(card('系統與安全','無新增 API、資料庫、正式金流或付費服務。'));
 $('admin-sports').append(...sportScopes.map(s=>card(sports[s],s==='basketball'?'已驗證非即時快照；無新增同步。':s==='football'?'OpenFootball 非即時快照；官方核對版、每日來源檢查。':'虛構賽事；真實來源未介接。')));
}
function render(){if(page==='account')renderAccount();else renderAdmin()}
function change(next){try{selectDemoScenario(sessionStorage,next);read();if(!storageOk||id!==next)throw Error('STORAGE_FAILED');render();status(next==='guest'?'已清除示範身份。':'已套用虛構身份；不代表真實登入。')}catch{try{selectDemoScenario(sessionStorage,'guest')}catch{}id='guest';storageOk=false;render();status('本分頁儲存無法確認，已降級為訪客；請勿視為登入。',true)}}
read();
if(page==='account'){$('scenario').replaceChildren(...Object.entries(scenarios).map(([key,p])=>{const o=node('option',p.label);o.value=key;return o}));$('apply-scenario').addEventListener('click',()=>change($('scenario').value));$('reset-scenario').addEventListener('click',()=>change('guest'))}
render();if(!storageOk)status('本分頁資料無法核對，僅顯示訪客。',true);
window.addEventListener('pageshow',()=>{read();render();if(!storageOk)status('本分頁資料無法核對，僅顯示訪客。',true)});
