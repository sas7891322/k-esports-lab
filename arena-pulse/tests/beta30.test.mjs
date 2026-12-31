import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {selectDemoScenario} from '../public/member-core.mjs';
import {HISTORY_KEY,emptyHistory,demoPending,approvePending,serializeHistory} from '../public/lol-history-core.mjs';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,demoBaseballPending,approveBaseballPending,serializeBaseballHistory} from '../public/baseball-history-core.mjs';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,demoFootballPending,approveFootballPending,serializeFootballHistory} from '../public/football-history-core.mjs';
import {MEMBER_REVIEW_KEY,previewMemberProposal,submitMemberProposal} from '../public/member-management-core.mjs';
import {backupScopes,BACKUP_LIMIT,inspectOperations,makeBackup,parseOperationsBackup,previewOperationsRestore,extractSportBackup} from '../public/operations-core.mjs';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const env=()=>{const l=mem(),s=mem();selectDemoScenario(s,'admin');return {l,s}};
const meta={reviewer:'DEMO30',reason:'虛構測試備份驗證',at:'2026-12-26T05:00:00.000Z'};
const h0=emptyFootballHistory(),h1=approveFootballPending(h0,demoFootballPending(h0),meta,true),h2=approveFootballPending(h1,demoFootballPending(h1),meta,true);
const fill=(l,s)=>{l.setItem(HISTORY_KEY,serializeHistory(approvePending(emptyHistory(),demoPending(emptyHistory()),meta,true)));l.setItem(BASEBALL_HISTORY_KEY,serializeBaseballHistory(approveBaseballPending(emptyBaseballHistory(),demoBaseballPending(emptyBaseballHistory()),meta,true)));l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h1));submitMemberProposal(s,previewMemberProposal(s,'DEMO-M002','grant7','support'),true)};
test('admin only, other roles cannot inspect or export or preview',()=>{
 for(const id of ['guest','free','active','editor','reviewer','entitlementReviewer','entitlementOperator']){const {l,s}=env();selectDemoScenario(s,id);assert.throws(()=>inspectOperations(l,s),/DENIED/);assert.throws(()=>makeBackup(l,s,true),/DENIED/);assert.throws(()=>previewOperationsRestore(l,s,'bad'),/DENIED/)}
});
test('exact four scopes; missing and invalid distinguish; no free-text in displayed summaries',()=>{
 const {l,s}=env();assert.deepEqual(inspectOperations(l,s).map(x=>x.status),['missing','missing','missing','missing']);fill(l,s);const r=inspectOperations(l,s);assert.deepEqual(r.map(x=>x.id),backupScopes);assert.deepEqual(r.map(x=>x.revisions),[1,1,1,1]);assert.ok(r.every(x=>x.status==='valid'));assert.equal(r[3].pending,1);assert.deepEqual(Object.keys(r[0].events[0]),['sequence','type','at']);
 l.setItem(HISTORY_KEY,'bad');const x=inspectOperations(l,s)[0];assert.equal(x.status,'invalid');assert.equal(x.count,null);assert.throws(()=>makeBackup(l,s,true),/INVALID_LOCAL/);
});
test('confirmed backup contains only four validated records, never session identity or unrelated keys',()=>{
 const {l,s}=env();fill(l,s);l.setItem('api-key','not-exported');s.setItem('arena-pulse-football-demo-handoff-v1','not-exported');assert.throws(()=>makeBackup(l,s,false),/CONFIRM_REQUIRED/);
 const raw=makeBackup(l,s,true,meta.at),b=parseOperationsBackup(raw);assert.equal(b.createdAt,meta.at);assert.deepEqual(Object.keys(b.components),backupScopes);assert.doesNotMatch(raw,/not-exported|member-demo-v1|api-key/);assert.equal(l.getItem('api-key'),'not-exported');
});
test('backup rejects inconsistent repeated reads, even valid changed revision',()=>{
 const {l,s}=env();l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h1));const original=l.getItem;let n=0;const read={getItem:k=>k===FOOTBALL_HISTORY_KEY&&++n>1?serializeFootballHistory(h2):original(k)};assert.throws(()=>makeBackup(read,s,true),/STALE_LOCAL/);
});
test('valid backup dry run same, missing-current extend and newer backup exact prefix',()=>{
 const {l,s}=env();fill(l,s);const raw=makeBackup(l,s,true,meta.at);assert.ok(previewOperationsRestore(l,s,raw).components.every(r=>r.result==='same'));
 const empty=env();const p=previewOperationsRestore(empty.l,empty.s,raw);assert.ok(p.components.every(r=>r.result==='extend'));assert.equal(empty.l.getItem(FOOTBALL_HISTORY_KEY),null);assert.equal(empty.s.getItem(MEMBER_REVIEW_KEY),null);
 l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h2));const newer=makeBackup(l,s,true,meta.at);l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h1));assert.equal(previewOperationsRestore(l,s,newer).components[2].result,'extend');
});
test('older, divergent, missing backup, corrupt current blocked distinctly',()=>{
 const {l,s}=env();l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h1));const raw=makeBackup(l,s,true,meta.at);l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h2));assert.equal(previewOperationsRestore(l,s,raw).components[2].result,'older');
 const other=approveFootballPending(h0,demoFootballPending(h0),{...meta,reviewer:'OTHER'},true);l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(other));assert.equal(previewOperationsRestore(l,s,raw).components[2].result,'divergent');
 const empty=env();const blank=makeBackup(empty.l,empty.s,true,meta.at);assert.equal(previewOperationsRestore(l,s,blank).components[2].result,'missingBackup');
 l.setItem(FOOTBALL_HISTORY_KEY,'bad');assert.equal(previewOperationsRestore(l,s,raw).components[2].result,'blocked');assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),'bad');
});
test('malformed, mixed scope, forged sport history, extra object fields and oversize backup rejected',()=>{
 const {l,s}=env();fill(l,s);const raw=makeBackup(l,s,true,meta.at);
 for(const f of [x=>x.version=2,x=>x.createdAt='bad',x=>x.components.secret='x',x=>delete x.components.members,x=>x.components.lol=x.components.football,x=>x.components.football.source='real',x=>x.components.members.events[0].actor='guest',x=>x.extra=true]){const x=JSON.parse(raw);f(x);assert.throws(()=>parseOperationsBackup(JSON.stringify(x)))}
 assert.throws(()=>parseOperationsBackup('bad'));assert.throws(()=>parseOperationsBackup(' '.repeat(BACKUP_LIMIT+1)),/BACKUP_SIZE/);
});
test('individual sport extraction requires confirmation, same/extend only, member restore denied',()=>{
 const {l,s}=env();l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h1));const raw=makeBackup(l,s,true,meta.at);
 assert.throws(()=>extractSportBackup(l,s,raw,'football',false),/CONFIRM_REQUIRED/);assert.equal(extractSportBackup(l,s,raw,'football',true),serializeFootballHistory(h1));assert.throws(()=>extractSportBackup(l,s,raw,'members',true),/INVALID_SCOPE/);
 l.setItem(FOOTBALL_HISTORY_KEY,serializeFootballHistory(h2));assert.throws(()=>extractSportBackup(l,s,raw,'football',true),/RESTORE_BLOCKED/);assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),serializeFootballHistory(h2));
});
test('read-only operations use storage getItem exclusively and no network; noindex',()=>{
 const {l,s}=env();fill(l,s);const ro=x=>({getItem:k=>x.getItem(k),setItem(){throw Error('WRITE')},removeItem(){throw Error('WRITE')}});
 const raw=makeBackup(ro(l),ro(s),true,meta.at);assert.ok(previewOperationsRestore(ro(l),ro(s),raw).components.every(x=>x.result==='same'));
 const html=readFileSync(new URL('../public/operations.html',import.meta.url),'utf8'),js=readFileSync(new URL('../public/operations.mjs',import.meta.url),'utf8');
 assert.match(html,/noindex,nofollow,noarchive/);assert.doesNotMatch(html,/<form|https?:\/\//);assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|\.setItem\(|\.removeItem\(/);
});
const mk=()=>({value:'',textContent:'',hidden:false,disabled:false,checked:false,children:[],handlers:{},classList:{toggle(){}},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},addEventListener(k,f){this.handlers[k]=f}});
test('UI direct entry guest denied; admin overview, no-download preview, corrupt storage disabled',async()=>{
 const {l,s}=env();fill(l,s);selectDemoScenario(s,'guest');const els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};let resume;
 const globals={localStorage:l,sessionStorage:s,document:{getElementById:get,createElement:mk},window:{addEventListener(k,f){resume=f}}};for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{await import('../public/operations.mjs?test');assert.equal(get('operations-content').hidden,true);selectDemoScenario(s,'admin');resume();assert.equal(get('operations-content').hidden,false);assert.equal(get('operations-sports').children.length,4);assert.equal(get('audit-streams').children.length,4);
 const before=l.getItem(FOOTBALL_HISTORY_KEY);get('backup-example').handlers.click();assert.equal(get('restore-plan').children.length,4);assert.equal(get('extract-tools').hidden,false);assert.equal(l.getItem(FOOTBALL_HISTORY_KEY),before);assert.equal(get('backup-download').disabled,true);
 l.setItem(FOOTBALL_HISTORY_KEY,'bad');get('refresh').handlers.click();get('backup-confirm').checked=true;get('backup-confirm').handlers.change();assert.equal(get('backup-download').disabled,true);assert.equal(get('restore-plan').children.length,0);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
