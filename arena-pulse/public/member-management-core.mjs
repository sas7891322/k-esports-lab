// Beta 29 — fictional entitlement projection, append-only review/execute/rollback ledger.
import {DEMO_NOW,demoCan,readDemoScenario} from './member-core.mjs';
export const MEMBER_REVIEW_KEY='arena-pulse-member-review-demo-v1';
const freeze=Object.freeze, fail=code=>{throw Error(code)}, exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const row=(id,label,status,subscription,until)=>freeze({id,label,status,subscription,until});
export const directory=freeze([
 row('DEMO-M001','測試會員 01','active','none',null),
 row('DEMO-M002','測試會員 02','active','active','2027-01-26T05:00:00.000Z'),
 row('DEMO-M003','測試會員 03','active','canceled','2027-01-12T05:00:00.000Z'),
 row('DEMO-M004','測試會員 04','active','expired','2026-12-25T05:00:00.000Z'),
 row('DEMO-M005','測試會員 05','suspended','active','2027-01-26T05:00:00.000Z'),
 row('DEMO-M006','測試會員 06','active','active','2026-12-28T05:00:00.000Z')
]);
export const reasonLabels=freeze({support:'客服測試補償',correction:'權益資料校正測試',policy:'權益終止流程測試'});
export const actionLabels=freeze({grant7:'授予／延長 7 日測試權益',grant30:'授予／延長 30 日測試權益',revoke:'終止測試權益',rollback:'回退最近一次執行'});
export const decisionLabels=freeze({approved:'已核准（未執行）',rejected:'已退回',pending:'待審核',executed:'已執行（本機）',rolledBack:'已回退（本機）'});
export const getMember=id=>directory.find(m=>m.id===id)??null;
export const memberEntitled=m=>!!m&&m.status==='active'&&(m.entitlementSource==='manual'||['active','canceled'].includes(m.subscription))&&Date.parse(m.until)>Date.parse(DEMO_NOW);
export function filterMembers(query='',status='all',subscription='all',rows=directory){
 if(typeof query!=='string'||query.length>80||!['all','active','suspended'].includes(status)||!['all','none','active','canceled','expired'].includes(subscription))fail('INVALID_FILTER');
 const q=query.trim().toLowerCase();return rows.filter(m=>(status==='all'||m.status===status)&&(subscription==='all'||m.subscription===subscription)&&(!q||[m.id,m.label].some(s=>s.toLowerCase().includes(q))));
}
export const emptyMemberLedger=()=>({version:1,events:[]});
const max=40,limit=64*1024;
const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k);
const initialRows=()=>directory.map(m=>({...m,entitlementSource:'subscription'}));
const stateOf=m=>({until:m.until,source:m.entitlementSource});
const sameState=(a,b)=>a.until===b.until&&a.source===b.source;
const latestFor=(executions,id)=>executions.filter(x=>x.memberId===id).at(-1);
function proposalFor(rows,executions,memberId,action,reason){
 const m=rows.find(m=>m.id===memberId);if(!m||m.status!=='active'||!own(actionLabels,action)||!own(reasonLabels,reason))fail('INVALID_PROPOSAL');
 if(action==='rollback'){
  const last=latestFor(executions,memberId);
  if(reason!=='correction'||!last||last.action==='rollback'||!sameState(stateOf(m),last.after))fail('INVALID_PROPOSAL');
  return {memberId,action,reason,before:m.until,after:last.before.until,target:last.sequence};
 }
 const entitled=memberEntitled(m);
 if(action==='revoke'&&(!entitled||reason==='support'))fail('INVALID_PROPOSAL');
 if(action!=='revoke'&&reason==='policy')fail('INVALID_PROPOSAL');
 const until=action==='revoke'?DEMO_NOW:new Date((entitled?Date.parse(m.until):Date.parse(DEMO_NOW))+(action==='grant7'?7:30)*86400000).toISOString();
 return {memberId,action,reason,before:m.until,after:until};
}
function executionFor(state,actor,proposal,sequence){
 const r=state.records.find(x=>x.sequence===proposal);
 if(!r||r.status!=='approved'||!demoCan(actor,'entitlement.execute')||actor===r.actor||actor===r.reviewer)fail('INVALID_LEDGER');
 const m=state.rows.find(x=>x.id===r.memberId);
 const p=proposalFor(state.rows,state.executions,r.memberId,r.action,r.reason);
 if(!m||p.before!==r.before||p.after!==r.after||p.target!==r.target)fail('INVALID_LEDGER');
 const before=stateOf(m),after=r.action==='rollback'?latestFor(state.executions,r.memberId).before:{until:r.after,source:'manual'};
 if(sameState(before,after))fail('INVALID_LEDGER');
 return {sequence,type:'execute',actor,proposal,memberId:r.memberId,before:before.until,beforeSource:before.source,after:after.until,afterSource:after.source};
}
function applyEvent(state,e,index){
 const {records,rows,executions}=state;
 if(e?.type==='propose'){
  const keys=['sequence','type','actor','memberId','action','reason','before','after'];
  if(e.action==='rollback')keys.push('target');
  if(!exact(e,keys)||e.sequence!==index+1||!demoCan(e.actor,'entitlement.propose'))fail('INVALID_LEDGER');
  const p=proposalFor(rows,executions,e.memberId,e.action,e.reason);if(e.before!==p.before||e.after!==p.after||e.target!==p.target||records.some(r=>r.memberId===e.memberId&&['pending','approved'].includes(r.status)))fail('INVALID_LEDGER');
  records.push({...e,status:'pending',reviewer:null,decisionSequence:null});
 }else if(e?.type==='decide'){
  if(!exact(e,['sequence','type','actor','proposal','decision'])||e.sequence!==index+1||!demoCan(e.actor,'entitlement.review')||!['approved','rejected'].includes(e.decision)||!Number.isInteger(e.proposal))fail('INVALID_LEDGER');
  const r=records.find(r=>r.sequence===e.proposal);if(!r||r.status!=='pending'||r.actor===e.actor)fail('INVALID_LEDGER');
  r.status=e.decision;r.reviewer=e.actor;r.decisionSequence=e.sequence;
 }else if(e?.type==='execute'){
  const expected=executionFor(state,e.actor,e.proposal,index+1);
  if(!exact(e,Object.keys(expected))||Object.keys(expected).some(k=>e[k]!==expected[k]))fail('INVALID_LEDGER');
  const r=records.find(r=>r.sequence===e.proposal),m=rows.find(x=>x.id===e.memberId);
  const previous=latestFor(executions,e.memberId);
  if(r.action==='rollback')records.find(x=>x.sequence===previous.proposal).status='rolledBack';
  m.until=e.after;m.entitlementSource=e.afterSource;
  r.status='executed';r.executionSequence=e.sequence;r.executor=e.actor;
  executions.push({sequence:e.sequence,proposal:e.proposal,memberId:e.memberId,action:r.action,before:{until:e.before,source:e.beforeSource},after:{until:e.after,source:e.afterSource}});
 }else fail('INVALID_LEDGER');
}
export function replayMemberState(ledger){
 if(!exact(ledger,['version','events'])||ledger.version!==1||!Array.isArray(ledger.events)||ledger.events.length>max)fail('INVALID_LEDGER');
 const state={records:[],rows:initialRows(),executions:[]};
 for(let i=0;i<ledger.events.length;i++)applyEvent(state,ledger.events[i],i);
 return state;
}
export const replayMemberLedger=ledger=>replayMemberState(ledger).records;
export function serializeMemberLedger(ledger){
 replayMemberLedger(ledger);const raw=JSON.stringify(ledger);if(new TextEncoder().encode(raw).length>limit)fail('LEDGER_LIMIT');return raw;
}
export function parseMemberLedger(raw){if(typeof raw!=='string'||new TextEncoder().encode(raw).length>limit)fail('LEDGER_LIMIT');let x;try{x=JSON.parse(raw)}catch{fail('INVALID_LEDGER')}replayMemberLedger(x);return x}
export function readMemberLedger(storage){const raw=storage.getItem(MEMBER_REVIEW_KEY);return {raw,ledger:raw===null?emptyMemberLedger():parseMemberLedger(raw)}}
function authorized(storage,action){const r=readDemoScenario(storage);if(!r.ok||!demoCan(r.id,action))fail('DENIED');return r.id}
export function previewMemberProposal(storage,memberId,action,reason){
 const actor=authorized(storage,'entitlement.propose'),{raw,ledger}=readMemberLedger(storage),state=replayMemberState(ledger),p=proposalFor(state.rows,state.executions,memberId,action,reason);
 const reserve=state.records.reduce((n,r)=>n+(r.status==='pending'?2:r.status==='approved'?1:0),0);
 if(ledger.events.length+reserve+3>max)fail('LEDGER_LIMIT');
 const event={sequence:ledger.events.length+1,type:'propose',actor,...p};serializeMemberLedger({version:1,events:[...ledger.events,event]});return {raw,event};
}
function append(storage,expected,event){
 const {raw,ledger}=readMemberLedger(storage);if(raw!==expected)fail('STALE_LEDGER');
 const next={version:1,events:[...ledger.events,event]},value=serializeMemberLedger(next);
 if(storage.getItem(MEMBER_REVIEW_KEY)!==expected)fail('STALE_LEDGER');
 storage.setItem(MEMBER_REVIEW_KEY,value);if(storage.getItem(MEMBER_REVIEW_KEY)!==value)fail('STORAGE_FAILED');return next;
}
export function submitMemberProposal(storage,preview,confirmed){
 if(confirmed!==true)fail('CONFIRM_REQUIRED');if(!exact(preview,['raw','event']))fail('INVALID_PROPOSAL');
 const e=preview.event;if(!e)fail('INVALID_PROPOSAL');const verified=previewMemberProposal(storage,e.memberId,e.action,e.reason);
 if(verified.raw!==preview.raw)fail('STALE_LEDGER');if(JSON.stringify(verified.event)!==JSON.stringify(e))fail('INVALID_PROPOSAL');
 return append(storage,verified.raw,verified.event);
}
export function decideMemberProposal(storage,expected,proposal,decision,confirmed){
 if(confirmed!==true)fail('CONFIRM_REQUIRED');const actor=authorized(storage,'entitlement.review'),{raw,ledger}=readMemberLedger(storage);
 if(raw!==expected)fail('STALE_LEDGER');
 const e={sequence:ledger.events.length+1,type:'decide',actor,proposal,decision};return append(storage,expected,e);
}

