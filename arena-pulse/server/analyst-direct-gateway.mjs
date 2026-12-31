import {analystDeploymentAllowed} from './analyst-deployment-scope.mjs';
// Narrow connection credential: no table grants, only nine dedicated SQL RPCs.
// Never import the credential into public JS; no Git write access.
import {reject} from './analyst-member-core.mjs';
export function directConfig(env){
 if(!analystDeploymentAllowed(env))return null;
 const expectedRole=env.VERCEL_GIT_REPO_SLUG==='k-esports-lab'?(env.VERCEL_ENV==='production'?'ap_kel_production_gateway':'ap_kel_preview_gateway'):'ap_direct_gateway';
 try{const u=new URL(env.AP_DIRECT_DATABASE_URL);if(!['postgres:','postgresql:'].includes(u.protocol)||u.username!==expectedRole||!u.password||!/^ep-[a-z0-9-]+\.[a-z0-9.-]+\.neon\.tech$/.test(u.hostname)||u.pathname!=='/neondb'||u.searchParams.get('sslmode')!=='require')return null;return u.toString();}catch{return null;}
}
export async function directGateway(env,connect){
 const url=directConfig(env);if(!url)return null;
 const sql=connect?await connect(url):(await import('@neondatabase/serverless')).neon(url,{fetchOptions:{signal:AbortSignal.timeout(8000)}});
 async function query(statement,params=[]){
  try{return await sql.query(statement,params);}catch(e){
   const codes={DIRECT_FORBIDDEN:403,DIRECT_STALE:409,DIRECT_NOT_READY:409,DIRECT_HISTORY_CURSOR:400,DIRECT_SETTLEMENT_INVALID:400,DIRECT_SETTLEMENT_STALE:409,NICKNAME_FORBIDDEN:403,NICKNAME_INVALID:400};
   if(Object.hasOwn(codes,e.message))reject(e.message,codes[e.message]);
   if(e.code==='23505')reject(statement.includes('ap_direct_set_nickname')?'NICKNAME_TAKEN':'DIRECT_DUPLICATE',409);
   if(statement.includes('ap_direct_nicknames')||statement.includes('ap_direct_set_nickname'))reject('NICKNAME_UNAVAILABLE',503);
   // Safe allowlisted diagnostic only: never emit URL, credentials, SQL parameters, or raw upstream messages.
   const category=e.code==='28P01'||e.code==='28000'?'DIRECT_CONNECTION_AUTH':e.code==='42501'?'DIRECT_CONNECTION_PERMISSION':e.code==='3D000'||e.code==='42883'||e.code==='42P01'?'DIRECT_SCHEMA_UNAVAILABLE':'DIRECT_CONNECTION_UNAVAILABLE';
   if(statement.startsWith('SELECT * FROM public.ap_direct_history_page(')||statement.startsWith('SELECT * FROM public.ap_direct_record_settlements(')||statement.startsWith('SELECT * FROM public.ap_direct_record_auto_settlements(')){if(category==='DIRECT_SCHEMA_UNAVAILABLE')reject('DIRECT_HISTORY_SCHEMA_PENDING',503);reject(category,503);}
   if(statement==='SELECT * FROM public.ap_direct_feed()')reject(category,503);
   reject('DIRECT_UNAVAILABLE',503);
  }
 }
 return {
  nicknames:()=>query('SELECT * FROM public.ap_direct_nicknames()'),
  setNickname:(actor,name)=>query('SELECT * FROM public.ap_direct_set_nickname($1,$2)',[actor,name]),
  publish:(actor,id,version,request,match)=>query('SELECT * FROM public.ap_direct_publish($1,$2::uuid,$3::integer,$4::jsonb,$5::jsonb)',[actor,id,version,JSON.stringify(request),JSON.stringify(match)]),
  feed:()=>query('SELECT * FROM public.ap_direct_feed()'),
  history:(asOf,beforeAt,beforeId)=>query('SELECT * FROM public.ap_direct_history_page($1::timestamptz,$2::timestamptz,$3::uuid)',[asOf,beforeAt,beforeId]),
  recordAutoSettlements:items=>query('SELECT * FROM public.ap_direct_record_auto_settlements($1::jsonb)',[JSON.stringify(items)]),
  recordSettlements:(actor,items)=>query('SELECT * FROM public.ap_direct_record_settlements($1,$2::jsonb)',[actor,JSON.stringify(items)]),
  status:actor=>query('SELECT * FROM public.ap_direct_status($1)',[actor]),
  hide:(actor,id,reason)=>query('SELECT * FROM public.ap_direct_hide($1,$2::uuid,$3)',[actor,id,reason])
 };
}

