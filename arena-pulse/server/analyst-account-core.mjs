import {reject,assertMember} from './analyst-member-core.mjs';
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const uid=v=>typeof v==='string'&&v.length>=1&&v.length<=200&&/^[a-zA-Z0-9_-]+$/.test(v);
export function accountPayload(action,b){
 const create=action==='account-open',change=action==='account-change';
 if(!create&&!change||!exact(b,create?['email','role','analystId','reason']:['userId','revision','role','analystId','active','reason']))reject('INVALID_ACCOUNT_INPUT');
 const {role,analystId,reason}=b;
 if(!['analyst','admin'].includes(role)||role==='admin'&&analystId!==null||role==='analyst'&&(typeof analystId!=='string'||!/^[a-z0-9][a-z0-9-]{1,47}$/.test(analystId)||analystId==='editorial-desk')||typeof reason!=='string'||!reason.trim()||reason.trim().length>200)reject('INVALID_ACCOUNT_INPUT');
 const common={p_role:role,p_analyst_id:analystId,p_reason:reason.trim()};
 if(create){if(typeof b.email!=='string'||b.email.length>254||!/^\S+@\S+\.\S+$/.test(b.email.trim()))reject('INVALID_ACCOUNT_INPUT');return {...common,p_email:b.email.trim().toLowerCase()};}
 if(!uid(b.userId)||!Number.isSafeInteger(b.revision)||b.revision<1||b.revision>2147483646||typeof b.active!=='boolean')reject('INVALID_ACCOUNT_INPUT');
 return {...common,p_user_id:b.userId,p_revision:b.revision,p_active:b.active};
}
export async function accountAction({action,member,store,body}){
 assertMember(member);
 if(action==='account-status')return {enabled:member.role==='admin'&&await store.accountCapability()};
 if(member.role!=='admin'||!await store.accountCapability())reject('ACCOUNT_MANAGER_REQUIRED',403);
 if(action==='account-list')return {rows:await store.accountRoster()};
 if(action==='account-history')return {rows:await store.accountHistory()};
 const args=accountPayload(action,body);
 if(action==='account-change'&&args.p_user_id===member.user_id)reject('PROTECTED_ACCOUNT',403);
 return {row:await store.accountMutate(action,args)};
}
