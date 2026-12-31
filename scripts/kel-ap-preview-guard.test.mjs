import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dbReady,sql} from '../api/_lib/db.js';
import {getEcpayConfig} from '../api/_lib/ecpay.js';
import {authReady} from '../api/_lib/auth.js';
test('KEL preview rejects any inherited real database, payment or admin settings',()=>{
 const before={...process.env};
 try{
 Object.assign(process.env,{VERCEL_ENV:'preview',DATABASE_URL:'postgresql://fake:fake@db.invalid/db',ECPAY_ENV:'production',PUBLIC_SITE_URL:'https://example.invalid',ECPAY_MERCHANT_ID:'fixture',ECPAY_HASH_KEY:'fixture',ECPAY_HASH_IV:'fixture',ADMIN_PASSWORD:'fixture',SESSION_SECRET:'fixture'});
 assert.equal(dbReady(),false);assert.throws(()=>sql(),/DATABASE_URL is not configured/);
 assert.equal(getEcpayConfig().configured,false);assert.equal(getEcpayConfig().mode,'disabled');assert.equal(authReady(),false);
 process.env.VERCEL_ENV='production';assert.equal(dbReady(),true);assert.equal(getEcpayConfig().configured,true);assert.equal(authReady(),true);
 }finally{for(const k of Object.keys(process.env))if(!(k in before))delete process.env[k];Object.assign(process.env,before);}
});

import {directConfig} from '../arena-pulse/server/analyst-direct-gateway.mjs';
const env={VERCEL_ENV:'preview',VERCEL_GIT_REPO_OWNER:'sas7891322',VERCEL_GIT_REPO_SLUG:'k-esports-lab',VERCEL_GIT_COMMIT_REF:'arena-pulse-migration',AP_KEL_MIGRATION_ENABLED:'true',AP_MEMBER_ORIGIN:'https://k-esports-lab-git-arena-pulse-migration-zk98.vercel.app'};
const uri=role=>'postgresql://'+role+':synthetic@ep-test.c-6.ap-southeast-1.aws.neon.tech/neondb?sslmode=require';
test('KEL gateway credentials are scoped by environment and cannot reuse the original shared secret',()=>{
 assert.ok(directConfig({...env,AP_DIRECT_DATABASE_URL:uri('ap_kel_preview_gateway')}));
 assert.equal(directConfig({...env,AP_DIRECT_DATABASE_URL:uri('ap_direct_gateway')}),null);
 assert.equal(directConfig({...env,AP_DIRECT_DATABASE_URL:uri('ap_kel_production_gateway')}),null);
 const prod={...env,VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',AP_MEMBER_ORIGIN:'https://k-esports-lab.vercel.app',AP_KEL_PRODUCTION_APPROVED:'true'};
 assert.ok(directConfig({...prod,AP_DIRECT_DATABASE_URL:uri('ap_kel_production_gateway')}));
 assert.equal(directConfig({...prod,AP_DIRECT_DATABASE_URL:uri('ap_kel_preview_gateway')}),null);
 assert.equal(directConfig({...prod,AP_KEL_PRODUCTION_APPROVED:'false',AP_DIRECT_DATABASE_URL:uri('ap_kel_production_gateway')}),null);
 assert.equal(directConfig({...env,AP_MEMBER_ORIGIN:'https://wrong.invalid',AP_DIRECT_DATABASE_URL:uri('ap_kel_preview_gateway')}),null);
});
