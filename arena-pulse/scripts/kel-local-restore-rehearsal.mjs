// Actual local SQLite file backup/restore of synthetic data only.
// No database URLs, live credentials, network, or user-supplied input.
import {DatabaseSync,backup} from 'node:sqlite';
import {mkdtempSync,copyFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import {legacyCheckMacValue,processLegacyCallback,candidateLegacyAccess,tokenFingerprint} from '../server/kel-payment-rc.mjs';
import {auditMigration} from './kel-migration-audit.mjs';

const at='2026-12-30T00:00:00.000Z', token='synthetic-only', ref='a'.repeat(40);
const makeOrder=(orderId,env,status,amount)=>({
 merchant_trade_no:orderId,match_id:'M1',amount,status,environment:env,
 client_token_hash:tokenFingerprint(token),ecpay_trade_no:status==='paid'?'T1':null,
 payment_type:'ATM',rtn_code:status==='paid'?'1':null,rtn_msg:null,
 payment_info:{fixture:true},raw_result:status==='paid'?{
  RtnCode:'1',MerchantTradeNo:orderId,TradeNo:'T1',TradeAmt:String(amount)
 }:status==='stage_paid'?{SimulatePaid:'1'}:{},
 created_at:at,paid_at:status==='paid'?at:null
});
const orders=[makeOrder('K1','production','paid',39),makeOrder('K2','production','pending',49),
 makeOrder('K3','stage','stage_paid',39),makeOrder('K4','unknown','pending',29)];
const match={id:'M1',data:{id:'M1',premium:true,analysisPublished:true,conditions:'synthetic'},updated_at:at};
const schema=`
 PRAGMA foreign_keys=ON;
 CREATE TABLE orders(id TEXT PRIMARY KEY, row_json TEXT NOT NULL);
 CREATE TABLE matches(id TEXT PRIMARY KEY, row_json TEXT NOT NULL);
 `;
const paySchema=`
 CREATE TABLE meta(environment TEXT PRIMARY KEY CHECK(environment IN ('stage','production')));
 CREATE TABLE journal(digest TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id), body TEXT NOT NULL);
 CREATE TABLE evidence(order_id TEXT PRIMARY KEY REFERENCES orders(id), trade_no TEXT NOT NULL UNIQUE,
   digest TEXT NOT NULL REFERENCES journal(digest), body TEXT NOT NULL);
 CREATE TRIGGER journal_no_update BEFORE UPDATE ON journal BEGIN SELECT RAISE(ABORT,'immutable journal'); END;
 CREATE TRIGGER journal_no_delete BEFORE DELETE ON journal BEGIN SELECT RAISE(ABORT,'immutable journal'); END;
 CREATE TRIGGER evidence_no_update BEFORE UPDATE ON evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
 CREATE TRIGGER evidence_no_delete BEFORE DELETE ON evidence BEGIN SELECT RAISE(ABORT,'immutable evidence'); END;
 `;
function insertFixture(db,rows){for(const r of rows)db.prepare('INSERT INTO orders VALUES (?,?)').run(r.merchant_trade_no,JSON.stringify(r));db.prepare('INSERT INTO matches VALUES (?,?)').run(match.id,JSON.stringify(match))}
function rows(db,table){return db.prepare('SELECT row_json FROM '+table+' ORDER BY id').all().map(r=>JSON.parse(r.row_json))}
function snapshot(db){return {format:'kel-archive-v1',sourceRef:ref,snapshotAt:at,orders:rows(db,'orders'),matches:rows(db,'matches')}}
function adapter(db,env){
 assert.equal(db.prepare('SELECT environment FROM meta').get().environment,env);
 assert.ok(rows(db,'orders').every(r=>r.environment===env),'physical payment store must not mix environments');
 db.exec('PRAGMA foreign_keys=ON');
 const from=(sql,id)=>{const row=db.prepare(sql).get(id);return row?JSON.parse(row.body??row.row_json):null};
 return {mode:'isolated-'+env+'-rehearsal',atomic(fn){
   db.exec('BEGIN IMMEDIATE');
   try{
    const result=fn({
     order:id=>from('SELECT row_json FROM orders WHERE id=?',id),match:id=>from('SELECT row_json FROM matches WHERE id=?',id),
     evidence:id=>from('SELECT body FROM evidence WHERE order_id=?',id),
     evidenceByTrade:id=>from('SELECT body FROM evidence WHERE trade_no=?',id),
     appendEvent:e=>db.prepare('INSERT INTO journal VALUES (?,?,?) ON CONFLICT(digest) DO NOTHING').run(e.digest,e.orderId,JSON.stringify(e)),
     insertEvidence:e=>db.prepare('INSERT INTO evidence VALUES (?,?,?,?)').run(e.orderId,e.tradeNo,e.digest,JSON.stringify(e))
    });
    db.exec('COMMIT');return result;
   }catch(err){db.exec('ROLLBACK');throw err}
 }};
}
function notify(store,env,id,over={}){
 const config={environment:env,rehearsal:true,merchantId:'FIXTURE',key:'synthetic-key',iv:'synthetic-iv'};
 const f={MerchantID:config.merchantId,MerchantTradeNo:id,TradeNo:env==='production'?'T1':'ST1',TradeAmt:'39',RtnCode:'1',...over};
 f.CheckMacValue=legacyCheckMacValue(f,config.key,config.iv);
 return processLegacyCallback({store,config,form:new URLSearchParams(f).toString(),receivedAt:at});
}
function access(store,id){return candidateLegacyAccess({store,orderId:id,matchId:'M1',token})}
function integrity(db){assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0)}
const report=[];
const check=(name,fn)=>{fn();report.push(name)};
const tmp=mkdtempSync(join(tmpdir(),'kel-rc-fixture-'));
const handles=[];
function open(path,options={}){const db=new DatabaseSync(path,options);handles.push(db);return db}
async function restore(source,label){
 const saved=join(tmp,label+'.backup.sqlite'),restored=join(tmp,label+'.restored.sqlite');
 await backup(source,saved);
 copyFileSync(saved,restored);
 return open(restored);
}
try{
 if(process.argv.length!==2)throw Error('SYNTHETIC_ONLY_NO_ARGUMENTS');
 const archive=open(join(tmp,'archive.sqlite'));archive.exec(schema);insertFixture(archive,orders);
 const prod=open(join(tmp,'prod.sqlite'));prod.exec(schema+paySchema);prod.prepare('INSERT INTO meta VALUES (?)').run('production');insertFixture(prod,orders.filter(r=>r.environment==='production'));
 const stage=open(join(tmp,'stage.sqlite'));stage.exec(schema+paySchema);stage.prepare('INSERT INTO meta VALUES (?)').run('stage');insertFixture(stage,orders.filter(r=>r.environment==='stage'));
 const p=adapter(prod,'production'),s=adapter(stage,'stage');
 check('physical_environment_isolation',()=>{assert.throws(()=>adapter(stage,'production'));assert.equal(access(s,'K3').candidate,false)});
 check('signed_production_candidate',()=>{assert.equal(notify(p,'production','K1').reason,'CANDIDATE_PAYMENT_RECORDED');assert.equal(access(p,'K1').candidate,true)});
 check('late_simulation_first_proof_retained',()=>{assert.equal(notify(p,'production','K1',{SimulatePaid:'1'}).body,'1|OK');assert.equal(access(p,'K1').candidate,true)});
 check('stage_never_grants_production',()=>{assert.equal(notify(s,'stage','K3').reason,'STAGE_ONLY_RECORDED');assert.equal(access(s,'K3').candidate,false)});
 const a2=await restore(archive,'archive'),p2=await restore(prod,'prod'),s2=await restore(stage,'stage');
 const dp=adapter(p2,'production'),ds=adapter(s2,'stage');
 check('three_actual_file_backups_restored',()=>{for(const db of [archive,prod,stage,a2,p2,s2])integrity(db)});
 check('journal_and_evidence_preserved',()=>{for(const [a,b] of [[prod,p2],[stage,s2]])for(const table of ['journal','evidence'])assert.deepEqual(a.prepare('SELECT * FROM '+table+' ORDER BY 1').all(),b.prepare('SELECT * FROM '+table+' ORDER BY 1').all())});
 const target={...snapshot(a2),proposed_entitlements:access(dp,'K1').candidate?[{order_id:'K1',match_id:'M1',scope:'legacy-match',state:'candidate-only'}]:[]};
 const audit=auditMigration(snapshot(archive),target);
 check('independently_read_source_and_restored_archives_reconcile',()=>{assert.equal(audit.rehearsed,true,JSON.stringify(audit.issues));assert.equal(audit.source.count,4);assert.equal(audit.source.amount,156);assert.equal(audit.candidateRights,1);assert.equal(audit.productionApproved,false);assert.equal(access(ds,'K3').candidate,false)});
 check('immutable_evidence_and_journal',()=>{for(const table of ['evidence','journal']){assert.throws(()=>p2.exec('UPDATE '+table+' SET body=\'{}\''));assert.throws(()=>p2.exec('DELETE FROM '+table))}});
 check('replay_after_restore_preserves_evidence',()=>{const old=p2.prepare('SELECT * FROM evidence').all();assert.equal(notify(dp,'production','K1').reason,'DUPLICATE_PAYMENT');assert.deepEqual(p2.prepare('SELECT * FROM evidence').all(),old)});
 check('late_failure_after_restore_preserves_access',()=>{assert.equal(notify(dp,'production','K1',{RtnCode:'0'}).body,'1|OK');assert.equal(access(dp,'K1').candidate,true)});
 check('transaction_rollback_keeps_journal_intact',()=>{const before=p2.prepare('SELECT count(*) AS n FROM journal').get().n;assert.throws(()=>dp.atomic(tx=>{tx.appendEvent({digest:'rollback',orderId:'K1'});throw Error('fixture failure')}));assert.equal(p2.prepare('SELECT count(*) AS n FROM journal').get().n,before)});
 check('restored_archive_corruption_detected_without_source_change',()=>{const changed={...orders[0],amount:999};a2.prepare('UPDATE orders SET row_json=? WHERE id=?').run(JSON.stringify(changed),'K1');const failed=auditMigration(snapshot(archive),{...snapshot(a2),proposed_entitlements:target.proposed_entitlements});assert.equal(failed.rehearsed,false);assert.equal(snapshot(archive).orders[0].amount,39)});
 console.log(JSON.stringify({fixtureOnly:true,productionApproved:false,checks:report.length,passed:report,archive:{orders:audit.source.count,orderedTwd:audit.source.amount,candidateRights:audit.candidateRights}},null,2));
}finally{for(const db of handles.reverse())db.close();rmSync(tmp,{recursive:true,force:true})}
