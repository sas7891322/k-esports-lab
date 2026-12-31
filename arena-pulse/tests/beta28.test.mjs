import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {selectDemoScenario,demoCan,DEMO_NOW} from '../public/member-core.mjs';
import {MEMBER_REVIEW_KEY,directory,getMember,memberEntitled,filterMembers,emptyMemberLedger,readMemberLedger,replayMemberLedger,serializeMemberLedger,parseMemberLedger,previewMemberProposal,submitMemberProposal,decideMemberProposal} from '../public/member-management-core.mjs';
const mem=()=>{const map=new Map();return {getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
const admin=()=>{const s=mem();selectDemoScenario(s,'admin');return s};
const request=(s,id='DEMO-M002',action='grant7',reason='support')=>previewMemberProposal(s,id,action,reason);
const submit=(s,id)=>submitMemberProposal(s,request(s,id),true);
const reviewer=s=>selectDemoScenario(s,'entitlementReviewer');
test('fictional directory fixed, search and filters combine, entitlement independent of subscription',()=>{
 assert.equal(directory.length,6);assert.equal(directory.filter(memberEntitled).length,3);
 assert.deepEqual(filterMembers('demo-m002','active','active').map(x=>x.id),['DEMO-M002']);assert.equal(filterMembers('測試會員','suspended','active').length,1);assert.equal(filterMembers('不存在').length,0);
 assert.equal(memberEntitled(getMember('DEMO-M003')),true);assert.equal(memberEntitled(getMember('DEMO-M005')),false);assert.throws(()=>filterMembers('','bad'));assert.throws(()=>filterMembers('x'.repeat(81)));
 assert.throws(()=>{directory[0].until=DEMO_NOW});
});
test('administrator proposal and separate entitlement reviewer; all other roles denied',()=>{
 for(const id of ['guest','free','active','editor','reviewer','suspended']){
  const s=mem();selectDemoScenario(s,id);assert.equal(demoCan(id,'member.inspect'),false);assert.throws(()=>request(s),/DENIED/);assert.throws(()=>decideMemberProposal(s,null,1,'approved',true),/DENIED/);
 }
 const s=admin();assert.equal(demoCan('admin','entitlement.propose'),true);assert.throws(()=>decideMemberProposal(s,null,1,'approved',true),/DENIED/);reviewer(s);assert.equal(demoCan('entitlementReviewer','entitlement.review'),true);assert.throws(()=>request(s),/DENIED/);
 assert.equal(demoCan('entitlementReviewer','article.review'),false);assert.equal(demoCan('entitlementReviewer','article.member','lol'),false);
});
test('proposal preview calculates grant/extend/revoke and never writes; requires confirmation',()=>{
 const s=admin(),p=request(s);assert.equal(p.event.before,'2027-01-26T05:00:00.000Z');assert.equal(p.event.after,'2027-02-02T05:00:00.000Z');
 assert.equal(request(s,'DEMO-M001').event.after,'2027-01-02T05:00:00.000Z');assert.equal(request(s,'DEMO-M004','grant30').event.after,'2027-01-25T05:00:00.000Z');
 assert.equal(request(s,'DEMO-M003','revoke','policy').event.after,DEMO_NOW);
 assert.equal(s.getItem(MEMBER_REVIEW_KEY),null);assert.throws(()=>submitMemberProposal(s,p,false),/CONFIRM_REQUIRED/);assert.equal(s.getItem(MEMBER_REVIEW_KEY),null);
});
test('invalid member, suspended, incompatible action, reason, revoke of expired are rejected',()=>{
 const s=admin();for(const args of [['real-person','grant7','support'],['DEMO-M005','grant7','support'],['DEMO-M004','revoke','policy'],['DEMO-M002','revoke','support'],['DEMO-M002','grant7','policy'],['DEMO-M002','__proto__','support'],['DEMO-M002','grant7','custom']])assert.throws(()=>request(s,...args),/INVALID_PROPOSAL/);
});
test('pending then approved remains unapplied; duplicate and second decision denied; unrelated storage unchanged',()=>{
 const s=admin();s.setItem('arena-pulse-football-demo-history-v1','keep');const p=submit(s);assert.equal(replayMemberLedger(p)[0].status,'pending');assert.throws(()=>request(s),/INVALID_LEDGER/);
 reviewer(s);const raw=readMemberLedger(s).raw;assert.throws(()=>decideMemberProposal(s,raw,1,'approved',false),/CONFIRM_REQUIRED/);const approved=decideMemberProposal(s,raw,1,'approved',true);const r=replayMemberLedger(approved)[0];assert.equal(r.status,'approved');assert.equal(r.reviewer,'entitlementReviewer');assert.equal(r.decisionSequence,2);
 assert.equal(getMember(r.memberId).until,r.before);assert.throws(()=>decideMemberProposal(s,readMemberLedger(s).raw,1,'rejected',true),/INVALID_LEDGER/);selectDemoScenario(s,'admin');assert.throws(()=>request(s),/INVALID_LEDGER/);assert.equal(s.getItem('arena-pulse-football-demo-history-v1'),'keep');
});
test('rejected request can be recreated with append-only event history',()=>{
 const s=admin();submit(s);reviewer(s);decideMemberProposal(s,readMemberLedger(s).raw,1,'rejected',true);selectDemoScenario(s,'admin');const p=submit(s);assert.deepEqual(replayMemberLedger(p).map(r=>[r.sequence,r.status]),[[1,'rejected'],[3,'pending']]);
});
test('stale proposal and decision, edited preview and role switch fail closed',()=>{
 const s=admin(),p=request(s,'DEMO-M001');submit(s,'DEMO-M002');assert.throws(()=>submitMemberProposal(s,p,true),/STALE_LEDGER/);
 const altered=request(s,'DEMO-M001');altered.event.after=DEMO_NOW;assert.throws(()=>submitMemberProposal(s,altered,true),/INVALID_PROPOSAL/);
 const pending=request(s,'DEMO-M001');reviewer(s);assert.throws(()=>submitMemberProposal(s,pending,true),/DENIED/);assert.throws(()=>decideMemberProposal(s,null,1,'approved',true),/STALE_LEDGER/);
});
test('replay rejects fabricated actor, bad sequence, target/baseline, duplicate decision and malformed/outsize ledger',()=>{
 const s=admin();submit(s);reviewer(s);const v=decideMemberProposal(s,readMemberLedger(s).raw,1,'approved',true),raw=serializeMemberLedger(v);assert.deepEqual(parseMemberLedger(raw),v);
 for(const change of [x=>x.events[0].actor='free',x=>x.events[0].after=DEMO_NOW,x=>x.events[0].before=null,x=>x.events[1].actor='admin',x=>x.events[1].proposal=99,x=>x.events[1].sequence=5,x=>x.events[0].extra=true,x=>x.events.push({...x.events[1],sequence:3})]){const x=JSON.parse(raw);change(x);assert.throws(()=>parseMemberLedger(JSON.stringify(x)))}
 assert.throws(()=>parseMemberLedger('bad'));assert.throws(()=>parseMemberLedger(' '.repeat(65537)));assert.throws(()=>serializeMemberLedger({version:1,events:Array(41).fill(v.events[0])}));assert.deepEqual(replayMemberLedger(emptyMemberLedger()),[]);
});
test('corrupt or failed storage never silently overwrite',()=>{
 const s=admin();s.setItem(MEMBER_REVIEW_KEY,'bad');assert.throws(()=>request(s));assert.equal(s.getItem(MEMBER_REVIEW_KEY),'bad');
 const t=admin(),p=request(t);t.setItem=()=>{};assert.throws(()=>submitMemberProposal(t,p,true),/STORAGE_FAILED/);assert.equal(t.getItem(MEMBER_REVIEW_KEY),null);
});
test('no external connection, credentials or actual payment actions; test site noindex',()=>{
 const html=readFileSync(new URL('../public/members.html',import.meta.url),'utf8'),js=readFileSync(new URL('../public/member-management.mjs',import.meta.url),'utf8');
 assert.match(html,/noindex,nofollow,noarchive/);assert.match(html,/核准僅記錄待執行/);assert.doesNotMatch(html,/<form|type="email"|type="password"|https?:\/\//);assert.doesNotMatch(js,/fetch\(|localStorage|XMLHttpRequest|document\.cookie/);
});
const mk=()=>({value:'',textContent:'',hidden:false,disabled:false,checked:false,children:[],handlers:{},classList:{toggle(){}},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},addEventListener(k,f){this.handlers[k]=f},setAttribute(){}});
test('controller role switching, preview confirm, submit, review and unchanged directory',async()=>{
 const s=mem(),els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};let resume;
 for(const id of ['member-status-filter','subscription-filter'])get(id).value='all';get('proposal-action').value='grant7';get('proposal-reason').value='support';get('review-decision').value='approved';
 const globals={sessionStorage:s,document:{getElementById:get,createElement:mk},window:{addEventListener(k,f){resume=f}}};for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{await import('../public/member-management.mjs?test');assert.equal(get('management-content').hidden,true);selectDemoScenario(s,'admin');resume();assert.equal(get('management-content').hidden,false);assert.equal(get('member-list').children.length,6);
 get('member-search').value='DEMO-M002';get('member-search').handlers.input();assert.equal(get('member-list').children.length,1);get('member-list').children[0].handlers.click();assert.equal(get('proposal-tools').hidden,false);
 get('proposal-preview').handlers.click();get('proposal-submit').handlers.click();assert.equal(s.getItem(MEMBER_REVIEW_KEY),null);get('proposal-confirm').checked=true;get('proposal-confirm').handlers.change();get('proposal-submit').handlers.click();assert.equal(replayMemberLedger(readMemberLedger(s).ledger)[0].status,'pending');
 reviewer(s);resume();assert.equal(get('decision-tools').hidden,false);assert.equal(get('proposal-tools').hidden,true);assert.equal(get('decision-submit').disabled,true);
 get('decision-confirm').checked=true;get('decision-confirm').handlers.change();get('decision-submit').handlers.click();assert.equal(replayMemberLedger(readMemberLedger(s).ledger)[0].status,'approved');assert.equal(getMember('DEMO-M002').until,'2027-01-26T05:00:00.000Z');
 selectDemoScenario(s,'guest');resume();assert.equal(get('management-content').hidden,true);assert.equal(get('member-list').children.length,0);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
