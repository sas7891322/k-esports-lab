import test from 'node:test';
import assert from 'node:assert/strict';
import {legacyCheckMacValue,processLegacyCallback,candidateLegacyAccess,tokenFingerprint,parseCallback} from '../server/kel-payment-rc.mjs';
const at='2026-12-30T00:00:00.000Z', token='synthetic-token';
function fixture(env='production',over={}){
 const orders=new Map([['K1',{merchant_trade_no:'K1',match_id:'M1',environment:env,amount:39,status:'pending',client_token_hash:tokenFingerprint(token),...over}]]);
 const events=new Map(),payments=new Map(),match={id:'M1',data:{id:'M1',premium:true,analysisPublished:true}};
 const store={mode:'isolated-'+env+'-rehearsal',atomic(fn){return fn({
  order:id=>orders.get(id),match:id=>id==='M1'?match:null,evidence:id=>payments.get(id),
  evidenceByTrade:id=>[...payments.values()].find(e=>e.tradeNo===id),
  appendEvent:e=>{if(!events.has(e.digest))events.set(e.digest,e)},
  insertEvidence:e=>{if(payments.has(e.orderId))throw Error('duplicate');payments.set(e.orderId,e)}
 })}};
 const config={environment:env,rehearsal:true,merchantId:'FIXTURE',key:'fixture-key',iv:'fixture-iv'};
 const form=(o={})=>{const f={MerchantID:'FIXTURE',MerchantTradeNo:'K1',TradeNo:'T1',TradeAmt:'39',RtnCode:'1',...o};f.CheckMacValue=legacyCheckMacValue(f,config.key,config.iv);return new URLSearchParams(f).toString()};
 const call=(o={})=>processLegacyCallback({store,config,form:form(o),receivedAt:at});
 const access=(o={})=>candidateLegacyAccess({store,orderId:'K1',matchId:'M1',token,...o});
 return {store,orders,events,payments,config,form,call,access,match};
}
test('candidate records verified callback but cannot grant live production right',()=>{const f=fixture();assert.equal(f.call().body,'1|OK');assert.equal(f.access().candidate,true);assert.equal(f.access().productionApproved,false);assert.equal(f.orders.get('K1').status,'pending')});
test('pending and legacy paid without verified immutable evidence both denied',()=>{for(const status of ['pending','paid'])assert.equal(fixture('production',{status}).access().candidate,false)});
test('late simulation leaves genuine evidence intact',()=>{const f=fixture();f.call();const p=structuredClone(f.payments.get('K1'));assert.equal(f.call({SimulatePaid:'1'}).body,'1|OK');assert.deepEqual(f.payments.get('K1'),p);assert.equal(f.access().candidate,true);assert.equal(f.events.size,2)});
test('simulation before actual payment cannot grant right',()=>{const f=fixture();f.call({SimulatePaid:'1'});assert.equal(f.access().candidate,false);f.call();assert.equal(f.access().candidate,true)});
test('late failure cannot revoke payment evidence',()=>{const f=fixture();f.call();f.call({RtnCode:'0'});assert.equal(f.access().candidate,true);assert.equal(f.events.size,2)});
test('cross environment repaired: stage paid in production store denied',()=>{const f=fixture('production',{environment:'stage',status:'paid'});assert.equal(f.call().status,409);assert.equal(f.access().candidate,false)});
test('unknown environment in production store denied',()=>{const f=fixture('production',{environment:'unknown',status:'paid'});assert.equal(f.call().status,409);assert.equal(f.access().candidate,false)});
test('stage callbacks remain stage-only, even successful',()=>{const f=fixture('stage');assert.equal(f.call().reason,'STAGE_ONLY_RECORDED');assert.equal(f.access().candidate,false)});
test('misbound configuration fails closed',()=>{const f=fixture();f.config.environment='stage';assert.equal(f.call().status,503)});
test('non-rehearsal configuration fails closed',()=>{const f=fixture();f.config.rehearsal=false;assert.equal(f.call().status,503)});
test('tampered signed notification rejected',()=>{const f=fixture();const form=f.form().replace('TradeAmt=39','TradeAmt=99');assert.equal(processLegacyCallback({store:f.store,config:f.config,form,receivedAt:at}).status,400);assert.equal(f.events.size,0)});
test('correctly signed but wrong amount blocked',()=>{const f=fixture();assert.equal(f.call({TradeAmt:'40'}).status,409);assert.equal(f.payments.size,0)});
test('wrong merchant blocked',()=>{const f=fixture();assert.equal(f.call({MerchantID:'OTHER'}).status,400)});
test('duplicate callback same payload does not duplicate journal or proof',()=>{const f=fixture();f.call();assert.equal(f.call().reason,'DUPLICATE_PAYMENT');assert.equal(f.events.size,1);assert.equal(f.payments.size,1)});
test('second success with distinct fields preserves first evidence',()=>{const f=fixture();f.call();const p=structuredClone(f.payments.get('K1'));f.call({RtnMsg:'later'});assert.deepEqual(f.payments.get('K1'),p);assert.equal(f.events.size,2)});
test('different trade number on same order is conflict',()=>{const f=fixture();f.call();assert.equal(f.call({TradeNo:'T2'}).status,409);assert.equal(f.payments.get('K1').tradeNo,'T1')});
test('same vendor trade on a different order refused',()=>{const f=fixture();f.call();f.orders.set('K2',{...f.orders.get('K1'),merchant_trade_no:'K2'});assert.equal(f.call({MerchantTradeNo:'K2'}).status,409);assert.equal(f.payments.size,1)});
test('refund/cancel/expired row stays for manual reconciliation',()=>{for(const status of ['refunded','canceled','expired']){const f=fixture('production',{status});assert.equal(f.call().status,409);assert.equal(f.access().candidate,false)}});
test('token and match binding preserved',()=>{const f=fixture();f.call();assert.equal(f.access({token:'wrong'}).candidate,false);assert.equal(f.access({matchId:'wrong'}).candidate,false)});
test('not published content remains denied',()=>{const f=fixture();f.call();f.match.data.analysisPublished=false;assert.equal(f.access().candidate,false)});
test('duplicate case-insensitive fields blocked',()=>{assert.throws(()=>parseCallback('MerchantID=A&merchantid=B'));assert.throws(()=>parseCallback('TradeAmt=1&TradeAmt=2'))});
test('ambiguous simulation field cannot record actual payment',()=>{const f=fixture();assert.equal(f.call({SimulatePaid:'2'}).status,400)});
