// Beta 27: strictly fictional browser-only entitlement and role policy demonstration.
export const MEMBER_DEMO_KEY='arena-pulse-member-demo-v1';
export const DEMO_NOW='2026-12-26T05:00:00.000Z';
const freeze=x=>Object.freeze(x);
const fixture=(label,role='member',status='active',subscription='none',until=null)=>freeze({label,role,status,subscription,until});
export const scenarios=freeze({
 guest:fixture('訪客','guest','anonymous'),
 free:fixture('免費會員'),
 active:fixture('訂閱會員（有效）','member','active','active','2027-01-26T05:00:00.000Z'),
 canceled:fixture('已取消續訂（權益仍有效）','member','active','canceled','2027-01-12T05:00:00.000Z'),
 expired:fixture('訂閱已到期','member','active','expired','2026-12-25T05:00:00.000Z'),
 suspended:fixture('停權會員','member','suspended','active','2027-01-26T05:00:00.000Z'),
 nearExpiry:fixture('訂閱即將到期','member','active','active','2026-12-28T05:00:00.000Z'),
 editor:fixture('內容編輯','editor'),
 reviewer:fixture('內容審核','reviewer'),
 admin:fixture('管理員','admin'),
 entitlementReviewer:fixture('權益審核員','entitlementReviewer'),
 entitlementOperator:fixture('權益執行員','entitlementOperator')
});
export const sportScopes=freeze(['basketball','baseball','football','lol']);
const allowedRoles=freeze({
 'account.view':freeze(['member','editor','reviewer','admin','entitlementReviewer','entitlementOperator']),
 'admin.view':freeze(['editor','reviewer','admin','entitlementReviewer','entitlementOperator']),
 'article.draft':freeze(['editor']),
 'article.review':freeze(['reviewer']),
 'fixture.review':freeze(['reviewer']),
 'settlement.review':freeze(['reviewer']),
 'member.inspect':freeze(['admin','entitlementReviewer','entitlementOperator']),
 'entitlement.propose':freeze(['admin']),
 'entitlement.review':freeze(['entitlementReviewer']),
 'entitlement.execute':freeze(['entitlementOperator']),
 'system.inspect':freeze(['admin'])
});
export function validScenario(id){return typeof id==='string'&&Object.hasOwn(scenarios,id)}
export function readDemoScenario(storage){
 try{const raw=storage.getItem(MEMBER_DEMO_KEY);if(raw===null)return {id:'guest',ok:true};const x=JSON.parse(raw);
 if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==2||x.version!==1||!validScenario(x.id))throw Error('INVALID_DEMO');
 return {id:x.id,ok:true}}catch{return {id:'guest',ok:false}}
}
export function selectDemoScenario(storage,id){
 if(!validScenario(id))throw Error('INVALID_DEMO');
 if(id==='guest'){storage.removeItem(MEMBER_DEMO_KEY);if(storage.getItem(MEMBER_DEMO_KEY)!==null)throw Error('STORAGE_FAILED');return 'guest'}
 const raw=JSON.stringify({version:1,id});storage.setItem(MEMBER_DEMO_KEY,raw);if(storage.getItem(MEMBER_DEMO_KEY)!==raw)throw Error('STORAGE_FAILED');return id;
}
export function hasDemoEntitlement(id,at=DEMO_NOW){
 if(!validScenario(id))return false;
 const p=scenarios[id],time=typeof at==='string'?Date.parse(at):NaN,end=Date.parse(p.until);
 return p.status==='active'&&['active','canceled'].includes(p.subscription)&&Number.isFinite(time)&&Number.isFinite(end)&&time<end;
}
export function demoCan(id,action,scope,at=DEMO_NOW){
 if(!validScenario(id)||typeof action!=='string')return false;
 if(['schedule.read','score.read','article.public','performance.read'].includes(action))return sportScopes.includes(scope);
 const p=scenarios[id];if(p.status!=='active')return false;
 if(action==='article.member')return sportScopes.includes(scope)&&hasDemoEntitlement(id,at);
 if(action==='fixture.review'||action==='settlement.review'){
  if(!sportScopes.includes(scope))return false;
 }else if(scope!==undefined)return false;
 return Object.hasOwn(allowedRoles,action)&&allowedRoles[action].includes(p.role);
}
