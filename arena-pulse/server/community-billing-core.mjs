// Server-only. Production uses the existing merchant config; never fall back to stage.
import {createCheckMacValue,verifyCheckMacValue,merchantMatches,isActualPaidNotification,taipeiTradeDate} from '../../api/_lib/ecpay.js';
import {randomBytes} from 'node:crypto';
const ORIGIN='https://k-esports-lab.vercel.app';
export const PLAN_MONTHS=[1,3,12];
export const validPlan=n=>Number.isInteger(n)&&PLAN_MONTHS.includes(n);
export const validAmount=n=>Number.isSafeInteger(n)&&n>=1&&n<=100000;
export const validOrder=n=>typeof n==='string'&&/^AP[A-Z0-9]{18}$/.test(n);
export const validArticleOrder=n=>typeof n==='string'&&/^AA[A-Z0-9]{18}$/.test(n);
export const makeArticleOrder=()=> 'AA'+randomBytes(9).toString('hex').toUpperCase();
export const makeOrder=()=> 'AP'+randomBytes(9).toString('hex').toUpperCase();
export function productionBillingEnabled(env,config){
 return env.VERCEL_ENV==='production'&&env.VERCEL_GIT_COMMIT_REF==='main'&&env.VERCEL_GIT_REPO_OWNER==='sas7891322'&&env.VERCEL_GIT_REPO_SLUG==='k-esports-lab'&&env.AP_BILLING_ENABLED==='true'&&config?.configured===true&&config.production===true&&config.publicSiteUrl===ORIGIN&&config.checkoutUrl==='https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5';
}
// No periodic parameters, no card details, no browser-supplied amount.
export function oneTimeCheckout(order,config,now=new Date()){
 if(!validOrder(order?.order_no)||!validPlan(order.months)||!validAmount(order.amount_twd)||order.state!=='pending'||!config?.configured)throw Error('INVALID_CHECKOUT');
 const fields={MerchantID:config.merchantId,MerchantTradeNo:order.order_no,MerchantTradeDate:taipeiTradeDate(now),PaymentType:'aio',TotalAmount:String(order.amount_twd),TradeDesc:'ARENA PULSE membership',ItemName:'競技脈動 '+order.months+' 個月會員',ReturnURL:ORIGIN+'/api/community?action=billing-callback',ClientBackURL:ORIGIN+'/community.html?view=account',ChoosePayment:'ALL',EncryptType:'1'};
 fields.CheckMacValue=createCheckMacValue(fields,config.hashKey,config.hashIV);
 return {url:config.checkoutUrl,fields};
}
export function oneTimeArticleCheckout(order,config,now=new Date()){
 if(!validArticleOrder(order?.order_no)||!validAmount(order.amount_twd)||order.state!=='pending'||!config?.configured)throw Error('INVALID_CHECKOUT');
 const fields={MerchantID:config.merchantId,MerchantTradeNo:order.order_no,MerchantTradeDate:taipeiTradeDate(now),PaymentType:'aio',TotalAmount:String(order.amount_twd),TradeDesc:'ARENA PULSE article',ItemName:'競技脈動 單篇付費分析',ReturnURL:ORIGIN+'/api/community?action=billing-callback',ClientBackURL:ORIGIN+'/community.html?view=account',ChoosePayment:'ALL',EncryptType:'1'};
 fields.CheckMacValue=createCheckMacValue(fields,config.hashKey,config.hashIV);return {url:config.checkoutUrl,fields};
}
export function parseCallback(text){
 if(typeof text!=='string'||text.length>16384)return null;
 const out=Object.create(null);
 for(const [k,v] of new URLSearchParams(text)){if(!/^[A-Za-z0-9_]{1,64}$/.test(k)||Object.hasOwn(out,k)||v.length>2048)return null;out[k]=v;}
 return out;
}
export function callbackEvidence(fields,order,config){
 if(!fields||!((validOrder(order?.order_no)&&validPlan(order.months))||validArticleOrder(order?.order_no))||!validAmount(order.amount_twd)||!config?.configured||!merchantMatches(fields,config.merchantId)||!verifyCheckMacValue(fields,config.hashKey,config.hashIV)||!isActualPaidNotification(fields)||fields.MerchantTradeNo!==order.order_no||String(fields.TradeAmt)!==String(order.amount_twd)||!/^[A-Za-z0-9]{1,20}$/.test(String(fields.TradeNo??'')))return null;
 return {orderNo:order.order_no,amount:order.amount_twd,tradeNo:String(fields.TradeNo),mac:String(fields.CheckMacValue).toUpperCase()};
}
// Dependency-injected authenticated member and DB; no use of client supplied member IDs.
export async function receivePaid(fields,config,store){
 if(!validOrder(fields?.MerchantTradeNo)&&!validArticleOrder(fields?.MerchantTradeNo))return false;
 const order=await store.getOrder(fields.MerchantTradeNo);
 const proof=callbackEvidence(fields,order,config);
 if(!proof)return false;
 return (await store.settle(proof))===true; // atomic idempotent DB transaction, before 1|OK
}

// Signed read-only reconciliation. Never invokes checkout, refund or capture.
export async function reconcileOrder(order,config,fetcher=fetch,now=Date.now(),withProof=false){
 if(!config?.production||!config.configured||!(validOrder(order?.order_no)||validArticleOrder(order?.order_no))||!validAmount(order.amount_twd))throw Error('RECONCILE_DISABLED');
 const query={MerchantID:config.merchantId,MerchantTradeNo:order.order_no,TimeStamp:String(Math.floor(now/1000))};
 query.CheckMacValue=createCheckMacValue(query,config.hashKey,config.hashIV);
 const response=await fetcher('https://payment.ecpay.com.tw/Cashier/QueryTradeInfo/V5',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(query),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw Error('RECONCILE_UNAVAILABLE');
 const reader=response.body?.getReader();if(!reader)throw Error('RECONCILE_UNAVAILABLE');
 let size=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16384){await reader.cancel();throw Error('RECONCILE_UNAVAILABLE')}parts.push(value)}
 const fields=parseCallback(Buffer.concat(parts,size).toString('utf8'));
 if(!fields||!merchantMatches(fields,config.merchantId)||!verifyCheckMacValue(fields,config.hashKey,config.hashIV)||fields.MerchantTradeNo!==order.order_no||String(fields.TradeAmt)!==String(order.amount_twd))throw Error('RECONCILE_UNVERIFIED');
 return {status:fields.TradeStatus==='1'&&fields.SimulatePaid!=='1'&&/^[A-Za-z0-9]{1,20}$/.test(fields.TradeNo??'')?'paid':fields.TradeStatus==='0'?'pending':'review',tradeNo:fields.TradeNo??null,amount:order.amount_twd,...(withProof?{mac:fields.CheckMacValue.toUpperCase()}: {})};
}
