// Production identity bridge: a live Neon Auth session is the only source of staff privilege.
import {config,adapter,decodeSession,sessionCookie,COOKIE} from './analyst-neon-adapter.mjs';
import {productionCommunityConfig,communityCookieName,digest,validToken,hashPassword,newToken} from './community-core.mjs';
export const staffSubject=id=>digest('arena-pulse-staff-v1:'+id);
export const tokenFrom=(req,name)=>{const hits=(req.headers.get('cookie')??'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='));return hits.length===1?hits[0].slice(name.length+1):null;};
export async function verifiedStaff(req,env=process.env,fetcher=fetch){
 const c=config(env),cookie=decodeSession(req.headers.get('cookie')??'');
 if(!productionCommunityConfig(env)||!c||new URL(req.url).origin!==c.origin||!cookie)return null;
 try{const {member,store}=await adapter(c,fetcher).authenticate(cookie);
  const manager=member.role==='admin'&&await store.accountCapability()===true;
  return {subject:staffSubject(member.user_id),accountRole:manager?'admin':member.role==='analyst'?'analyst':'reviewer',role:manager?'moderator':member.role==='analyst'?'analyst':'member'};
 }catch(e){if(e.status===401||e.status===403)return null;throw e;}
}
export async function staffMember(q,staff){
 let r=(await q`SELECT m.id,m.username,m.suspended,m.muted_until,l.provisioned FROM ap_community.staff_links l JOIN ap_community.members m ON m.id=l.member_id WHERE l.subject=${staff.subject}`)[0];
 if(!r){const username='staff_'+newToken().slice(0,18),hash=hashPassword(newToken());await q`SELECT ap_community.staff_provision(${staff.subject},${username},${hash})`;r=(await q`SELECT m.id,m.username,m.suspended,m.muted_until,l.provisioned FROM ap_community.staff_links l JOIN ap_community.members m ON m.id=l.member_id WHERE l.subject=${staff.subject}`)[0];}
 return !r||r.suspended?null:{...r,role:staff.role,accountRole:staff.accountRole,staffSubject:staff.subject,linked:!r.provisioned};
}
export async function resolveCommunityMember(req,q,env=process.env,fetcher=fetch){
 const prod=env.VERCEL_ENV==='production';
 if(prod&&tokenFrom(req,COOKIE)!==null){const staff=await verifiedStaff(req,env,fetcher);return staff?staffMember(q,staff):null;}
 const token=tokenFrom(req,communityCookieName(prod));
 if(!validToken(token))return null;
 const r=(await q`SELECT m.id,m.username,m.suspended,m.muted_until,COALESCE(r.role,'member') AS role FROM ap_community.sessions s JOIN ap_community.members m ON m.id=s.member_id LEFT JOIN ap_community.member_roles r ON r.member_id=m.id WHERE s.token_hash=${digest(token)} AND s.expires_at>now() AND NOT m.suspended`)[0];
 return r??null;
}
export async function clearStaffSession(req,env=process.env,fetcher=fetch){
 const c=config(env),cookie=decodeSession(req.headers.get('cookie')??'');
 if(c&&cookie&&new URL(req.url).origin===c.origin)await adapter(c,fetcher).signOut(cookie);
 return sessionCookie();
}
export async function loginStaff(req,email,password,q,env=process.env,fetcher=fetch){
 const c=config(env);if(!productionCommunityConfig(env)||!c||new URL(req.url).origin!==c.origin)return null;
 const api=adapter(c,fetcher),encoded=await api.signIn(email,password);
 const next=new Request(req.url,{headers:{cookie:COOKIE+'='+encoded}});
 const staff=await verifiedStaff(next,env,fetcher);if(!staff){await api.signOut(decodeSession(COOKIE+'='+encoded));return null;}
 const member=await staffMember(q,staff);if(!member){await api.signOut(decodeSession(COOKIE+'='+encoded));return null;}
 return {member,cookie:sessionCookie(encoded)};
}
export async function finalizeStaff(q,m){if(!m?.staffSubject)return true;return (await q`SELECT ap_community.staff_finalize(${m.staffSubject},${m.id}::uuid) AS ok`)[0]?.ok===true;}
export const publicMember=m=>m?{username:m.username,displayName:m.staffSubject&&m.username.startsWith('staff_')?(m.accountRole==='admin'?'站長':m.accountRole==='analyst'?'分析師':'審核員'):m.username,role:m.role,accountRole:m.accountRole??'member',linked:m.linked??false,muted_until:m.muted_until}:null;
