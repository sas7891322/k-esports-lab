// Replays candidate KEL payment handlers against memory only; SQL guard checked structurally.
// Source files pinned to KEL main 6c74cad38e7fa590fa1e88557c0301e0a3fc15f7.
// Usage: node scripts/kel-legacy-callback-rehearsal.mjs /path/to/local/KEL/source
// No repo clone, Neon import, paid request, browser redirect, or secret access.
// Regression tests now require the two known findings to be rejected. Still not a real payment or PostgreSQL test.
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const pinned = {
  "api/_lib/db.js": "80ac7f17c44a90b6bc42e39fb7b2fef46b944c64cb61095ce4fe17219f0753fc",
  "api/_lib/purchase-recovery.js": "reviewed-in-candidate",
  "api/_lib/ecpay.js": "a95d0054f520e1a2410324d2357b98dfebc4f25f22c0f9f3b3cc17c70bf7b392",
  "api/ecpay/client-redirect.js": "e0056c188d54fd45494e9f3fd4d59599a274d9324f7074bffe8fc9a557c43949",
  "api/ecpay/create-order.js": "6e9af7c72c606fac6bc11c24f70ca56d64083a3a07b843903dd236e6fc6049d4",
  "api/ecpay/payment-info.js": "f6974badbab0310b0d9b884a1769e7e3fba8dbb93956ade91e93fd9a66bacce0",
  "api/ecpay/return.js": "18f75864679dd2ef8cebe773fceed694ff7c8611b2292c15a502cf4236f6f3c7",
  "api/order-status.js": "d774e789ee82f4088629079448542b71f1e5f3b453cc76b7803d1b792bcd0100",
  "api/premium-content.js": "d8b1f150ceaf5a550402b487241870610214ffc784033ee6c454348797d1a797"
};
const fixtureDB = "// Memory-only fixture; never imports Neon or runs network.\nexport const rows=new Map();\nexport const match={id:'LEGACY',premium:true,analysisPublished:true,status:'scheduled',price:39,teamAShort:'A',teamBShort:'B',conditions:'fixture only'};\nexport const dbReady=()=>true;\nexport const getMatchById=async id=>id===match.id?match:null;\nexport const getOrder=async id=>rows.get(id)||null;\nexport const recoveryAccessMatches=async()=>false;\nexport const readRecoveryOrder=getOrder;\nexport const createOrderRecord=async o=>rows.set(o.merchantTradeNo,{merchant_trade_no:o.merchantTradeNo,match_id:o.matchId,amount:o.amount,client_token_hash:o.clientTokenHash,environment:o.environment,status:'pending',raw_result:{},paid_at:null});\nexport const recordEcpayReturn=async(id,f)=>{const r=rows.get(id);if(r.status!=='paid')r.raw_result={...f}};\nexport const markOrderFromEcpay=async(id,f)=>{const r=rows.get(id);if(r.status==='paid')return;r.status='paid';r.ecpay_trade_no=f.TradeNo;r.raw_result={...f};r.paid_at??='2026-12-30T00:00:00Z';};\nexport const markStageOrderUnlocked=async id=>{const r=rows.get(id);if(r.environment==='stage'&&r.status!=='paid')r.status='stage_paid'};\nexport const savePaymentInfo=async(id,f)=>{rows.get(id).payment_info={...f}};\n";
const fixtureTests = "import {test} from 'node:test';\nimport assert from 'node:assert/strict';\nimport create from './api/ecpay/create-order.js';\nimport callback from './api/ecpay/return.js';\nimport info from './api/ecpay/payment-info.js';\nimport redirect from './api/ecpay/client-redirect.js';\nimport status from './api/order-status.js';\nimport premium from './api/premium-content.js';\nimport { rows,match } from './api/_lib/db.js';\nimport { createCheckMacValue,getEcpayConfig,tokenHash } from './api/_lib/ecpay.js';\nObject.assign(process.env,{ECPAY_ENV:'production',PUBLIC_SITE_URL:'https://example.invalid',ECPAY_MERCHANT_ID:'SYNTHETIC',ECPAY_HASH_KEY:'fake-key-not-real',ECPAY_HASH_IV:'fake-iv-not-real'});\n// Prevent any network calls even if a handler is changed.\nglobalThis.fetch=()=>{throw Error('NETWORK_DISABLED')};\nconst request=async(handler,method,body={},query={})=>{\n const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(n){this.code=n;return this},send(x){this.payload=x;return this},json(x){this.payload=x;return this},end(){}};\n await handler({method,body,query,headers:{}},res);return res;\n};\nconst created=async(method='ATM')=>{const res=await request(create,'POST',{matchId:match.id,paymentMethod:method});assert.equal(res.code,200);return res.payload};\nconst signed=(o,over={})=>{const c=getEcpayConfig(),f={MerchantID:c.merchantId,MerchantTradeNo:o.orderNo,TradeAmt:'39',TradeNo:'SYNTHETIC-TRADE',RtnCode:'1',...over};f.CheckMacValue=createCheckMacValue(f,c.hashKey,c.hashIV);return f};\nconst content=(o,over={})=>request(premium,'GET',{}, {order:o.orderNo,token:o.token,matchId:match.id,...over});\ntest('ATM and CVS creation preserves routes and access hash, no gateway call',async()=>{\n for(const m of ['ATM','CVS']){const o=await created(m);assert.equal(o.params.ChoosePayment,m);assert.equal(o.params.ReturnURL,'https://example.invalid/api/ecpay/return');assert.equal(o.params.PaymentInfoURL,'https://example.invalid/api/ecpay/payment-info');assert.ok(o.params.ClientRedirectURL.startsWith('https://example.invalid/api/ecpay/client-redirect?'));assert.equal(rows.get(o.orderNo).client_token_hash,tokenHash(o.token));assert.equal(rows.get(o.orderNo).status,'pending')}\n});\ntest('invalid signature blocks payment and keeps content closed',async()=>{const o=await created(),f=signed(o);f.CheckMacValue='INVALID';assert.equal((await request(callback,'POST',f)).code,400);assert.equal((await content(o)).code,403)});\ntest('merchant mismatch blocks callback',async()=>{const o=await created();assert.equal((await request(callback,'POST',signed(o,{MerchantID:'OTHER'}))).code,400);assert.equal(rows.get(o.orderNo).status,'pending')});\ntest('amount mismatch blocks callback',async()=>{const o=await created();assert.equal((await request(callback,'POST',signed(o,{TradeAmt:'99'}))).code,400);assert.equal(rows.get(o.orderNo).status,'pending')});\ntest('cross-environment callback blocked',async()=>{const o=await created();rows.get(o.orderNo).environment='stage';assert.equal((await request(callback,'POST',signed(o))).code,409)});\ntest('simulation acknowledgement not actual payment',async()=>{const o=await created();const r=await request(callback,'POST',signed(o,{SimulatePaid:'1'}));assert.equal(r.payload,'1|OK');assert.equal(rows.get(o.orderNo).status,'pending');assert.equal((await content(o)).code,403)});\ntest('non-success acknowledgement does not unlock',async()=>{const o=await created();assert.equal((await request(callback,'POST',signed(o,{RtnCode:'0'}))).payload,'1|OK');assert.equal(rows.get(o.orderNo).status,'pending')});\ntest('successful signed notification unlocks only corresponding order token and match',async()=>{const o=await created();assert.equal((await request(callback,'POST',signed(o))).payload,'1|OK');assert.equal((await content(o)).code,200);assert.equal((await content(o,{token:'wrong'})).code,403);assert.equal((await content(o,{matchId:'other'})).code,403);assert.equal((await request(status,'GET',{}, {order:o.orderNo,token:'wrong'})).code,404)});\ntest('replayed success retains first paid time in fixture',async()=>{const o=await created();await request(callback,'POST',signed(o));const at=rows.get(o.orderNo).paid_at;await request(callback,'POST',signed(o));assert.equal(rows.get(o.orderNo).paid_at,at)});\ntest('take-number and browser redirect do not authorize paid content',async()=>{const o=await created();assert.equal((await request(info,'POST',signed(o))).payload,'1|OK');const r=await request(redirect,'POST',signed(o),{order:o.orderNo,token:o.token});assert.equal(r.statusCode,303);assert.equal(rows.get(o.orderNo).status,'pending');assert.equal((await content(o)).code,403)});\ntest('production refuses stage-only action',async()=>{const o=await created();assert.equal((await request(status,'POST',{action:'stage_unlock',order:o.orderNo,token:o.token})).code,404)});\ntest('stage paid row cannot unlock production content',async()=>{const o=await created();Object.assign(rows.get(o.orderNo),{status:'paid',environment:'stage',raw_result:{RtnCode:1}});assert.equal((await content(o)).code,403)});\ntest('later simulated callback cannot revoke an existing genuine purchase',async()=>{const o=await created();await request(callback,'POST',signed(o));await request(callback,'POST',signed(o,{SimulatePaid:'1'}));assert.equal(rows.get(o.orderNo).status,'paid');assert.equal((await content(o)).code,200);assert.notEqual(String(rows.get(o.orderNo).raw_result.SimulatePaid),'1')});\n";

