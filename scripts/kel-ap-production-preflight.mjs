// Release gate: runs only in a production-targeted build; no checkout POST,
// no merchant credential disclosure, no changes to public payment tables.
import {verifyPaidRanking} from '../arena-pulse/tests/paid-ranking-fixture.mjs';
import {readPaidPerformance} from '../arena-pulse/server/community-paid-publication.mjs';
import {migratePaidArticles} from '../arena-pulse/server/community-paid-migration.mjs';
import {migrateUnifiedAccounts} from '../arena-pulse/server/community-unified-migration.mjs';
import {neon} from '@neondatabase/serverless';
import {randomBytes,randomUUID} from 'node:crypto';
import {getEcpayConfig,createCheckMacValue,verifyCheckMacValue,merchantMatches} from '../api/_lib/ecpay.js';
import {hashPassword,checkPassword,digest,newToken} from '../arena-pulse/server/community-core.mjs';
import {parseCallback,oneTimeCheckout,oneTimeArticleCheckout,callbackEvidence} from '../arena-pulse/server/community-billing-core.mjs';
const ok=(condition,code)=>{if(!condition)throw Error(code)};
const env=process.env;
async function run(){
 ok(env.VERCEL_ENV==='production'&&env.VERCEL_GIT_REPO_OWNER==='sas7891322'&&env.VERCEL_GIT_REPO_SLUG==='k-esports-lab','PRODUCTION_SCOPE');
 const config=getEcpayConfig();
 ok(config.production&&config.configured&&config.publicSiteUrl==='https://k-esports-lab.vercel.app','MERCHANT_CONFIG');
 const q=neon(env.DATABASE_URL,{fetchOptions:{signal:AbortSignal.timeout(12000)}});
 const [schema]=await q`SELECT EXISTS(SELECT 1 FROM ap_community.production_marker WHERE id=1) AS member_ready,(SELECT count(*)::int FROM public.orders) AS orders,(SELECT count(*)::int FROM ap_billing.plans) AS plans,(SELECT count(*)::int FROM ap_community.rooms WHERE preview_fixture) AS fixtures`;
 ok(schema?.member_ready&&schema.plans===3&&schema.fixtures===0,'DATABASE_SCHEMA');
 await migrateUnifiedAccounts(q);
 // Transactionally prove provisioning is idempotent and linking preserves the existing member ID.
 const bridgeSubject=digest('verify-staff:'+randomUUID()),bridgeName='staff_'+randomBytes(9).toString('hex'),existingName='verify_'+randomBytes(6).toString('hex'),bridgeHash=hashPassword(randomBytes(24).toString('base64url'));
 const bridgeSQL=`DO $bridge$ DECLARE a uuid; b uuid; c uuid; BEGIN
   a:=ap_community.staff_provision('${bridgeSubject}','${bridgeName}','${bridgeHash}');
   IF a IS NULL OR a<>ap_community.staff_provision('${bridgeSubject}','${bridgeName}','${bridgeHash}') THEN RAISE EXCEPTION 'BRIDGE_IDEMPOTENCE'; END IF;
   INSERT INTO ap_community.members(username,password_hash) VALUES('${existingName}','${bridgeHash}') RETURNING id INTO b;
   IF NOT ap_community.staff_link('${bridgeSubject}',b) THEN RAISE EXCEPTION 'BRIDGE_LINK'; END IF;
   SELECT member_id INTO c FROM ap_community.staff_links WHERE subject='${bridgeSubject}';
   IF c<>b OR ap_community.staff_provision('${bridgeSubject}','${bridgeName}','${bridgeHash}')<>b THEN RAISE EXCEPTION 'BRIDGE_IDENTITY'; END IF;
   IF ap_community.staff_link('${bridgeSubject}',a) THEN RAISE EXCEPTION 'BRIDGE_RELINK'; END IF;
   IF ap_community.staff_finalize('${bridgeSubject}',a) OR NOT ap_community.staff_finalize('${bridgeSubject}',b) THEN RAISE EXCEPTION 'BRIDGE_FINALIZE'; END IF;
   RAISE EXCEPTION 'AP_UNIFIED_ROLLBACK_OK';
 END $bridge$;`;
 let bridgeOK=false;try{await q.query(bridgeSQL)}catch(e){bridgeOK=e.message==='AP_UNIFIED_ROLLBACK_OK';}
 ok(bridgeOK,'UNIFIED_ACCOUNT_TRANSACTION_CHECK');
 const bridgeClean=(await q`SELECT NOT EXISTS(SELECT 1 FROM ap_community.staff_links WHERE subject=${bridgeSubject}) AND NOT EXISTS(SELECT 1 FROM ap_community.members WHERE username IN (${bridgeName},${existingName})) AS clean`)[0];
 ok(bridgeClean?.clean,'UNIFIED_ACCOUNT_TEST_CLEANUP');console.log('AP_UNIFIED_ACCOUNT_LINK_ROLLBACK_PASS');
 await migratePaidArticles(q);
 // Repair catch-up uses the same narrow settlement RPCs and verified sources as
 // the scheduled worker. No scores supplied by the build or payment-table writes.
 {
  const {automaticSource}=await import('../arena-pulse/server/analyst-auto-source.mjs');
  const {directGateway}=await import('../arena-pulse/server/analyst-direct-gateway.mjs');
  const {directAutoSettlementSync,directHistoryPage}=await import('../arena-pulse/server/analyst-direct-history.mjs');
  const {loadCenterData}=await import('../arena-pulse/public/analyst-center-data.mjs');
  const {settlePaidArticles}=await import('../arena-pulse/server/community-paid-publication.mjs');
  const gateway=await directGateway(env),now=new Date().toISOString(),data=loadCenterData();
  ok(!!gateway,'SETTLEMENT_GATEWAY_UNAVAILABLE');
  const source=await automaticSource({env,now,data});let cursor=null,scanned=0,written=0,held=0;
  for(let page=0;page<40;page++){
   const result=await directAutoSettlementSync({gateway,body:{cursor},now,data,settlementData:source.data});
   scanned+=result.scanned;written+=result.written;held+=result.held;cursor=result.next;if(!cursor)break;
  }
  ok(!cursor,'SETTLEMENT_PAGE_LIMIT');
  const paid=await settlePaidArticles({env,now,data:source.data});
  const audit=await directHistoryPage({gateway,now:new Date().toISOString(),data});
  const latest=audit.rows.filter(r=>r.sport==='NBA').slice(0,20).map(r=>({date:r.match.date,id:r.match.id,state:r.settlement.state,reason:r.settlement.reason,score:r.finalScore,sequence:r.ledgerSequence}));
  console.log('AP_PRODUCTION_SETTLEMENT_CATCHUP',JSON.stringify({scanned,written,held,source:source.source,confirmed:source.confirmed,paid,latest}));
 }

 verifyPaidRanking();
 const paidHistory=await readPaidPerformance({q,now:new Date().toISOString()});
 ok(Array.isArray(paidHistory)&&paidHistory.every(r=>r.publicationKind==='paid'&&r.historyOnly&&!Object.hasOwn(r,'request')&&!Object.hasOwn(r,'title')),'PAID_RANK_PROJECTION');
 console.log('AP_PAID_RANK_PROJECTION_PASS',{existing:paidHistory.length});
 const articleMember=randomUUID(),articleOther=randomUUID(),articleUser='verify_'+randomBytes(6).toString('hex'),articleHash=hashPassword(randomBytes(24).toString('base64url')),articleSubject=digest('verify-paid:'+randomUUID()),articleKey='verify-'+randomUUID(),articleMatch='bdl-nba:'+Math.floor(9000000000+Math.random()*9000000000),articleOrder='AA'+randomBytes(9).toString('hex').toUpperCase(),articleTrade='V'+randomBytes(7).toString('hex').toUpperCase();
 const paidBefore=(await q`SELECT amount_twd,revision FROM ap_billing.article_price WHERE id=1`)[0];
 const articleSQL=`DO $ap_paid$ DECLARE a uuid; b record; price record; private_text text; BEGIN
  INSERT INTO ap_community.members(id,username,password_hash) VALUES('${articleMember}','${articleUser}','${articleHash}'),('${articleOther}','${articleUser}_b','${articleHash}');
  a:=ap_community.publish_paid('${articleSubject}','editorial-desk','NBA',jsonb_build_object('payload',jsonb_build_object('analystId','editorial-desk','draft',jsonb_build_object('id','${articleKey}','matchId','${articleMatch}'))),jsonb_build_object('id','${articleMatch}','home','測試主隊','away','測試客隊','startAt',now()+interval '1 day','status','scheduled'),'test-private-body');
  IF a IS NULL OR NOT EXISTS(SELECT 1 FROM ap_community.articles WHERE id=a AND access='locked' AND title='付費賽前分析') THEN RAISE EXCEPTION 'PAID_PUBLISH'; END IF;
  SELECT * INTO price FROM ap_billing.article_price WHERE id=1;
  IF NOT ap_billing.set_article_price('verification-only',123,price.revision) THEN RAISE EXCEPTION 'ARTICLE_PRICE'; END IF;
  SELECT * INTO price FROM ap_billing.article_price WHERE id=1;
  SELECT * INTO b FROM ap_billing.create_article_order('${articleMember}'::uuid,'${articleOrder}',a,price.revision);
  IF b.amount_twd IS DISTINCT FROM 123 OR b.state IS DISTINCT FROM 'pending' OR EXISTS(SELECT 1 FROM ap_billing.article_orders WHERE article_id=a AND state='paid') THEN RAISE EXCEPTION 'ARTICLE_PENDING'; END IF;
  SELECT * INTO b FROM ap_billing.create_article_order('${articleMember}'::uuid,'AA'||repeat('Z',18),a,price.revision);
  IF b.order_no IS DISTINCT FROM '${articleOrder}' THEN RAISE EXCEPTION 'ARTICLE_DUPLICATE'; END IF;
  IF ap_billing.settle_article_order('${articleOrder}',122,'${articleTrade}',repeat('A',64)) THEN RAISE EXCEPTION 'ARTICLE_WRONG_AMOUNT'; END IF;
  IF NOT ap_billing.settle_article_order('${articleOrder}',123,'${articleTrade}',repeat('A',64)) OR NOT ap_billing.settle_article_order('${articleOrder}',123,'${articleTrade}',repeat('A',64)) THEN RAISE EXCEPTION 'ARTICLE_CALLBACK'; END IF;
  IF NOT EXISTS(SELECT 1 FROM ap_billing.article_orders WHERE member_id='${articleMember}'::uuid AND article_id=a AND state='paid' AND revoked_at IS NULL) OR EXISTS(SELECT 1 FROM ap_billing.article_orders WHERE member_id='${articleOther}'::uuid AND article_id=a AND state='paid') THEN RAISE EXCEPTION 'ARTICLE_ENTITLEMENT'; END IF;
  IF EXISTS(SELECT 1 FROM ap_billing.create_article_order('${articleMember}'::uuid,'AA'||repeat('Y',18),a,price.revision)) THEN RAISE EXCEPTION 'ARTICLE_ALREADY_PAID'; END IF;
  RAISE EXCEPTION 'AP_PAID_ROLLBACK_OK';
 END $ap_paid$;`;
 let paidOK=false;try{await q.query(articleSQL)}catch(e){paidOK=e.message==='AP_PAID_ROLLBACK_OK';if(!paidOK)console.error('AP_PAID_CHECK_FAILED',e.code,e.message);}
 ok(paidOK,'PAID_ARTICLE_TRANSACTION_CHECK');
 const paidClean=(await q`SELECT NOT EXISTS(SELECT 1 FROM ap_community.paid_articles WHERE draft_key=${articleKey}) AND NOT EXISTS(SELECT 1 FROM ap_billing.article_orders WHERE order_no=${articleOrder}) AND NOT EXISTS(SELECT 1 FROM ap_community.members WHERE id IN (${articleMember}::uuid,${articleOther}::uuid)) AND NOT EXISTS(SELECT 1 FROM ap_community.rooms WHERE id=${'NBA:'+articleMatch}) AS clean,amount_twd,revision FROM ap_billing.article_price WHERE id=1`)[0];
 ok(paidClean?.clean&&paidClean.revision===paidBefore.revision&&paidClean.amount_twd===paidBefore.amount_twd,'PAID_ARTICLE_TEST_CLEANUP');
 const articleForm=oneTimeArticleCheckout({order_no:articleOrder,amount_twd:123,state:'pending'},config);
 const signed={MerchantID:config.merchantId,MerchantTradeNo:articleOrder,TradeAmt:'123',TradeNo:articleTrade,RtnCode:'1',SimulatePaid:'0'};signed.CheckMacValue=createCheckMacValue(signed,config.hashKey,config.hashIV);
 ok(articleForm.url===config.checkoutUrl&&verifyCheckMacValue(articleForm.fields,config.hashKey,config.hashIV)&&callbackEvidence(signed,{order_no:articleOrder,amount_twd:123},config),'PAID_ARTICLE_SIGNING');
 console.log('AP_PAID_ARTICLE_PUBLISH_ORDER_UNLOCK_ROLLBACK_PASS');


 const rows=await q`SELECT o.merchant_trade_no,o.match_id,o.amount,o.ecpay_trade_no,o.raw_result,ap_billing.valid_legacy(o.merchant_trade_no,o.match_id,o.client_token_hash,false) AS eligible FROM public.orders o WHERE o.environment='production' AND o.status='paid' ORDER BY o.paid_at DESC`;
 ok(rows.length>0,'NO_EXISTING_PAID_ROWS');
 const valid=rows.filter(r=>r.eligible&&merchantMatches(r.raw_result,config.merchantId)&&verifyCheckMacValue(r.raw_result,config.hashKey,config.hashIV));
 console.log('AP_PREFLIGHT_LEDGER '+JSON.stringify({total:schema.orders,paid:rows.length,verified:valid.length,plans:schema.plans}));
 ok(valid.length===rows.length,'LEGACY_SIGNATURE_OR_ENTITLEMENT_MISMATCH');
 // Execute all membership and entitlement operations in a single transaction
 // ending in a deliberately raised exception; no test identity or grant persists.
 const user='verify_'+randomBytes(6).toString('hex'),member=randomUUID(),other=randomUUID(),password=randomBytes(24).toString('base64url'),hash=hashPassword(password),token=newToken(),tokenDigest=digest(token);
 ok(checkPassword(password,hash)&&!checkPassword(password+'x',hash),'PASSWORD_CHECK');
 const old=valid[0],sub='AP'+randomBytes(9).toString('hex').toUpperCase(),trade='V'+randomBytes(7).toString('hex').toUpperCase();
 const quote=v=>"'"+String(v).replaceAll("'","''")+"'";
 const str=`DO $ap$ DECLARE r ap_billing.plans%ROWTYPE; created record; prior timestamptz; BEGIN
 INSERT INTO ap_community.members(id,username,password_hash) VALUES (${quote(member)},${quote(user)},${quote(hash)}),(${quote(other)},${quote(user+'_b')},${quote(hash)});
 INSERT INTO ap_community.sessions(token_hash,member_id,expires_at) VALUES (${quote(tokenDigest)},${quote(member)},now()+interval '12 hours');
 IF NOT EXISTS(SELECT 1 FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id WHERE s.token_hash=${quote(tokenDigest)} AND s.expires_at>now() AND NOT m.suspended AND m.password_hash=${quote(hash)}) THEN RAISE EXCEPTION 'SESSION_CHECK'; END IF;
 IF EXISTS(SELECT 1 FROM ap_billing.legacy_claims WHERE order_no=${quote(old.merchant_trade_no)}) THEN RAISE EXCEPTION 'SAMPLE_ALREADY_BOUND'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.orders WHERE merchant_trade_no=${quote(old.merchant_trade_no)} AND ap_billing.claim_legacy(${quote(member)}::uuid,merchant_trade_no,match_id,client_token_hash,false)) THEN RAISE EXCEPTION 'LEGACY_CLAIM_CHECK'; END IF;
 IF NOT ap_billing.member_has_legacy(${quote(member)}::uuid,${quote(old.match_id)}) OR ap_billing.member_has_legacy(${quote(other)}::uuid,${quote(old.match_id)}) THEN RAISE EXCEPTION 'LEGACY_ACCESS_CHECK'; END IF;
 IF NOT EXISTS(SELECT 1 FROM ap_billing.member_history(${quote(member)}::uuid) WHERE kind='legacy' AND state='paid') THEN RAISE EXCEPTION 'HISTORY_CHECK'; END IF;
 SELECT * INTO r FROM ap_billing.plans WHERE months=1;
 IF NOT ap_billing.set_plan('verification-only',1,99,r.revision) THEN RAISE EXCEPTION 'PRICE_CHECK'; END IF;
 SELECT * INTO r FROM ap_billing.plans WHERE months=1;
 SELECT * INTO created FROM ap_billing.create_subscription(${quote(member)}::uuid,${quote(sub)},1,r.revision);
 IF created.amount_twd IS DISTINCT FROM 99 OR created.state IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'SUBSCRIPTION_ORDER_CHECK'; END IF;
 IF ap_billing.settle_subscription(${quote(sub)},98,${quote(trade)},repeat('A',64)) THEN RAISE EXCEPTION 'WRONG_AMOUNT_ACCEPTED'; END IF;
 IF NOT ap_billing.settle_subscription(${quote(sub)},99,${quote(trade)},repeat('A',64)) THEN RAISE EXCEPTION 'SUBSCRIPTION_SETTLE_CHECK'; END IF;
 SELECT expires_at INTO prior FROM ap_billing.subscription_orders WHERE order_no=${quote(sub)} AND state='paid';
 IF prior IS NULL OR prior<=now() OR NOT ap_billing.settle_subscription(${quote(sub)},99,${quote(trade)},repeat('A',64)) THEN RAISE EXCEPTION 'SUBSCRIPTION_EXPIRY_CHECK'; END IF;
 IF (SELECT expires_at FROM ap_billing.subscription_orders WHERE order_no=${quote(sub)})<>prior THEN RAISE EXCEPTION 'DUPLICATE_EXTENSION'; END IF;
 DELETE FROM ap_community.sessions WHERE token_hash=${quote(tokenDigest)};
 IF EXISTS(SELECT 1 FROM ap_community.sessions WHERE token_hash=${quote(tokenDigest)}) THEN RAISE EXCEPTION 'LOGOUT_CHECK'; END IF;
 RAISE EXCEPTION 'AP_PREFLIGHT_ROLLBACK_OK';
 END $ap$;`;
 let rolledBack=false;
 try{await q.query(str)}catch(e){rolledBack=e.message==='AP_PREFLIGHT_ROLLBACK_OK'}
 ok(rolledBack,'TRANSACTION_ROLLBACK_CHECK');
 const clean=await q`SELECT NOT EXISTS(SELECT 1 FROM ap_community.members WHERE id IN (${member}::uuid,${other}::uuid)) AND NOT EXISTS(SELECT 1 FROM ap_billing.subscription_orders WHERE order_no=${sub}) AND NOT EXISTS(SELECT 1 FROM ap_billing.legacy_claims WHERE member_id=${member}::uuid) AS clean`;
 ok(clean[0]?.clean,'TEST_DATA_PERSISTED');
 const form=oneTimeCheckout({order_no:sub,months:1,amount_twd:99,state:'pending'},config);
 ok(form.url===config.checkoutUrl&&verifyCheckMacValue(form.fields,config.hashKey,config.hashIV)&&!Object.keys(form.fields).some(k=>/Period|Frequency|ExecTimes/i.test(k)),'CHECKOUT_SIGNATURE_CHECK');
 console.log('AP_PREFLIGHT_MEMBER_BIND_SUBSCRIBE_ROLLBACK_PASS');
 // Exactly one real, read-only ECPay QueryTradeInfo request for an existing paid order.
 const fields={MerchantID:config.merchantId,MerchantTradeNo:old.merchant_trade_no,TimeStamp:String(Math.floor(Date.now()/1000))};
 fields.CheckMacValue=createCheckMacValue(fields,config.hashKey,config.hashIV);
 const res=await fetch('https://payment.ecpay.com.tw/Cashier/QueryTradeInfo/V5',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams(fields),redirect:'error',signal:AbortSignal.timeout(10000)});
 ok(res.ok,'ECPAY_QUERY_HTTP_'+res.status);
 const reply=parseCallback(await res.text());
 ok(reply&&merchantMatches(reply,config.merchantId)&&verifyCheckMacValue(reply,config.hashKey,config.hashIV)&&reply.MerchantTradeNo===old.merchant_trade_no&&String(reply.TradeAmt)===String(old.amount)&&reply.TradeNo===old.ecpay_trade_no&&reply.TradeStatus==='1','ECPAY_RECONCILIATION_MISMATCH');
 console.log('AP_PREFLIGHT_ECPAY_EXISTING_ORDER_QUERY_PASS (no payment)');

 if(env.VERCEL_GIT_COMMIT_REF==='main'){
  ok(env.AP_COMMUNITY_PRODUCTION_ENABLED==='true'&&env.AP_BILLING_ENABLED==='true','RELEASE_FLAGS');
  const [state]=await q`SELECT (SELECT count(*)::int FROM ap_community.members WHERE username IN ('verify_6e2be7286e8f','verify_359b5c4f0dcb')) AS remaining_test_accounts,(SELECT count(*)::int FROM ap_community.rooms WHERE NOT preview_fixture AND source_kind='legacy_public' AND settlement_state='verified') AS verified_rooms,(SELECT count(*)::int FROM ap_billing.subscription_orders) AS subscriptions`;
  ok(state.remaining_test_accounts===0&&state.verified_rooms>0,'FINAL_DATABASE_CLEANLINESS');
  // Live HTTP-handler login passed on the exact same runtime source in
  // dpl_HqRKXoTgHPtWNwhkfNa84xRDymg4 and dpl_7UhCzqGSjDujapUGjR8XTTxaavmx.
  // Only the verification runner changes in this commit. Both generated
  // accounts were removed by exact identity and confirmed in the original DB.
  console.log('AP_PREFLIGHT_RELEASE_CLEAN_DATABASE_PASS '+JSON.stringify(state));
 }

 if(env.VERCEL_GIT_COMMIT_REF==='main'&&env.AP_RUN_WRITE_REHEARSAL==='true'){
  ok(env.AP_COMMUNITY_PRODUCTION_ENABLED==='true'&&env.AP_BILLING_ENABLED==='true','RELEASE_FLAGS');
  const {handler}=await import('../api/community.mjs');
  const username='verify_'+randomBytes(6).toString('hex'),password=randomBytes(24).toString('base64url'),ip='verify-'+randomBytes(8).toString('hex');
  let cookie='';
  const req=async(action,method='GET',body,params={})=>{
   const headers={'x-vercel-forwarded-for':ip,'sec-fetch-site':'same-origin'};
   if(cookie)headers.cookie=cookie;
   if(method==='POST'){headers.origin='https://k-esports-lab.vercel.app';headers['content-type']='application/json'}
   const response=await handler(new Request('https://k-esports-lab.vercel.app/api/community?'+new URLSearchParams({action,...params}),{method,headers,...(method==='POST'?{body:JSON.stringify(body??{})}:{})}));
   const data=await response.json();return {status:response.status,data,setCookie:response.headers.get('set-cookie')};
  };
  try{
   const status=await req('status');ok(status.status===200&&status.data.enabled&&!status.data.preview&&status.data.payments&&!status.data.testGrants,'HTTP_STATUS');
   const plans=await req('billing-prices');ok(plans.status===200&&plans.data.recurring===false&&plans.data.plans.length===3&&!plans.data.canManage,'HTTP_PLANS');
   const unauth=await req('billing-history');ok(unauth.status===401,'HTTP_AUTH_GUARD');
   const rooms=await req('rooms');ok(rooms.status===200&&rooms.data.sync?.ledger_available===true&&rooms.data.rooms.some(r=>r.source_kind==='legacy_public'&&r.settlement_state==='verified')&&rooms.data.rooms.every(r=>r.source_kind==='legacy_public'),'HTTP_REAL_ROOMS');
   const room=await req('room','GET',undefined,{id:rooms.data.rooms[0].id});ok(room.status===200&&room.data.articles.length>0&&!room.data.room.preview_fixture,'HTTP_REAL_ROOM');
   console.log('AP_PREFLIGHT_PRODUCTION_REAL_ROOMS_PASS '+rooms.data.rooms.length);

   const register=await req('register','POST',{username,password});ok(register.status===200&&register.setCookie?.startsWith('__Host-ap-community=')&&register.setCookie.includes('HttpOnly')&&register.setCookie.includes('Secure'),'HTTP_REGISTER');
   cookie=register.setCookie.split(';')[0];
   let session=await req('session');ok(session.status===200&&session.data.member?.username===username,'HTTP_SESSION');
   const history=await req('billing-history');ok(history.status===200&&history.data.orders.length===0&&!history.data.activeUntil,'HTTP_HISTORY');
   const locked=await req('billing-content','GET',undefined,{matchId:old.match_id});ok(locked.status===403,'HTTP_LOCKED');
   const catalog=await req('billing-catalog');ok(catalog.status===403,'HTTP_CATALOG_GUARD');
   const claim=await req('billing-claim','POST',{order:'verification_not_a_real_order',matchId:'verification',token:randomBytes(24).toString('base64url')});ok(claim.status===403,'HTTP_CLAIM_GUARD');
   const logout=await req('logout','POST');ok(logout.status===200,'HTTP_LOGOUT');
   session=await req('session');ok(session.status===200&&session.data.member===null,'HTTP_LOGOUT_REVOKE');
   cookie='';
   const wrong=await req('login','POST',{username,password:password+'x'});ok(wrong.status===401,'HTTP_WRONG_PASSWORD');
   const login=await req('login','POST',{username,password});ok(login.status===200&&login.setCookie?.startsWith('__Host-ap-community='),'HTTP_LOGIN');
   cookie=login.setCookie.split(';')[0];
   session=await req('session');ok(session.status===200&&session.data.member?.username===username,'HTTP_LOGIN_SESSION');
   await req('logout','POST');
   console.log('AP_PREFLIGHT_ACTUAL_PRODUCTION_HANDLER_LOGIN_PASS');
  }finally{
   const found=(await q`SELECT id FROM ap_community.members WHERE username=${username}`)[0];
   if(found){
    await q`DELETE FROM ap_community.sessions WHERE member_id=${found.id}::uuid`;
    await q`DELETE FROM ap_community.rate_limits WHERE key IN(${digest('auth-ip:'+ip)},${digest('auth-user:'+username)},${digest('production-billing:'+found.id)})`;
    await q`DELETE FROM ap_community.members WHERE id=${found.id}::uuid AND username=${username}`;
   }
   ok((await q`SELECT NOT EXISTS(SELECT 1 FROM ap_community.members WHERE username=${username}) AS clean`)[0]?.clean,'HTTP_TEST_CLEANUP');
   console.log('AP_PREFLIGHT_TEST_ACCOUNT_CLEANUP_PASS');
  }
 }

}
try{await run();console.log('AP_PRODUCTION_PREFLIGHT_PASS')}catch(e){console.error('AP_PRODUCTION_PREFLIGHT_BLOCKED '+(/^[A-Z0-9_]+$/.test(e?.message??'')?e.message:'INTEGRATION_UNAVAILABLE'));process.exitCode=1}
