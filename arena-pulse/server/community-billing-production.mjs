// Production-only adapter candidate. No writes to public.orders/public.matches/recovery.
import {tokenHash,tokenMatches,getEcpayConfig,verifyCheckMacValue,merchantMatches} from '../../api/_lib/ecpay.js';
import {isRecoveredAccess} from '../../api/_lib/purchase-recovery.js';
import {productionBillingEnabled,makeOrder,makeArticleOrder,validArticleOrder,oneTimeArticleCheckout,oneTimeCheckout,receivePaid,validPlan,reconcileOrder,validOrder} from './community-billing-core.mjs';
const safeId=v=>typeof v==='string'&&/^[A-Za-z0-9:_-]{1,120}$/.test(v);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
export function makeProductionBilling({q,env=process.env,config=getEcpayConfig()}){
 if(!productionBillingEnabled(env,config))throw Error('BILLING_DISABLED');
 const requireMember=m=>{if(!uuid(m?.id)||m.active!==true||m.production!==true)throw Error('SIGN_IN_REQUIRED');return m.id;};
 const store={
  getOrder:async id=>validArticleOrder(id)?(await q`SELECT order_no,amount_twd,state FROM ap_billing.article_orders WHERE order_no=${id}`)[0]:(await q`SELECT order_no,months,amount_twd,state FROM ap_billing.subscription_orders WHERE order_no=${id}`)[0],
  settle:async p=>validArticleOrder(p.orderNo)?(await q`SELECT ap_billing.settle_article_order(${p.orderNo},${p.amount},${p.tradeNo},${p.mac}) AS ok`)[0]?.ok===true:(await q`SELECT ap_billing.settle_subscription(${p.orderNo},${p.amount},${p.tradeNo},${p.mac}) AS ok`)[0]?.ok===true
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
  history:async member=>q`SELECT * FROM (SELECT * FROM ap_billing.member_history(${requireMember(member)}::uuid) UNION ALL SELECT order_no,'article',article_id::text,NULL::integer,amount_twd,CASE WHEN revoked_at IS NOT NULL THEN 'revoked' ELSE state END,paid_at,NULL::timestamptz FROM ap_billing.article_orders WHERE member_id=${requireMember(member)}::uuid) h ORDER BY paid_at DESC NULLS FIRST`,
  hasLegacy:async(member,matchId)=>safeId(matchId)&&(await q`SELECT ap_billing.member_has_legacy(${requireMember(member)}::uuid,${matchId}) AS ok`)[0]?.ok===true,
  checkout:async(member,months,revision)=>{
   if(!validPlan(months)||!Number.isInteger(revision)||revision<0)throw Error('INVALID_PLAN');
   const order=(await q`SELECT * FROM ap_billing.create_subscription(${requireMember(member)}::uuid,${makeOrder()},${months},${revision})`)[0];
   if(!order)throw Error('PRICE_NOT_AVAILABLE');
   return oneTimeCheckout(order,config);
  },
  checkoutArticle:async(member,articleId,revision)=>{
   const id=requireMember(member);if(!uuid(articleId)||!Number.isInteger(revision)||revision<0)throw Error('INVALID_INPUT');
   if(member.staffSubject&&(await q`SELECT 1 FROM ap_community.paid_articles WHERE article_id=${articleId}::uuid AND owner_subject=${member.staffSubject}`)[0])throw Error('PRICE_NOT_AVAILABLE');
   const order=(await q`SELECT * FROM ap_billing.create_article_order(${id}::uuid,${makeArticleOrder()},${articleId}::uuid,${revision})`)[0];
   if(!order)throw Error('PRICE_NOT_AVAILABLE');
   return oneTimeArticleCheckout(order,config,new Date(order.created_at));
  },
  refresh:async(member,orderNo)=>{
   const id=requireMember(member);if(!validArticleOrder(orderNo)&&!validOrder(orderNo))throw Error('INVALID_INPUT');
   const order=validArticleOrder(orderNo)?(await q`SELECT order_no,amount_twd,state FROM ap_billing.article_orders WHERE order_no=${orderNo} AND member_id=${id}::uuid AND revoked_at IS NULL`)[0]:(await q`SELECT order_no,amount_twd,state FROM ap_billing.subscription_orders WHERE order_no=${orderNo} AND member_id=${id}::uuid AND revoked_at IS NULL`)[0];
   if(!order)throw Error('NOT_FOUND');if(order.state==='paid')return {status:'paid'};
   const r=await reconcileOrder(order,config,fetch,Date.now(),true);
   if(r.status==='paid'&&!await store.settle({orderNo,amount:r.amount,tradeNo:r.tradeNo,mac:r.mac}))throw Error('RECONCILE_UNVERIFIED');
   return {status:r.status};
  },
  callback:fields=>receivePaid(fields,config,store),
  activeUntil:async member=>(await q`SELECT max(expires_at) AS expires_at FROM ap_billing.subscription_orders WHERE member_id=${requireMember(member)}::uuid AND state='paid' AND revoked_at IS NULL AND expires_at>now()`)[0]?.expires_at??null
 };
}
