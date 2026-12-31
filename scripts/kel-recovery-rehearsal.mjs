// Run the actual recovery and premium handlers in a memory-only isolated fixture.
// No Neon, actual order, actual payment, or production secret is accessed.
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {spawnSync} from 'node:child_process';
const tmp=mkdtempSync(join(tmpdir(),'kel-recovery-'));
try {
 for(const path of ['api/purchase-recovery.js','api/premium-content.js','api/_lib/ecpay.js','api/_lib/auth.js','api/_lib/purchase-recovery.js']){
  const dest=join(tmp,path);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,readFileSync(path));
 }
 writeFileSync(join(tmp,'package.json'),'{"type":"module"}');
 writeFileSync(join(tmp,'api/_lib/db.js'),`
import {tokenHash} from './ecpay.js';
export const match={id:'MATCH-1',premium:true,status:'finished',conditions:'fixture content'};
export const order={merchant_trade_no:'ORDER1',match_id:match.id,ecpay_trade_no:'TRADE1',amount:39,status:'paid',environment:'production',paid_at:'2026-09-06T07:00:00Z',client_token_hash:tokenHash('original-only'),raw_result:{RtnCode:'1',SimulatePaid:'0',TradeNo:'TRADE1',MerchantTradeNo:'ORDER1',TradeAmt:'39',CheckMacValue:'A'.repeat(64)}};
export const grants=new Map();
export const dbReady=()=>true;
export const getOrder=async id=>id===order.merchant_trade_no?order:null;
export const readRecoveryOrder=getOrder;
export const getMatchById=async id=>id===match.id?match:null;
export const issuePurchaseRecovery=async g=>{grants.set(g.grantId,{...g,expires_at:new Date(Date.now()+86400000).toISOString(),redeemed:false,revoked:false});return grants.get(g.grantId)};
export const redeemPurchaseRecovery=async (hash,accessHash)=>{let g=[...grants.values()].find(r=>r.codeHash===hash);if(!g||g.redeemed||g.revoked||Date.parse(g.expires_at)<=Date.now()||order.status!=='paid'||order.environment!=='production')return null;g.redeemed=true;g.accessHash=accessHash;return {order_no:g.order,match_id:g.matchId}};
export const recoveryAccessMatches=async (o,m,h)=>[...grants.values()].some(g=>g.order===o&&g.matchId===m&&g.accessHash===h&&g.redeemed&&!g.revoked);
export const revokePurchaseRecovery=async id=>{let g=grants.get(id);if(!g||g.revoked)return false;g.revoked=true;return true};
`);
 writeFileSync(join(tmp,'test.mjs'),`
import {test} from 'node:test';
import assert from 'node:assert/strict';
import recovery from './api/purchase-recovery.js';
import premium from './api/premium-content.js';
import {makeSessionCookie} from './api/_lib/auth.js';
import {order,grants} from './api/_lib/db.js';
import {digest} from './api/_lib/purchase-recovery.js';
const origin='https://k-esports-lab.vercel.app';
Object.assign(process.env,{VERCEL_ENV:'production',ADMIN_PASSWORD:'test-only',SESSION_SECRET:'test-only-secret'});
globalThis.fetch=()=>{throw Error('NETWORK_DISABLED')};
const cookie=makeSessionCookie().split(';')[0], fields={order:'ORDER1',trade:'TRADE1',matchId:'MATCH-1',amount:39};
const request=async(fn,body,admin=false,extra={})=>{const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},json(x){this.body=x;return this}};await fn({method:'POST',body,query:{},headers:{origin,'content-type':'application/json',...(admin?{cookie}:{})},...extra},res);return res};
const ask=(action,fields={},admin=true,extra={})=>request(recovery,{action,...fields},admin,extra);
const issue=()=>ask('issue',{...fields,proofVerified:true,reference:'TEST-001'});
const read=(token,other={})=>request(premium,{matchId:fields.matchId,order:fields.order,token,...other});
const legacy=()=>request(premium,{},false,{method:'GET',query:{matchId:fields.matchId,order:fields.order,token:'original-only'}});
test('preview and local deploy fail closed before DB access',async()=>{for(const env of ['preview','development','']){process.env.VERCEL_ENV=env;try{assert.equal((await issue()).code,503)}finally{process.env.VERCEL_ENV='production'}}});
test('admin-only lookup/issue/revoke, no public information exposure',async()=>{for(let action of ['check','issue','revoke'])assert.equal((await ask(action,{...fields,proofVerified:true,reference:'TEST-001'},false)).code,401);assert.equal(grants.size,0)});
test('origin and content type enforced',async()=>{assert.equal((await ask('issue',{...fields},true,{headers:{origin:'https://evil.invalid','content-type':'application/json',cookie}})).code,403);assert.equal((await ask('check',fields,true,{headers:{origin,cookie,'content-type':'text/plain'}})).code,403)});
test('exact paid evidence and independent proof required',async()=>{assert.equal((await ask('check',fields)).code,200);assert.equal((await ask('issue',{...fields,reference:'TEST-001'})).code,400);for(let f of [{order:'WRONG'},{trade:'WRONG'},{matchId:'WRONG'},{amount:40}])assert.equal((await ask('check',{...fields,...f})).code,403);for(const v of [{status:'pending'},{environment:'stage'},{environment:'unknown'},{raw_result:{...order.raw_result,SimulatePaid:'1'}},{raw_result:{...order.raw_result,CheckMacValue:'missing'}}]){const before={...order};Object.assign(order,v);try{assert.equal((await issue()).code,403)}finally{Object.assign(order,before)}}});
test('one-time verified delivery, legacy token preserved and exact scope',async()=>{const before=JSON.stringify(order);assert.equal((await legacy()).code,200);const issued=await issue();assert.equal(issued.code,201);assert.match(issued.body.code,/^kc1_[A-Za-z0-9_-]{43}$/);const stored=grants.get(issued.body.grantId);assert.equal(stored.codeHash,digest(issued.body.code));assert.equal(JSON.stringify(stored).includes(issued.body.code),false);const claims=await Promise.all([ask('redeem',{code:issued.body.code},false),ask('redeem',{code:issued.body.code},false)]);assert.deepEqual(claims.map(r=>r.code).sort(),[200,403]);const token=claims.find(r=>r.code===200).body.token;assert.equal(stored.accessHash,digest(token));assert.equal((await read(token)).code,200);assert.equal((await read(token,{matchId:'WRONG'})).code,403);assert.equal((await read(token,{order:'WRONG'})).code,403);assert.equal((await read(token,{},true)).code,200);assert.equal((await request(premium,{},false,{method:'GET',query:{matchId:fields.matchId,order:fields.order,token}})).code,403);assert.equal((await ask('revoke',{grantId:issued.body.grantId})).code,200);assert.equal((await read(token)).code,403);assert.equal((await legacy()).code,200);assert.equal(JSON.stringify(order),before)});
test('expired and revoked unused codes cannot redeem; malformed code same failure',async()=>{let a=await issue();grants.get(a.body.grantId).expires_at='2000-01-01T00:00:00Z';assert.equal((await ask('redeem',{code:a.body.code},false)).code,403);a=await issue();await ask('revoke',{grantId:a.body.grantId});assert.equal((await ask('redeem',{code:a.body.code},false)).code,403);assert.equal((await ask('redeem',{code:'bad'},false)).code,403)});
test('recovered rights stop if original payment no longer valid',async()=>{const a=await issue();const b=await ask('redeem',{code:a.body.code},false);assert.equal(b.code,200);order.status='pending';try{assert.equal((await read(b.body.token)).code,403)}finally{order.status='paid'}});
`);
 const r=spawnSync(process.execPath,['--test','test.mjs'],{cwd:tmp,env:{PATH:process.env.PATH||'',TZ:'UTC',LANG:'C.UTF-8'},stdio:'inherit',timeout:30000});
 if(r.status!==0)process.exitCode=1;
}finally{rmSync(tmp,{recursive:true,force:true});}