export function previewMemberExecution(storage,proposal){
 const actor=authorized(storage,'entitlement.execute'),{raw,ledger}=readMemberLedger(storage);
 const event=executionFor(replayMemberState(ledger),actor,proposal,ledger.events.length+1);
 serializeMemberLedger({version:1,events:[...ledger.events,event]});return {raw,event};
}
export function executeMemberProposal(storage,preview,confirmed){
 if(confirmed!==true)fail('CONFIRM_REQUIRED');
 if(!exact(preview,['raw','event'])||!preview.event)fail('INVALID_LEDGER');
 const verified=previewMemberExecution(storage,preview.event.proposal);
 if(verified.raw!==preview.raw)fail('STALE_LEDGER');
 if(!exact(preview.event,Object.keys(verified.event))||Object.keys(verified.event).some(k=>verified.event[k]!==preview.event[k]))fail('INVALID_LEDGER');
 return append(storage,verified.raw,verified.event);
}
const scenarioMembers=freeze({free:'DEMO-M001',active:'DEMO-M002',canceled:'DEMO-M003',expired:'DEMO-M004',suspended:'DEMO-M005',nearExpiry:'DEMO-M006'});
export function readScenarioEntitlement(storage,id){
 if(!own(scenarioMembers,id))return {member:null,entitled:false,ok:true};
 try{
  const {ledger}=readMemberLedger(storage),m=replayMemberState(ledger).rows.find(x=>x.id===scenarioMembers[id]);
  return {member:m,entitled:memberEntitled(m),ok:true};
 }catch{return {member:null,entitled:false,ok:false}}
}
