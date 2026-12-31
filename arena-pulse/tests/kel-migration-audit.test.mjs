import test from 'node:test';
import assert from 'node:assert/strict';
import { auditMigration } from '../scripts/kel-migration-audit.mjs';

const at='2026-12-30T00:00:00.000Z', sourceRef='a'.repeat(40);
const order=(id,over={})=>({
  merchant_trade_no:id,match_id:'LEGACY1',amount:39,status:'paid',environment:'production',
  client_token_hash:'a'.repeat(64),ecpay_trade_no:'PAY-'+id,payment_type:'ATM',
  rtn_code:'1',rtn_msg:'ok',payment_info:{mock:true},
  raw_result:{RtnCode:'1',TradeNo:'PAY-'+id,MerchantTradeNo:id,TradeAmt:'39'},
  created_at:at,paid_at:at,...over
});
const right=(id='K1',match_id='LEGACY1')=>({order_id:id,match_id,scope:'legacy-match',state:'candidate-only'});
function fixture(){
 const source={format:'kel-archive-v1',sourceRef,snapshotAt:at,matches:[
   {id:'LEGACY1',data:{id:'LEGACY1',premium:true,conditions:'synthetic',analysisPublished:true},updated_at:at}
 ],orders:[
   order('K1'),order('K2',{status:'pending',rtn_code:null,paid_at:null,raw_result:{},ecpay_trade_no:null}),
   order('K3',{status:'stage_paid',environment:'stage',raw_result:{SimulatePaid:'1'}}),
   order('K4',{status:'paid',environment:'stage'})
 ]};
 return [source,{...structuredClone(source),proposed_entitlements:[right()]}];
}
const rejects=(modify,code)=>{const [s,t]=fixture();modify(s,t);const r=auditMigration(s,t);assert.equal(r.rehearsed,false);assert.ok(r.issues[code],JSON.stringify(r.issues));assert.equal(r.productionApproved,false)};
test('exact archive, only candidate legacy match, no actual production approval or mutation',()=>{
 const [s,t]=fixture(), before=structuredClone([s,t]); const r=auditMigration(s,t);
 assert.equal(r.rehearsed,true);assert.equal(r.candidateRights,1);assert.equal(r.candidateAmount,39);
 assert.equal(r.source.count,4);assert.equal(r.source.amount,156);assert.equal(r.productionApproved,false);
 assert.deepEqual([s,t],before);assert.ok(!JSON.stringify(r).includes('LEGACY1'));assert.ok(!JSON.stringify(r).includes('a'.repeat(64)));
});
test('missing order',()=>rejects((s,t)=>t.orders.pop(),'ORDER_MISSING_IN_TARGET'));
test('duplicate order',()=>rejects((s,t)=>t.orders.push(t.orders[0]),'TARGET_ORDER_DUPLICATE'));
test('new fabricated order',()=>rejects((s,t)=>t.orders.push(order('FAKE')),'ORDER_EXTRA_IN_TARGET'));
test('changed amount',()=>rejects((s,t)=>t.orders[0].amount=1,'ORDER_TOTALS_MISMATCH'));
test('changed token hash',()=>rejects((s,t)=>t.orders[0].client_token_hash='b'.repeat(64),'ORDER_CHANGED'));
test('changed persisted callback',()=>rejects((s,t)=>t.orders[0].raw_result.RtnCode='0','ORDER_CHANGED'));
test('removed persisted callback fields',()=>rejects((s,t)=>delete t.orders[0].payment_info,'TARGET_ORDER_INVALID'));
test('different snapshot',()=>rejects((s,t)=>t.snapshotAt='2026-12-31T00:00:00Z','SNAPSHOT_IDENTITY_MISMATCH'));
test('missing premium match',()=>rejects((s,t)=>t.matches=[],'MATCH_MISSING_IN_TARGET'));
test('modified archived content',()=>rejects((s,t)=>t.matches[0].data.conditions='changed','MATCH_CHANGED'));
test('orphan order blocks migration',()=>rejects((s,t)=>{s.orders[0].match_id=t.orders[0].match_id='MISSING'},'ORDER_MATCH_MISSING'));
test('missing right',()=>rejects((s,t)=>t.proposed_entitlements=[],'CANDIDATE_RIGHT_MISSING'));
test('changed right scope match',()=>rejects((s,t)=>t.proposed_entitlements[0].match_id='OTHER','CANDIDATE_RIGHT_CHANGED'));
test('test or pending order must not grant right',()=>rejects((s,t)=>t.proposed_entitlements.push(right('K2'),right('K3'),right('K4')),'UNEXPECTED_RIGHT'));
test('unknown paid stays archived for manual reconciliation',()=>rejects((s,t)=>{s.orders[0].environment=t.orders[0].environment='unknown'},'PAID_ORDER_REQUIRES_RECONCILIATION'));
test('simulated paid stays archived for manual reconciliation',()=>rejects((s,t)=>{s.orders[0].raw_result.SimulatePaid=t.orders[0].raw_result.SimulatePaid='1'},'PAID_ORDER_REQUIRES_RECONCILIATION'));
test('callback amount mismatch blocks candidate right',()=>rejects((s,t)=>{s.orders[0].raw_result.TradeAmt=t.orders[0].raw_result.TradeAmt='99'},'PAID_ORDER_REQUIRES_RECONCILIATION'));
test('paid without provider transaction blocks candidate right',()=>rejects((s,t)=>{s.orders[0].ecpay_trade_no=t.orders[0].ecpay_trade_no=null},'PAID_ORDER_REQUIRES_RECONCILIATION'));
test('duplicate provider transaction in environment',()=>rejects((s,t)=>{s.orders[1].ecpay_trade_no=t.orders[1].ecpay_trade_no='PAY-K1'},'DUPLICATE_PROVIDER_TRADE'));
test('unpublished premium content must retain order and be reviewed',()=>rejects((s,t)=>{s.matches[0].data.analysisPublished=t.matches[0].data.analysisPublished=false},'PAID_ORDER_REQUIRES_RECONCILIATION'));
test('test override in production is invalid',()=>rejects((s,t)=>{s.orders[2].environment=t.orders[2].environment='production'},'INVALID_STAGE_UNLOCK'));
test('cannot promote to monthly subscription or privileged role',()=>rejects((s,t)=>{t.memberships=[{status:'active'}];t.role_grants=[{role:'admin'}]},'UNAUTHORIZED_NON_ORDER_DATA'));
test('cannot mark proposed right active',()=>rejects((s,t)=>t.proposed_entitlements[0].state='active','TARGET_RIGHT_INVALID'));
test('no push subscriptions migrated',()=>rejects((s,t)=>t.match_reminders=[{endpoint:'synthetic'}],'UNAUTHORIZED_NON_ORDER_DATA'));
test('invalid input fails closed',()=>{const report=auditMigration(null,null);assert.equal(report.rehearsed,false);assert.equal(report.productionApproved,false)});

test('unknown source schema columns require an updated explicit migration mapping',()=>rejects((s,t)=>{s.orders[0].refund_status='unknown';t.orders[0].refund_status='unknown'},'SOURCE_ORDER_INVALID'));
test('undocumented target snapshot fields require review',()=>rejects((s,t)=>t.extraData={role:'admin'},'UNEXPECTED_SNAPSHOT_FIELDS'));
