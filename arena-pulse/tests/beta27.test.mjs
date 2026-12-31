import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MEMBER_DEMO_KEY,DEMO_NOW,scenarios,validScenario,readDemoScenario,selectDemoScenario,hasDemoEntitlement,demoCan,sportScopes} from '../public/member-core.mjs';
const mem=()=>{const m=new Map();return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('all four sports public schedules scores public analysis performance for all valid scenarios',()=>{
 for(const id of Object.keys(scenarios))for(const s of sportScopes)for(const a of ['schedule.read','score.read','article.public','performance.read'])assert.equal(demoCan(id,a,s),true);
 assert.equal(sportScopes.length,4);assert.equal(demoCan('guest','score.read','cs2'),false);
});
test('member entitlement independent of roles, valid and canceled-until-expiry only',()=>{
 for(const id of Object.keys(scenarios))for(const s of sportScopes)assert.equal(demoCan(id,'article.member',s),['active','canceled','nearExpiry'].includes(id));
 assert.equal(hasDemoEntitlement('active','2027-01-26T04:59:59.999Z'),true);
 assert.equal(hasDemoEntitlement('canceled','2027-01-26T05:00:00.000Z'),false);
 assert.equal(hasDemoEntitlement('active','bad'),false);
 assert.equal(demoCan('suspended','account.view'),false);
});
test('role separation: subscriber not staff, editor cannot review, reviewer cannot draft, admin cannot publish',()=>{
 for(const id of ['guest','free','active','canceled','expired','suspended'])assert.equal(demoCan(id,'admin.view'),false);
 for(const id of ['editor','reviewer','admin'])assert.equal(demoCan(id,'admin.view'),true);
 assert.equal(demoCan('editor','article.draft'),true);assert.equal(demoCan('reviewer','article.review'),true);
 for(const [id,a] of [['editor','article.review'],['reviewer','article.draft'],['admin','article.review'],['admin','article.publish'],['reviewer','member.inspect'],['admin','member.change'],['admin','payment.charge']])assert.equal(demoCan(id,a),false);
 for(const s of sportScopes){assert.equal(demoCan('reviewer','fixture.review',s),true);assert.equal(demoCan('reviewer','settlement.review',s),true)}
 assert.equal(demoCan('admin','member.inspect'),true);assert.equal(demoCan('admin','system.inspect'),true);
});
test('unknown scope, action, identity, inherited prototype names fail closed',()=>{
 for(const id of ['__proto__','constructor','toString','missing',null,{}]){assert.equal(validScenario(id),false);assert.equal(demoCan(id,'admin.view'),false)}
 for(const a of ['constructor','__proto__','payment.charge','member.grant','sync.run','article.publish'])assert.equal(demoCan('admin',a),false);
 assert.equal(demoCan('reviewer','fixture.review','dota2'),false);assert.equal(demoCan('admin','member.inspect','lol'),false);
});
test('session fixture only, no arbitrary identity, no cross-feature storage modifications',()=>{
 const s=mem();s.setItem('arena-pulse-football-demo-history-v1','keep');assert.deepEqual(readDemoScenario(s),{id:'guest',ok:true});
 assert.equal(selectDemoScenario(s,'active'),'active');assert.deepEqual(JSON.parse(s.getItem(MEMBER_DEMO_KEY)),{version:1,id:'active'});assert.deepEqual(readDemoScenario(s),{id:'active',ok:true});
 assert.equal(s.getItem('arena-pulse-football-demo-history-v1'),'keep');assert.throws(()=>selectDemoScenario(s,'unknown'));assert.equal(readDemoScenario(s).id,'active');
 selectDemoScenario(s,'guest');assert.equal(s.getItem(MEMBER_DEMO_KEY),null);assert.equal(s.getItem('arena-pulse-football-demo-history-v1'),'keep');
});
test('invalid/corrupt state defaults guest; storage faults never report successful selection',()=>{
 const s=mem();for(const raw of ['bad','null','[]','{"version":1,"id":"admin","extra":true}','{"version":2,"id":"admin"}','{"version":1,"id":"__proto__"}','{"version":1,"role":"admin"}']){s.setItem(MEMBER_DEMO_KEY,raw);assert.deepEqual(readDemoScenario(s),{id:'guest',ok:false})}
 assert.deepEqual(readDemoScenario({getItem(){throw Error('blocked')}}),{id:'guest',ok:false});assert.throws(()=>selectDemoScenario({setItem(){},getItem:()=>null},'admin'),/STORAGE_FAILED/);
 assert.throws(()=>selectDemoScenario({removeItem(){},getItem:()=> 'keep'},'guest'),/STORAGE_FAILED/);
});
test('demo time fixed and data immutable',()=>{assert.equal(DEMO_NOW,'2026-12-26T05:00:00.000Z');assert.throws(()=>{scenarios.active.role='admin'});assert.throws(()=>sportScopes.push('cs2'));});
test('all public pages retain noindex; account/admin static no credential forms or network execution',()=>{
 for(const p of ['account.html','admin.html','index.html']){const s=readFileSync(new URL('../public/'+p,import.meta.url),'utf8');assert.match(s,/noindex,nofollow,noarchive/);assert.match(s,/BETA 48D/);assert.doesNotMatch(s,/<form|type="password"|type="email"|https?:\/\//)}
 const app=readFileSync(new URL('../public/member.mjs',import.meta.url),'utf8');assert.doesNotMatch(app,/fetch\(|localStorage|XMLHttpRequest|document\.cookie/);
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));assert.ok(cfg.headers[0].headers.some(x=>x.key==='Content-Security-Policy'&&x.value.includes("connect-src https://raw.githubusercontent.com/sas7891322/arena-pulse-nba-feed/main/nba-scores.json")));
});
const mk=()=>({value:'',textContent:'',hidden:false,children:[],handlers:{},classList:{toggle(){}},append(...x){this.children.push(...x)},replaceChildren(...x){this.children=x},addEventListener(k,f){this.handlers[k]=f}});
test('account controller sets and resets scenario, admin controls limited to selection and no automatic write',async()=>{
 const s=mem(),els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};
 const globals={sessionStorage:s,document:{body:{dataset:{memberPage:'account'}},getElementById:get,createElement:mk},window:{addEventListener(){}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{await import('../public/member.mjs?account');assert.equal(get('scenario').value,'guest');assert.equal(get('sport-access').children.length,4);assert.equal(s.getItem(MEMBER_DEMO_KEY),null);
 get('scenario').value='active';get('apply-scenario').handlers.click();assert.equal(readDemoScenario(s).id,'active');assert.match(get('member-feedback').textContent,/虛構/);
 get('scenario').value='bad';get('apply-scenario').handlers.click();assert.equal(get('scenario').value,'guest');assert.equal(readDemoScenario(s).id,'guest');
 get('reset-scenario').handlers.click();assert.equal(s.getItem(MEMBER_DEMO_KEY),null);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
test('admin controller direct guest entry denied; reviewer only fixture links; admin only inspection',async()=>{
 const s=mem(),els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)};let resume;
 const globals={sessionStorage:s,document:{body:{dataset:{memberPage:'admin'}},getElementById:get,createElement:mk},window:{addEventListener(k,f){resume=f}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{await import('../public/member.mjs?admin');assert.equal(get('admin-content').hidden,true);
 selectDemoScenario(s,'active');resume();assert.equal(get('admin-content').hidden,true);
 selectDemoScenario(s,'reviewer');resume();assert.equal(get('admin-content').hidden,false);assert.equal(get('admin-actions').children.length,7);
 assert.ok(get('admin-actions').children.some(c=>c.children.some(x=>x.href==='/football-review.html')));
 selectDemoScenario(s,'admin');resume();assert.equal(get('admin-actions').children.length,5);assert.deepEqual(get('admin-actions').children.flatMap(c=>c.children.filter(x=>x.href).map(x=>x.href)),['/unified-publication.html','/football-publication.html']);
 selectDemoScenario(s,'guest');resume();assert.equal(get('admin-content').hidden,true);assert.equal(get('admin-actions').children.length,0);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
