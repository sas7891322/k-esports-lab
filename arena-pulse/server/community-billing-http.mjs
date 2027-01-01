// Candidate production-only routing. Production community auth/session store must be
// provisioned independently; this path never accepts preview cookies or fixture IDs.
import {neon} from '@neondatabase/serverless';
import {getEcpayConfig} from '../../api/_lib/ecpay.js';
import {config as analystConfig,adapter as analystAdapter,decodeSession} from './analyst-neon-adapter.mjs';
import {existingAnalystIdentity} from './community-legacy-bridge.mjs';
import {digest,validToken,validPriceInput,productionCommunityConfig} from './community-core.mjs';
import {makeProductionBilling} from './community-billing-production.mjs';
import {parseCallback,productionBillingEnabled} from './community-billing-core.mjs';
const ORIGIN='https://k-esports-lab.vercel.app';
const COOKIE='__Host-ap-community';
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const plain=(value,status=200)=>new Response(value,{status,headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store'}});
async function read(req,max){const reader=req.body?.getReader();if(!reader)throw Error('INVALID_INPUT');let n=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error('INVALID_INPUT')}parts.push(value)}return Buffer.concat(parts,n).toString('utf8');}
async function currentMember(req,q){
 const token=(req.headers.get('cookie')??'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
 if(!validToken(token))return null;
 const r=(await q`SELECT m.id FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id WHERE s.token_hash=${digest(token)} AND s.expires_at>now() AND NOT m.suspended`)[0];
 return r?{id:r.id,active:true,production:true}:null;
}
export async function productionBillingRequest(req,env=process.env){
 const u=new URL(req.url),a=u.searchParams.get('action'),config=getEcpayConfig();
 if(u.origin!==ORIGIN||!productionBillingEnabled(env,config)||!env.DATABASE_URL)return json({error:'NOT_FOUND'},404);
 try{
  const q=neon(env.DATABASE_URL,{fetchOptions:{signal:AbortSignal.timeout(8000)}}),billing=makeProductionBilling({q,env,config});
  if(a==='billing-callback'){
   if(req.method!=='POST'||!/^application\/x-www-form-urlencoded(?:;|$)/i.test(req.headers.get('content-type')??''))return plain('0|Error',400);
   const fields=parseCallback(await read(req,16384));return await billing.callback(fields)?plain('1|OK'):plain('0|Error',400);
  }
  if(!['GET','POST'].includes(req.method))return json({error:'METHOD_NOT_ALLOWED'},405);
  const site=req.headers.get('sec-fetch-site');if(site&&!['same-origin','none'].includes(site))return json({error:'ORIGIN_DENIED'},403);
  if(req.method==='POST'&&(req.headers.get('origin')!==ORIGIN||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')??'')))return json({error:'ORIGIN_DENIED'},403);
  if(req.method==='GET'&&a==='billing-prices'){let manager=false;try{manager=(await existingAnalystIdentity({req,env,config:analystConfig,adapter:analystAdapter,decodeSession}))?.canManagePrices===true}catch{}return json({plans:await q`SELECT months,amount_twd,revision FROM ap_billing.plans ORDER BY months`,recurring:false,canManage:manager});}
  if(req.method==='POST'&&a==='billing-set-price'){
   const actor=await existingAnalystIdentity({req,env,config:analystConfig,adapter:analystAdapter,decodeSession});
   if(!actor?.canManagePrices)return json({error:'FORBIDDEN'},403);
   const b=JSON.parse(await read(req,4096));if(!validPriceInput(b))return json({error:'INVALID_INPUT'},400);
   const r=(await q`SELECT ap_billing.set_plan(${actor.subject},${b.months},${b.amount},${b.revision}) AS ok`)[0];
   return r?.ok?json({ok:true}):json({error:'PRICE_CONFLICT'},409);
  }
  if(!productionCommunityConfig(env))return json({error:'NOT_FOUND'},404);
  const mq=q,member=await currentMember(req,mq);if(!member)return json({error:'SIGN_IN_REQUIRED'},401);
  if(req.method==='GET'&&a==='billing-history')return json({orders:await billing.history(member),activeUntil:await billing.activeUntil(member),recurring:false});
  if(req.method==='GET'&&a==='billing-catalog'){
   if(!await billing.activeUntil(member))return json({error:'LOCKED'},403);
   const matches=await q`SELECT id,COALESCE(data->>'homeTeam',data->>'home',data->>'teamA','') AS home,COALESCE(data->>'awayTeam',data->>'away',data->>'teamB','') AS away,COALESCE(data->>'league','') AS league,COALESCE(data->>'date',data->>'startTime','') AS date FROM public.matches WHERE data->>'premium'='true' AND (data->>'analysisPublished' IS DISTINCT FROM 'false' OR data->>'status'='finished') ORDER BY COALESCE(data->>'date',data->>'startTime','') DESC,id LIMIT 100`;
   return json({matches});
  }
  if(req.method==='GET'&&a==='billing-content'){
   const id=u.searchParams.get('matchId');if(typeof id!=='string'||!/^[A-Za-z0-9:_-]{1,120}$/.test(id))return json({error:'INVALID_INPUT'},400);
   if(!await billing.activeUntil(member)&&!await billing.hasLegacy(member,id))return json({error:'LOCKED'},403);
   const m=(await q`SELECT data FROM public.matches WHERE id=${id} AND data->>'premium'='true'`)[0]?.data;
   if(!m)return json({error:'NOT_FOUND'},404);
   if(m.analysisPublished===false&&m.status!=='finished')return json({error:'ANALYSIS_NOT_PUBLISHED'},409);
   return json({matchId:id,content:{conditions:m.conditions||'',risk:m.risk||'',keyPoint:m.keyPoint||m.matchup||'',recommendationPrimary:m.recommendationPrimary||'',prediction:m.prediction||''}});
  }
  if(req.method!=='POST')return json({error:'NOT_FOUND'},404);
  const b=JSON.parse(await read(req,4096));if(!b||typeof b!=='object'||Array.isArray(b))return json({error:'INVALID_INPUT'},400);
  // Rate limit at the authenticated member boundary; no extra dependency.
  const key=digest('production-billing:'+member.id);
  const r=(await mq`INSERT INTO ap_community.rate_limits AS rl(key,window_start,attempts) VALUES(${key},now(),1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN rl.window_start<now()-interval '1 hour' THEN 1 ELSE rl.attempts+1 END,window_start=CASE WHEN rl.window_start<now()-interval '1 hour' THEN now() ELSE rl.window_start END RETURNING attempts`)[0];
  if(!r||r.attempts>12)return json({error:'TRY_LATER'},429);
  if(a==='billing-claim'&&Object.keys(b).sort().join(',')==='matchId,order,token')return await billing.claim(member,b)?json({ok:true}):json({error:'BIND_DENIED'},403);
  if(a==='billing-checkout'&&Object.keys(b).sort().join(',')==='months,revision')return json(await billing.checkout(member,b.months,b.revision));
  return json({error:'INVALID_INPUT'},400);
 }catch{return a==='billing-callback'?plain('0|Error',503):json({error:'BILLING_UNAVAILABLE'},503);}
}
