// Production-only adapter candidate. No writes to public.orders/public.matches/recovery.
import {tokenHash,tokenMatches,getEcpayConfig,verifyCheckMacValue,merchantMatches} from '../../api/_lib/ecpay.js';
import {isRecoveredAccess} from '../../api/_lib/purchase-recovery.js';
import {productionBillingEnabled,makeOrder,oneTimeCheckout,receivePaid,validPlan} from './community-billing-core.mjs';
const safeId=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,120}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export function makeProductionBilling({q,env=process.env,config=getEcpayConfig()}){
 if(!productionBillingEnabled(env,config))throw Error('BILLING_DISABLED');
 const requireMember=m=>{if(!uuid(m?.id)||m.active!==true||m.production!==true)throw Error('SIGN_IN_REQUIRED');return m.id;};
 const store={
  getOrder:async id=>(await q`SELECT order_no,months,amount_twd,state FROM ap_billing.subscription_orders WHERE order_no=${id}`)[0],
  settle:async p=>(await q`SELECT ap_billing.settle_subscription(${p.orderNo},${p.amount},${p.tradeNo},${p.mac}) AS ok`)[0]?.ok===true
 };
 return {
  claim:async(member,{order,matchId,token})=>{
   const id=requireMember(member);
   if(!safeId(order)||!safeId(matchId)||typeof token!=='string'||token.length<16||token.length>256)return false;
   const r=(await q`SELECT o.client_token_hash,o.raw_result FROM public.orders o WHERE o.merchant_trade_no=${order} AND o.match_id=${matchId} AND o.environment='production' AND o.status='paid'`)[0];
   if(!r||!merchantMatches(r.raw_result,config.merchantId)||!verifyCheckMacValue(r.raw_result,config.hashKey,config.hashIV))return false;
   const recovered=isRecoveredAccess(token);
   if(!recovered&&!tokenMatches(token,r.client_token_hash))return false;
   return (await q`SELECT ap_billing.claim_legacy(${id}::uuid,${order},${matchId},${tokenHash(token)},${recovered}) AS ok`)[0]?.ok===true;
  },
  history:async member=>q`SELECT * FROM ap_billing.member_history(${requireMember(member)}::uuid)`,
  hasLegacy:async(member,matchId)=>safeId(matchId)&&(await q`SELECT ap_billing.member_has_legacy(${requireMember(member)}::uuid,${matchId}) AS ok`)[0]?.ok===true,
  checkout:async(member,months,revision)=>{
   if(!validPlan(months)||!Number.isInteger(revision)||revision<0)throw Error('INVALID_PLAN');
   const order=(await q`SELECT * FROM ap_billing.create_subscription(${requireMember(member)}::uuid,${makeOrder()},${months},${revision})`)[0];
   if(!order)throw Error('PRICE_NOT_AVAILABLE');
   return oneTimeCheckout(order,config);
  },
  callback:fields=>receivePaid(fields,config,store),
  activeUntil:async member=>(await q`SELECT max(expires_at) AS expires_at FROM ap_billing.subscription_orders WHERE member_id=${requireMember(member)}::uuid AND state='paid' AND revoked_at IS NULL AND expires_at>now()`)[0]?.expires_at??null
 };
}
