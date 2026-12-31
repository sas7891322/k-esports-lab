import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {selectDemoScenario,demoCan,DEMO_NOW,sportScopes} from '../public/member-core.mjs';
import {MEMBER_REVIEW_KEY,directory,getMember,memberEntitled,readMemberLedger,replayMemberState,replayMemberLedger,serializeMemberLedger,parseMemberLedger,previewMemberProposal,submitMemberProposal,decideMemberProposal,previewMemberExecution,executeMemberProposal,readScenarioEntitlement} from '../public/member-management-core.mjs';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const role=(s,id)=>selectDemoScenario(s,id);
const state=s=>replayMemberState(readMemberLedger(s).ledger);
const row=(s,id)=>state(s).rows.find(x=>x.id===id);
const approve=(s,id='DEMO-M002',action='grant7',reason='support')=>{
 role(s,'admin');const p=previewMemberProposal(s,id,action,reason);submitMemberProposal(s,p,true);role(s,'entitlementReviewer');decideMemberProposal(s,readMemberLedger(s).raw,p.event.sequence,'approved',true);return p.event.sequence;
};
const apply=(s,id,action,reason)=>{const p=approve(s,id,action,reason);role(s,'entitlementOperator');executeMemberProposal(s,previewMemberExecution(s,p),true);return p};
test('Beta28 ledger remains valid: approval does not affect projection, three-way roles distinct',()=>{
 const s=mem(),id=approve(s);assert.equal(row(s,'DEMO-M002').until,'2027-01-26T05:00:00.000Z');assert.equal(state(s).records[0].status,'approved');assert.equal(state(s).executions.length,0);
 for(const r of ['admin','entitlementReviewer','reviewer','active','guest']){role(s,r);assert.throws(()=>previewMemberExecution(s,id),/DENIED/)}
 role(s,'entitlementOperator');assert.equal(demoCan('entitlementOperator','member.inspect'),true);assert.throws(()=>previewMemberProposal(s,'DEMO-M002','grant7','support'),/DENIED/);assert.throws(()=>decideMemberProposal(s,readMemberLedger(s).raw,id,'approved',true),/DENIED/);
});
test('execution preview requires confirmation, changes only projected entitlement with version',()=>{
 const s=mem(),id=approve(s);role(s,'entitlementOperator');const p=previewMemberExecution(s,id);assert.equal(p.event.before,'2027-01-26T05:00:00.000Z');assert.equal(p.event.after,'2027-02-02T05:00:00.000Z');assert.throws(()=>executeMemberProposal(s,p,false),/CONFIRM_REQUIRED/);
 assert.equal(row(s,'DEMO-M002').until,p.event.before);executeMemberProposal(s,p,true);assert.equal(row(s,'DEMO-M002').until,p.event.after);assert.equal(row(s,'DEMO-M002').subscription,'active');assert.equal(getMember('DEMO-M002').until,p.event.before);assert.equal(state(s).records[0].status,'executed');assert.equal(state(s).executions[0].sequence,3);
 assert.throws(()=>executeMemberProposal(s,p,true));assert.throws(()=>previewMemberExecution(s,id));
});
test('free/expired grant, canceled extension and revocation separate entitlement from subscription',()=>{
 const s=mem();apply(s,'DEMO-M001');assert.equal(row(s,'DEMO-M001').subscription,'none');assert.equal(memberEntitled(row(s,'DEMO-M001')),true);
 apply(s,'DEMO-M004');assert.equal(row(s,'DEMO-M004').subscription,'expired');assert.equal(memberEntitled(row(s,'DEMO-M004')),true);
 apply(s,'DEMO-M003');assert.equal(row(s,'DEMO-M003').subscription,'canceled');assert.equal(row(s,'DEMO-M003').until,'2027-01-19T05:00:00.000Z');
 apply(s,'DEMO-M003','revoke','policy');assert.equal(row(s,'DEMO-M003').until,DEMO_NOW);assert.equal(row(s,'DEMO-M003').subscription,'canceled');assert.equal(memberEntitled(row(s,'DEMO-M003')),false);
 role(s,'admin');assert.throws(()=>previewMemberProposal(s,'DEMO-M005','grant7','support'));
});
test('rollback itself requires proposal and review; restores exact prior source and date',()=>{
 const s=mem();apply(s,'DEMO-M001');role(s,'admin');const p=previewMemberProposal(s,'DEMO-M001','rollback','correction');assert.equal(p.event.target,3);assert.equal(p.event.after,null);submitMemberProposal(s,p,true);assert.equal(memberEntitled(row(s,'DEMO-M001')),true);
 role(s,'entitlementOperator');assert.throws(()=>previewMemberExecution(s,p.event.sequence));role(s,'entitlementReviewer');decideMemberProposal(s,readMemberLedger(s).raw,p.event.sequence,'approved',true);
 role(s,'entitlementOperator');executeMemberProposal(s,previewMemberExecution(s,p.event.sequence),true);assert.equal(row(s,'DEMO-M001').until,null);assert.equal(row(s,'DEMO-M001').entitlementSource,'subscription');assert.equal(memberEntitled(row(s,'DEMO-M001')),false);assert.deepEqual(state(s).records.map(r=>r.status),['rolledBack','executed']);assert.equal(state(s).executions.length,2);
 role(s,'admin');assert.throws(()=>previewMemberProposal(s,'DEMO-M001','rollback','correction'),/INVALID_PROPOSAL/);
});
test('latest execution rollback keeps previous manual grant, stale and wrong rollback target refused',()=>{
 const s=mem();apply(s,'DEMO-M002');apply(s,'DEMO-M002');assert.equal(row(s,'DEMO-M002').until,'2027-02-09T05:00:00.000Z');role(s,'admin');
 const p=previewMemberProposal(s,'DEMO-M002','rollback','correction');assert.equal(p.event.target,6);assert.equal(p.event.after,'2027-02-02T05:00:00.000Z');const edited=structuredClone(p);edited.event.target=3;assert.throws(()=>submitMemberProposal(s,edited,true));
 submitMemberProposal(s,p,true);role(s,'entitlementReviewer');decideMemberProposal(s,readMemberLedger(s).raw,p.event.sequence,'approved',true);role(s,'entitlementOperator');executeMemberProposal(s,previewMemberExecution(s,p.event.sequence),true);assert.equal(row(s,'DEMO-M002').entitlementSource,'manual');assert.equal(row(s,'DEMO-M002').until,'2027-02-02T05:00:00.000Z');
});
test('execution stale after other-member event, altered preview and role switch rejected',()=>{
 const s=mem(),a=approve(s);role(s,'entitlementOperator');const p=previewMemberExecution(s,a);const b=approve(s,'DEMO-M001');role(s,'entitlementOperator');assert.throws(()=>executeMemberProposal(s,p,true),/STALE_LEDGER/);
 const changed=previewMemberExecution(s,b);changed.event.after=DEMO_NOW;assert.throws(()=>executeMemberProposal(s,changed,true),/INVALID_LEDGER/);
 const q=previewMemberExecution(s,b);role(s,'admin');assert.throws(()=>executeMemberProposal(s,q,true),/DENIED/);
});
test('ledger replay rejects forged executor, wrong member/source, target, repeated execution',()=>{
 const s=mem();apply(s,'DEMO-M002');apply(s,'DEMO-M002','rollback','correction');const raw=readMemberLedger(s).raw;
 assert.deepEqual(parseMemberLedger(raw),readMemberLedger(s).ledger);
 for(const f of [x=>x.events[2].actor='admin',x=>x.events[2].afterSource='subscription',x=>x.events[2].memberId='DEMO-M001',x=>x.events[3].target=1,x=>x.events[5].before=DEMO_NOW,x=>x.events.push({...x.events[5],sequence:7})]){const x=JSON.parse(raw);f(x);assert.throws(()=>parseMemberLedger(JSON.stringify(x)))}
 assert.throws(()=>serializeMemberLedger({version:1,events:Array(1)}));
});
test('account projection matches six directory rows, corrupt ledger denies, staff not entitled',()=>{
 const s=mem();for(const [id,m] of [['free','DEMO-M001'],['active','DEMO-M002'],['canceled','DEMO-M003'],['expired','DEMO-M004'],['suspended','DEMO-M005'],['nearExpiry','DEMO-M006']]){const p=readScenarioEntitlement(s,id);assert.equal(p.member.id,m);assert.equal(p.entitled,memberEntitled(row(s,m)))}
 apply(s,'DEMO-M001');assert.equal(readScenarioEntitlement(s,'free').entitled,true);assert.equal(readScenarioEntitlement(s,'free').member.until,row(s,'DEMO-M001').until);
 for(const id of ['admin','entitlementReviewer','entitlementOperator','guest'])assert.equal(readScenarioEntitlement(s,id).entitled,false);
 s.setItem(MEMBER_REVIEW_KEY,'bad');assert.deepEqual(readScenarioEntitlement(s,'active'),{member:null,entitled:false,ok:false});
});
test('storage error fail closed, no overwrite or unrelated storage, approvals remain pending execution',()=>{
 const s=mem();s.setItem('arena-pulse-football-demo-history-v1','keep');const a=approve(s);role(s,'entitlementOperator');const p=previewMemberExecution(s,a);s.setItem=()=>{};assert.throws(()=>executeMemberProposal(s,p,true),/STORAGE_FAILED/);assert.equal(state(s).records[0].status,'approved');assert.equal(s.getItem('arena-pulse-football-demo-history-v1'),'keep');
});
test('reserve enough ledger events for outstanding review and execution',()=>{
 const s=mem();for(let i=0;i<19;i++){role(s,'admin');const p=previewMemberProposal(s,'DEMO-M001','grant7','support');submitMemberProposal(s,p,true);role(s,'entitlementReviewer');decideMemberProposal(s,readMemberLedger(s).raw,p.event.sequence,'rejected',true)}
 role(s,'admin');assert.throws(()=>previewMemberProposal(s,'DEMO-M001','grant7','support'),/LEDGER_LIMIT/);
});
const mk=()=>({value:'',textContent:'',hidden:false,disabled:false,checked:false,children:[],handlers:{},classList:{toggle(){}},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},addEventListener(k,f){this.handlers[k]=f},setAttribute(){}});
test('operator UI preview then confirmation, reread projected account in all four sports',async()=>{
 const s=mem(),a=approve(s),els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};let resume;
 for(const id of ['member-status-filter','subscription-filter'])get(id).value='all';get('review-decision').value='approved';
 const globals={sessionStorage:s,document:{getElementById:get,createElement:mk,body:{dataset:{memberPage:'account'}}},window:{addEventListener(k,f){resume=f}}};for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{role(s,'entitlementOperator');await import('../public/member-management.mjs?beta29');assert.equal(get('execute-tools').hidden,false);assert.equal(get('execute-proposal').value,String(a));get('execute-preview').handlers.click();get('execute-submit').handlers.click();assert.equal(state(s).records[0].status,'approved');get('execute-confirm').checked=true;get('execute-confirm').handlers.change();get('execute-submit').handlers.click();assert.equal(state(s).records[0].status,'executed');assert.equal(get('execution-history').children.length,1);
 role(s,'active');await import('../public/member.mjs?beta29');assert.equal(get('sport-access').children.length,sportScopes.length);assert.ok(get('member-summary').children.some(x=>x.children.some(n=>n.textContent.includes('2027年2月2日'))));
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
