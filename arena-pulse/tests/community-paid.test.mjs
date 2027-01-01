import test from 'node:test';
import assert from 'node:assert/strict';
import {makeArticleOrder,oneTimeArticleCheckout,callbackEvidence,receivePaid} from '../server/community-billing-core.mjs';
import {entitlement} from '../server/community-core.mjs';
import {createCheckMacValue} from '../../api/_lib/ecpay.js';
const config={configured:true,production:true,publicSiteUrl:'https://k-esports-lab.vercel.app',checkoutUrl:'https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5',merchantId:'TEST_ONLY',hashKey:'synthetic-key',hashIV:'synthetic-iv'};
const order={order_no:makeArticleOrder(),amount_twd:123,state:'pending'};
function sign(patch={}){const x={MerchantID:config.merchantId,MerchantTradeNo:order.order_no,TradeAmt:'123',TradeNo:'T123456',RtnCode:'1',SimulatePaid:'0',...patch};x.CheckMacValue=createCheckMacValue(x,config.hashKey,config.hashIV);return x;}
test('paid article uses existing one-time merchant, correct amount and verified notification only',async()=>{
 const form=oneTimeArticleCheckout(order,config,new Date('2027-01-01T12:00:00Z'));assert.equal(form.fields.TotalAmount,'123');assert.match(form.fields.MerchantTradeNo,/^AA[A-F0-9]{18}$/);
 assert.ok(!Object.keys(form.fields).some(x=>/period|frequency|execTimes/i.test(x)));assert.ok(callbackEvidence(sign(),order,config));
 for(const patch of [{SimulatePaid:'1'},{TradeAmt:'1'},{MerchantID:'WRONG'},{MerchantTradeNo:makeArticleOrder()},{RtnCode:'0'}])assert.equal(callbackEvidence(sign(patch),order,config),null);
 let attempts=0;const store={getOrder:async()=>order,settle:async()=>{attempts++;return true}};assert.equal(await receivePaid(sign({SimulatePaid:'1'}),config,store),false);assert.equal(attempts,0);assert.equal(await receivePaid(sign(),config,store),true);assert.equal(attempts,1);
});
test('single article entitlement isolated; subscription expires and cannot leak to guest',()=>{
 const t=Date.parse('2027-01-01T12:00:00Z'),member={id:'reader'},a={id:'one',access:'locked'},other={id:'two',access:'locked'},article={kind:'article',article_id:'one',starts_at:'2027-01-01T11:00:00Z',expires_at:'9999-12-31T00:00:00Z'},sub={kind:'subscription',starts_at:'2027-01-01T11:00:00Z',expires_at:'2027-02-01T11:00:00Z'};
 assert.equal(entitlement(null,a,[article],t),false);assert.equal(entitlement(member,a,[],t),false);assert.equal(entitlement(member,a,[article],t),true);assert.equal(entitlement(member,other,[article],t),false);assert.equal(entitlement(member,other,[sub],t),true);assert.equal(entitlement(member,other,[sub],Date.parse('2027-02-02')),false);assert.equal(entitlement(member,a,[{...article,revoked_at:'2027-01-01'}],t),false);
});
