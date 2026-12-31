import test from 'node:test';
import assert from 'node:assert/strict';
import {productionBillingEnabled,oneTimeCheckout,parseCallback,callbackEvidence,receivePaid,makeOrder} from '../server/community-billing-core.mjs';
import {createCheckMacValue} from '../../api/_lib/ecpay.js';
const config={configured:true,production:true,publicSiteUrl:'https://k-esports-lab.vercel.app',checkoutUrl:'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5',merchantId:'TEST_ONLY',hashKey:'synthetic-key',hashIV:'synthetic-iv'};
const env={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_REPO_OWNER:'sas7891322',VERCEL_GIT_REPO_SLUG:'k-esports-lab',AP_BILLING_ENABLED:'true'};
const order={order_no:makeOrder(),months:3,amount_twd:399,state:'pending'};
function sign(patch={}){const x={MerchantID:config.merchantId,MerchantTradeNo:order.order_no,TradeAmt:'399',TradeNo:'1234567890',RtnCode:'1',SimulatePaid:'0',...patch};x.CheckMacValue=createCheckMacValue(x,config.hashKey,config.hashIV);return x;}
test('production must explicitly be enabled on main, exact merchant and official origin',()=>{
 assert(productionBillingEnabled(env,config));for(const p of [{VERCEL_ENV:'preview'},{AP_BILLING_ENABLED:'false'},{VERCEL_GIT_COMMIT_REF:'other'}])assert(!productionBillingEnabled({...env,...p},config));
 assert(!productionBillingEnabled(env,{...config,publicSiteUrl:'https://other.example'}));assert(!productionBillingEnabled(env,{...config,production:false}));
});
test('one-time checkout has no recurring parameters and locks server price',()=>{
 const p=oneTimeCheckout(order,config,new Date('2026-12-31T16:00:00Z'));assert.equal(p.fields.TotalAmount,'399');assert.equal(p.fields.MerchantTradeDate,'2027/01/01 00:00:00');assert.equal(p.fields.CheckMacValue,createCheckMacValue(p.fields,config.hashKey,config.hashIV));assert(!Object.keys(p.fields).some(x=>/period|frequency|execTimes/i.test(x)));assert.throws(()=>oneTimeCheckout({...order,months:2},config));assert.throws(()=>oneTimeCheckout({...order,state:'paid'},config));
});
test('only valid signed actual exact amount notifications accepted',()=>{
 assert(callbackEvidence(sign(),order,config));
 for(const p of [{RtnCode:'0'},{SimulatePaid:'1'},{TradeAmt:'1'},{MerchantID:'WRONG'},{MerchantTradeNo:makeOrder()},{TradeNo:''}])assert.equal(callbackEvidence(sign(p),order,config),null);
 const bad=sign();bad.CheckMacValue='0'.repeat(64);assert.equal(callbackEvidence(bad,order,config),null);
 assert.equal(parseCallback('TradeAmt=399&TradeAmt=1'),null);
});
test('callback acknowledges only after durable store success; forged callbacks never settle',async()=>{
 let calls=0;
 const store={getOrder:async()=>order,settle:async()=>{calls++;return false}};
 assert(!await receivePaid(sign({SimulatePaid:'1'}),config,store));assert.equal(calls,0);
 assert(!await receivePaid(sign(),config,store));assert.equal(calls,1);
 assert(await receivePaid(sign(),config,{...store,settle:async()=>true}));
});
test('read-only ECPay query accepts only signed matching result, never checkout',async()=>{
 const {reconcileOrder}=await import('../server/community-billing-core.mjs');
 const f={MerchantID:config.merchantId,MerchantTradeNo:order.order_no,TradeAmt:'399',TradeNo:'T123',TradeStatus:'1'};
 f.CheckMacValue=createCheckMacValue(f,config.hashKey,config.hashIV);
 const output=await reconcileOrder(order,config,async(url,options)=>{assert.equal(url,'https://payment.ecpay.com.tw/Cashier/QueryTradeInfo/V5');assert.equal(options.method,'POST');assert.equal(options.body.get('MerchantTradeNo'),order.order_no);return new Response(new URLSearchParams(f).toString());});
 assert.deepEqual(output,{status:'paid',tradeNo:'T123',amount:399});
 await assert.rejects(reconcileOrder(order,config,async()=>new Response(new URLSearchParams({...f,TradeAmt:'1'}).toString())),/RECONCILE_UNVERIFIED/);
});
