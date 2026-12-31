// Dedicated Worker; no public execution or database credential.
const target='https://arena-pulse-git-analyst-center-development-zk98.vercel.app/api/analyst-members?action=direct-auto-settlement';
async function previewCookie(env,fetcher){
 const root=new URL('/',target);root.searchParams.set('_vercel_share',env.AP_VERCEL_PREVIEW_SHARE);
 const jar=new Map();let url=root;
 for(let step=0;step<4;step++){
  const cookie=[...jar.values()].join('; ');
  const r=await fetcher(url.toString(),{method:'GET',redirect:'manual',headers:cookie?{cookie}:{}});
  const entries=typeof r.headers.getSetCookie==='function'?r.headers.getSetCookie():r.headers.getAll('Set-Cookie');
  for(const entry of entries){const pair=entry.split(';',1)[0];if(/^_+vercel_[A-Za-z0-9_-]+=[^;\s,]{1,8192}$/.test(pair))jar.set(pair.split('=',1)[0],pair);}
  if(r.ok&&jar.size){await r.body?.cancel();return [...jar.values()].join('; ');}
  if(![302,303,307,308].includes(r.status))throw Error('PREVIEW_AUTH_HTTP_'+r.status);
  const next=new URL(r.headers.get('location')??'',url);
  if(next.origin!==root.origin||next.pathname!=='/'||[...next.searchParams.keys()].some(k=>k!=='_vercel_share'))throw Error('UNEXPECTED_PREVIEW_REDIRECT');
  url=next;
 }
 throw Error('PREVIEW_AUTH_REDIRECT_LIMIT');
}
export async function run(env,fetcher=fetch){
 if(!/^[a-f0-9]{64}$/.test(env.AP_SETTLEMENT_CRON_TOKEN??''))throw Error('SETTLEMENT_TOKEN_MISSING');
 if(typeof env.AP_VERCEL_PREVIEW_SHARE!=='string'||!env.AP_VERCEL_PREVIEW_SHARE)throw Error('PREVIEW_SHARE_MISSING');
 const cookie=await previewCookie(env,fetcher);
 let cursor=null,scanned=0,written=0,held=0;
 for(let i=0;i<40;i++){
  const res=await fetcher(target,{method:'POST',redirect:'manual',headers:{authorization:'Bearer '+env.AP_SETTLEMENT_CRON_TOKEN,'content-type':'application/json',cookie},body:JSON.stringify({cursor})});
  if(!res.ok)throw Error('SETTLEMENT_HTTP_'+res.status);
  const r=await res.json();
  if(!Number.isSafeInteger(r.scanned)||!Number.isSafeInteger(r.written)||!Number.isSafeInteger(r.held)||!Object.hasOwn(r,'next'))throw Error('SETTLEMENT_RESPONSE');
  scanned+=r.scanned;written+=r.written;held+=r.held;
  if(r.next===null)return {scanned,written,held,source:r.source,confirmed:r.confirmed};
  if(!r.next?.asOf||!r.next?.beforeAt||!r.next?.beforeId||JSON.stringify(r.next)===JSON.stringify(cursor))throw Error('SETTLEMENT_CURSOR');
  cursor=r.next;
 }
 throw Error('SETTLEMENT_PAGE_LIMIT');
}
export default {
 async scheduled(_event,env){console.log('analyst settlement started');try{const r=await run(env);console.log('analyst settlement',r);}catch(e){console.error('analyst settlement failed',e.message);throw e;}},
 async fetch(){return new Response('Not found',{status:404});}
};
