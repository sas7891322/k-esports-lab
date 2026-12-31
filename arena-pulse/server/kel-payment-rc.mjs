// Isolated legacy-payment release candidate. NOT mounted as an API route.
// No network, production credentials, or checkout; all rights are candidate-only.
import {createHash,timingSafeEqual} from 'node:crypto';
const sha=value=>createHash('sha256').update(value,'utf8').digest('hex');
const text=v=>typeof v==='string'&&v.length>0;
const equal=(a,b)=>typeof a==='string'&&typeof b==='string'&&
  Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const envOf=store=>store?.mode==='isolated-production-rehearsal'?'production':
  store?.mode==='isolated-stage-rehearsal'?'stage':null;
const reply=(status,reason)=>({status,body:status===200?'1|OK':reason,reason,productionApproved:false});
const canonical=fields=>Object.keys(fields).sort().map(key=>[key,fields[key]]);
export function parseCallback(form){
  if(typeof form!=='string'||Buffer.byteLength(form)>16384)throw Error('INVALID_FORM');
  const fields=Object.create(null), lower=new Set();
  for(const [key,value] of new URLSearchParams(form)){
    if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(key)||lower.has(key.toLowerCase())||value.length>4096)
      throw Error('INVALID_FORM');
    lower.add(key.toLowerCase());fields[key]=value;
  }
  return fields;
}
// Algorithm compatible with fixed original KEL SHA-256 CheckMacValue helper.
// No real or vendor sandbox keys are bundled.
export function legacyCheckMacValue(fields,key,iv){
  const sorted=Object.entries(fields).filter(([name])=>name!=='CheckMacValue')
    .sort(([a],[b])=>a.localeCompare(b,'en',{sensitivity:'base'}))
    .map(([name,value])=>name+'='+value).join('&');
  const raw='HashKey='+key+'&'+sorted+'&HashIV='+iv;
  return sha(encodeURIComponent(raw).replace(/%20/g,'+')
    .replace(/%2D/gi,'-').replace(/%5F/gi,'_').replace(/%2E/gi,'.')
    .replace(/%21/gi,'!').replace(/%2A/gi,'*').replace(/%28/gi,'(')
    .replace(/%29/gi,')').toLowerCase()).toUpperCase();
}
export function tokenFingerprint(token){return sha(String(token))}
function identity(fields,merchant){
  return fields.MerchantID===merchant&&/^[A-Za-z0-9]{1,20}$/.test(fields.MerchantTradeNo??'')&&
    /^[0-9]{1,10}$/.test(fields.TradeAmt??'')&&Number(fields.TradeAmt)>0&&
    /^(0|1)$/.test(fields.SimulatePaid??'0')&&text(fields.RtnCode);
}
// store.atomic must serialize the lookup, event append and immutable evidence
// insert in ONE transaction; do not adapt this to live KEL without verification.
export function processLegacyCallback({store,config,form,receivedAt}){
  const env=envOf(store);
  if(!env||config?.environment!==env||config?.rehearsal!==true||
    ![config.merchantId,config.key,config.iv].every(text)||
    !text(receivedAt)||!Number.isFinite(Date.parse(receivedAt)))return reply(503,'REHEARSAL_ONLY');
  let f;
  try{f=parseCallback(form)}catch{return reply(400,'INVALID_FORM')}
  if(!identity(f,config.merchantId)||!/^[A-Fa-f0-9]{64}$/.test(f.CheckMacValue??'')||
    !equal(f.CheckMacValue.toUpperCase(),legacyCheckMacValue(f,config.key,config.iv)))
    return reply(400,'INVALID_NOTIFICATION');
  const kind=f.SimulatePaid==='1'?'simulated':f.RtnCode==='1'?'success':'non_success';
  const digest=sha(JSON.stringify(canonical(f)));
  return store.atomic(tx=>{
    const order=tx.order(f.MerchantTradeNo);
    if(!order||order.environment!==env||order.amount!==Number(f.TradeAmt))
      return reply(409,'ORDER_MISMATCH');
    const prev=tx.evidence(order.merchant_trade_no);
    const journal=classification=>tx.appendEvent({
      digest,orderId:order.merchant_trade_no,environment:env,classification,
      receivedAt,payload:JSON.stringify(canonical(f))
    });
    if(kind!=='success'){
      journal(kind);
      // Never revise an order or earlier paid evidence from a simulation,
      // rejected payment, browser redirect, or late non-success notification.
      return reply(200,kind==='simulated'?'SIMULATION_RECORDED':'NON_SUCCESS_RECORDED');
    }
    if(!text(f.TradeNo)||f.TradeNo.length>64||
      !['pending','paid','stage_paid'].includes(order.status)||
      (order.status==='stage_paid'&&env!=='stage')||
      (order.ecpay_trade_no&&order.ecpay_trade_no!==f.TradeNo)){
      journal('review');return reply(409,'RECONCILIATION_REQUIRED');
    }
    const byTrade=tx.evidenceByTrade(f.TradeNo);
    if((byTrade&&byTrade.orderId!==order.merchant_trade_no)||
       (prev&&(prev.tradeNo!==f.TradeNo||prev.amount!==order.amount||
         prev.environment!==env||prev.merchantId!==config.merchantId))){
      journal('conflict');return reply(409,'CONFLICTING_PAYMENT');
    }
    if(prev){journal('replayed_success');return reply(200,'DUPLICATE_PAYMENT')}
    journal(env==='production'?'verified_success':'stage_success');
    tx.insertEvidence({orderId:order.merchant_trade_no,tradeNo:f.TradeNo,
      environment:env,merchantId:config.merchantId,amount:order.amount,
      digest,receivedAt});
    return reply(200,env==='production'?'CANDIDATE_PAYMENT_RECORDED':'STAGE_ONLY_RECORDED');
  });
}
export function candidateLegacyAccess({store,orderId,matchId,token}){
  const denial={candidate:false,productionApproved:false};
  if(envOf(store)!=='production'||![orderId,matchId,token].every(text))return denial;
  return store.atomic(tx=>{
    const order=tx.order(orderId), paid=tx.evidence(orderId), match=tx.match(matchId);
    if(!order||order.environment!=='production'||!['paid','pending'].includes(order.status)||
      order.match_id!==matchId||!paid||paid.environment!=='production'||paid.orderId!==orderId||
      paid.amount!==order.amount||(order.ecpay_trade_no&&order.ecpay_trade_no!==paid.tradeNo)||
      !/^[a-f0-9]{64}$/.test(order.client_token_hash??'')||
      !equal(tokenFingerprint(token),order.client_token_hash)||
      match?.data?.premium!==true||(match.data.analysisPublished===false&&match.data.status!=='finished'))
      return denial;
    return {candidate:true,scope:'legacy-match',state:'candidate-only',productionApproved:false};
  });
}
