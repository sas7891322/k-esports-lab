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