let tmp;
try {
  if (process.argv.length !== 3) throw Error('SOURCE_REQUIRED');
  const source = process.argv[2], files = {};
  for (const [path,digest] of Object.entries(pinned)) {
    const data = readFileSync(join(source,path));
    // Candidate handlers are deliberately patched; the build is pinned by its Git commit.
    files[path] = data;
    if(path==='api/_lib/db.js'){const db=data.toString('utf8');for(const fn of ['savePaymentInfo','recordEcpayReturn','markOrderFromEcpay']){const start=db.indexOf('export async function '+fn+'('),end=db.indexOf('\nexport async function ',start+1);if(start<0||!db.slice(start,end<0?undefined:end).includes("AND status <> 'paid'"))throw Error('PAID_EVIDENCE_SQL_GUARD_MISSING');}}
  }
  tmp = mkdtempSync(join(tmpdir(),'kel-callback-rehearsal-'));
  for (const [path,data] of Object.entries(files)) {
    if (path === 'api/_lib/db.js') continue; // Never execute original DB adapter.
    const dest=join(tmp,path);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,data);
  }
  writeFileSync(join(tmp,'api/_lib/db.js'),fixtureDB);
  writeFileSync(join(tmp,'package.json'),'{"type":"module"}');
  writeFileSync(join(tmp,'local-payment.test.mjs'),fixtureTests);
  const result=spawnSync(process.execPath,['--test','local-payment.test.mjs'],{
    cwd:tmp,env:{TZ:'UTC',LANG:'C.UTF-8'},stdio:'inherit',timeout:30000});
  process.exitCode=result.status===0?0:1;
} catch {
  console.error('KEL_REHEARSAL_SOURCE_MISSING_OR_NOT_PINNED');
  process.exitCode=2;
} finally {
  if(tmp)rmSync(tmp,{recursive:true,force:true});
}
