// Same-origin gateway: Neon credentials and JWT never enter JS in the browser.
// See Neon Auth / Data API docs. This adapter remains disabled until isolated configuration is verified.
import {MemberError,reject,assertMember} from './analyst-member-core.mjs';
import {analystDeploymentAllowed} from './analyst-deployment-scope.mjs';
export const COOKIE='__Host-ap-members';
const sessionName=/^(?:__Secure-|__Host-)?(?:better-auth|neon-auth)\.session_token$/;
const sessionValue=/^[\x21-\x3a\x3c-\x7e]{1,4096}$/; // no semicolon, spaces or controls
function endpoint(str,type){
 try{const u=new URL(str);if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||!new RegExp('^[a-z0-9-]+\\.'+type+'\\.[a-z0-9.-]+\\.neon\\.tech$','i').test(u.hostname))return null;
 const path=u.pathname.replace(/\/$/,'');if(type==='neonauth'&&!path.endsWith('/auth'))return null;if(type==='apirest'&&!path.endsWith('/rest/v1'))return null;return u.origin+path;}catch{return null;}
}
export const recoveryAddress=value=>typeof value==='string'&&value.length<=254&&/^\S+@\S+\.\S+$/.test(value.trim())?value.trim().toLowerCase():null;
export function config(env){
 if(env.AP_MEMBER_ENABLED!=='true'||!analystDeploymentAllowed(env))return null;
 const auth=endpoint(env.AP_MEMBER_AUTH_URL,'neonauth'),data=endpoint(env.AP_MEMBER_DATA_URL,'apirest');
 try{const o=new URL(env.AP_MEMBER_ORIGIN);if(o.protocol!=='https:'||o.origin!==env.AP_MEMBER_ORIGIN||o.username||o.password||!auth||!data)return null;return {auth,data,origin:o.origin,recoveryEmail:recoveryAddress(env.AP_MEMBER_RECOVERY_EMAIL)};}catch{return null;}
}
export function encodeSession(cookies){
 for(const raw of cookies){const pair=raw.split(';',1)[0],i=pair.indexOf('=');if(i<1)continue;const name=pair.slice(0,i),value=pair.slice(i+1);
  if(sessionName.test(name)&&sessionValue.test(value)&&value!=='deleted')return Buffer.from(pair).toString('base64url');
 }
 reject('SESSION_UNAVAILABLE',502);
}
export function decodeSession(header=''){
 const hits=String(header).split(';').map(x=>x.trim()).filter(x=>x.startsWith(COOKIE+'='));
 if(hits.length!==1)return null;const encoded=hits[0].slice(COOKIE.length+1);if(!/^[A-Za-z0-9_-]{1,6000}$/.test(encoded))return null;
 const pair=Buffer.from(encoded,'base64url').toString('utf8'),i=pair.indexOf('=');if(i<1||!sessionName.test(pair.slice(0,i))||!sessionValue.test(pair.slice(i+1)))return null;return pair;
}
export const sessionCookie=(encoded='')=>COOKIE+'='+encoded+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+(encoded?'3600':'0');
const jsonHeaders={'content-type':'application/json','accept':'application/json'};
async function readJson(response){try{return await response.json();}catch{reject('UPSTREAM_UNAVAILABLE',502);}}
export function adapter(c,fetcher=fetch){
 async function request(url,options={}){
  try{return await fetcher(url,{...options,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});}catch{reject('UPSTREAM_UNAVAILABLE',502);}
 }
 async function signIn(email,password){
  const res=await request(c.auth+'/sign-in/email',{method:'POST',headers:{...jsonHeaders,origin:c.origin},body:JSON.stringify({email,password})});
  if(!res.ok)reject(res.status===429?'TRY_LATER':'SIGN_IN_FAILED',res.status===429?429:401);
  const encoded=encodeSession(res.headers.getSetCookie());return encoded;
 }
 // Restricted to one pre-provisioned recovery address in the Preview environment.
 // Never expose the address or the OTP in responses, URLs, or logs.
 async function requestPasswordCode(email){
  if(!c.recoveryEmail||email!==c.recoveryEmail)return;
  const res=await request(c.auth+'/email-otp/request-password-reset',{method:'POST',headers:{...jsonHeaders,origin:c.origin},body:JSON.stringify({email})});
  if(!res.ok)reject(res.status===429?'TRY_LATER':'RECOVERY_UNAVAILABLE',res.status===429?429:502);
 }
 async function resetPassword(email,otp,password){
  if(!c.recoveryEmail||email!==c.recoveryEmail)reject('RECOVERY_CODE_INVALID',400);
  const res=await request(c.auth+'/email-otp/reset-password',{method:'POST',headers:{...jsonHeaders,origin:c.origin},body:JSON.stringify({email,otp,password})});
  if(!res.ok)reject(res.status===429?'TRY_LATER':res.status>=500?'RECOVERY_UNAVAILABLE':'RECOVERY_CODE_INVALID',res.status===429?429:res.status>=500?502:400);
 }
 async function signOut(cookie){
  if(!cookie)return;
  const res=await request(c.auth+'/sign-out',{method:'POST',headers:{...jsonHeaders,origin:c.origin,cookie},body:'{}'});
  if(!res.ok&&res.status!==401)reject('SIGN_OUT_FAILED',502);
 }
 async function authenticate(cookie){
  if(!cookie)reject('SIGN_IN_REQUIRED',401);
  const res=await request(c.auth+'/get-session',{headers:{accept:'application/json',origin:c.origin,cookie}});
  if(!res.ok)reject(res.status>=500?'UPSTREAM_UNAVAILABLE':'SIGN_IN_REQUIRED',res.status>=500?502:401);
  const body=await readJson(res),token=res.headers.get('set-auth-jwt'),id=body?.user?.id;
  if(typeof id!=='string'||!id||id.length>200||typeof token!=='string'||!/^[-\w]+\.[-\w]+\.[-\w]+$/.test(token))reject('SIGN_IN_REQUIRED',401);
  async function db(table,{method='GET',params={},body}={}){
   const u=new URL(c.data+'/'+table);for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
   const response=await request(u.toString(),{method,headers:{...jsonHeaders,authorization:'Bearer '+token,...(method==='GET'?{}:{prefer:'return=representation'})},...(body===undefined?{}:{body:JSON.stringify(body)})});
   if(!response.ok){
    // Safe diagnostic: never log request content, email, credentials, headers or upstream details.
    let details={};try{details=await response.json();}catch{}
    const message=typeof details?.message==='string'?details.message:'';
    const kind=/row.level security/i.test(message)?'row_policy':/permission denied for table/i.test(message)?'table_permission':/permission denied for function/i.test(message)?'function_permission':/permission denied for schema/i.test(message)?'schema_permission':/permission denied for sequence/i.test(message)?'sequence_permission':/membership required/i.test(message)?'member_guard':/invalid owner or state/i.test(message)?'owner_guard':/immutable or stale/i.test(message)?'version_guard':/invalid .* transition/i.test(message)?'transition_guard':'other';
    console.warn('AP member data error',{method,table,status:response.status,code:typeof details?.code==='string'&&/^[A-Z0-9]{5,10}$/.test(details.code)?details.code:'unknown',kind});
    if(table.startsWith('rpc/ap_release_')){
     const allowed={ACCOUNT_MANAGER_REQUIRED:403,RELEASE_STALE:409,RELEASE_NOT_READY:409};
     if(Object.hasOwn(allowed,message))reject(message,allowed[message]);
     if(response.status===404)reject('RELEASE_SERVICE_UNAVAILABLE',503);
    }
    if(table.startsWith('rpc/ap_account_')){
     const allowed={ACCOUNT_MANAGER_REQUIRED:403,PROTECTED_ACCOUNT:403,INVALID_ACCOUNT_INPUT:400,AUTH_IDENTITY_NOT_FOUND:404,ACCOUNT_ALREADY_EXISTS:409,ACCOUNT_LIMIT:409,STALE_ACCOUNT:409,ACCOUNT_HISTORY_LOCKED:409,NO_ACCOUNT_CHANGE:400,SUSPEND_BEFORE_ROLE_CHANGE:400};
     if(Object.hasOwn(allowed,message))reject(message,allowed[message]);
     if(details.code==='23505')reject('ACCOUNT_ALREADY_EXISTS',409);
     if(response.status===404)reject('ACCOUNT_SERVICE_UNAVAILABLE',503);
    }
    reject(response.status===401?'SIGN_IN_REQUIRED':response.status===403?'NOT_AUTHORIZED':response.status===409?'STALE_VERSION':'DATA_UNAVAILABLE',response.status===401?401:response.status===403?403:response.status===409?409:502);
   }
   const result=await readJson(response);if(!Array.isArray(result))reject('DATA_UNAVAILABLE',502);return result;
  }
  const fields='id,owner_id,request,state,version,review_note,reviewed_by,updated_at,planned_publish_at';
  // RLS limits members to their own membership; never trust client claims.
  const members=await db('ap_analyst_members',{params:{select:'user_id,analyst_id,role,active',limit:'2'}});
  if(members.length!==1||members[0].user_id!==id)reject('NOT_AUTHORIZED',403);
  const member=assertMember(members[0]);
  const one=(rows)=>{if(rows.length!==1)reject('STALE_VERSION',409);return rows[0];};
  const store={
   accountCapability:async()=>{try{const r=await db('rpc/ap_account_capability',{method:'POST',body:{}});return r.length===1&&r[0].enabled===true;}catch(e){if(e.message==='ACCOUNT_SERVICE_UNAVAILABLE')return false;throw e;}},
   releaseReceipts:()=>db('rpc/ap_release_receipts',{method:'POST',body:{}}),
   releaseConfirm:async(id,version)=>one(await db('rpc/ap_release_confirm',{method:'POST',body:{p_request_id:id,p_version:version}})),
   accountRoster:()=>db('rpc/ap_account_roster',{method:'POST',body:{}}),
   accountHistory:()=>db('rpc/ap_account_history',{method:'POST',body:{}}),
   accountMutate:async(action,body)=>one(await db(action==='account-open'?'rpc/ap_account_open':'rpc/ap_account_change',{method:'POST',body})),
   list:()=>db('ap_analyst_requests',{params:{select:fields,order:'updated_at.desc',limit:'100'}}),
   ownRows:()=>db('ap_analyst_requests',{params:{select:fields,owner_id:'eq.'+member.user_id,order:'updated_at.desc',limit:'100'}}),
   insertMany:body=>db('ap_analyst_requests',{method:'POST',params:{select:fields},body}),
   one:async(id)=>{const r=await db('ap_analyst_requests',{params:{select:fields,id:'eq.'+id,limit:'1'}});return r[0]??null;},
   insert:async(body)=>one(await db('ap_analyst_requests',{method:'POST',params:{select:fields},body})),
   patch:async(id,ver,body)=>one(await db('ap_analyst_requests',{method:'PATCH',params:{select:fields,id:'eq.'+id,version:'eq.'+ver},body}))
  };
  return {member,store};
 }
 return {signIn,signOut,authenticate,requestPasswordCode,resetPassword};
}



