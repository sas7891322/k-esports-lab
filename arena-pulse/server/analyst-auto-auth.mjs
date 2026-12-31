import {analystDeploymentAllowed} from './analyst-deployment-scope.mjs';
import {timingSafeEqual} from 'node:crypto';
export function authorizedSettlementMachine(req,env,origin){
 if(!analystDeploymentAllowed(env)||!origin||new URL(req.url).origin!==origin||req.method!=='POST'||req.headers.has('origin')||req.headers.has('sec-fetch-site')||req.headers.has('cookie')&&!req.headers.get('cookie').split(';').every(x=>/^_+vercel_[A-Za-z0-9_-]+=[^;\s,]{1,8192}$/.test(x.trim())))return false;
 const expected=env.AP_SETTLEMENT_CRON_TOKEN,actual=req.headers.get('authorization');
 return typeof expected==='string'&&/^[a-f0-9]{64}$/.test(expected)&&typeof actual==='string'&&/^Bearer [a-f0-9]{64}$/.test(actual)&&timingSafeEqual(Buffer.from(actual.slice(7)),Buffer.from(expected));
}
