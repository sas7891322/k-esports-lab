// A mobile release confirmation is an intent only. Git review/publish remains an independent operation.
import {createHash} from 'node:crypto';
import {assertMember,uuid,reject} from './analyst-member-core.mjs';
import {editorialHandoff} from './analyst-editorial-core.mjs';
const exact=(o,ks)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===ks.length&&ks.every(k=>Object.hasOwn(o,k));
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export function validateReceipt(r){
 if(!r||!uuid(r.id)||!uuid(r.request_id)||!Number.isSafeInteger(r.request_version)||r.request_version<1||!digest(r.request_sha)||typeof r.confirmed_at!=='string'||!Number.isFinite(Date.parse(r.confirmed_at)))reject('RELEASE_UNCONFIRMED',502);
 return {id:r.id,requestId:r.request_id,version:r.request_version,sha:r.request_sha,confirmedAt:new Date(r.confirmed_at).toISOString()};
}
export async function releaseIndex(member,store){
 if(typeof store.releaseReceipts!=='function')return {available:false,manager:false,receipts:[]};
 try{
  const rows=await store.releaseReceipts();
  if(!Array.isArray(rows))reject('RELEASE_UNCONFIRMED',502);
  const receipts=rows.map(validateReceipt);
  const manager=member.role==='admin'&&typeof store.accountCapability==='function'&&await store.accountCapability();
  return {available:true,manager,receipts};
 }catch(e){if(['RELEASE_SERVICE_UNAVAILABLE','RELEASE_UNCONFIRMED','UPSTREAM_UNAVAILABLE','DATA_UNAVAILABLE'].includes(e.message))return {available:false,manager:false,receipts:[]};throw e;}
}
export async function releaseAction({action,member,store,body,now,data,registry}){
 assertMember(member);
 if(member.role!=='admin'||typeof store.accountCapability!=='function'||!await store.accountCapability())reject('RELEASE_MANAGER_ONLY',403);
 const confirm=action==='release-confirm';
 if(!['release-preview','release-confirm'].includes(action)||!exact(body,confirm?['id','version','token']:['id','version'])||!uuid(body.id)||!Number.isSafeInteger(body.version)||body.version<1||confirm&&!digest(body.token))reject('INVALID_ACTION');
 if(typeof store.releaseReceipts!=='function'||typeof store.releaseConfirm!=='function')reject('RELEASE_SERVICE_UNAVAILABLE',503);
 // No external Git write and no public archive mutation. Re-evaluate the same pregame eligibility on both steps.
 const checked=await editorialHandoff({member,store,body:{id:body.id,version:body.version},now,...(data?{data}:{}),...(registry?{registry}:{})});
 if(checked.request.operation!=='article')reject('RELEASE_NOT_READY',409);
 const p=checked.request.payload;
 const bound={requestId:body.id,version:body.version,stage:checked.stage,request:checked.request};
 const token=createHash('sha256').update(JSON.stringify(bound)).digest('hex');
 const view={id:body.id,version:body.version,token,articleId:p.draft.id,title:p.draft.title,sport:p.sport,matchId:p.draft.matchId,startAt:p.matchStartAt,stage:checked.stage,checkedAt:now};
 if(!confirm)return view;
 if(token!==body.token)reject('RELEASE_STALE',409);
 const receipt=validateReceipt(await store.releaseConfirm(body.id,body.version));
 if(receipt.requestId!==body.id||receipt.version!==body.version||receipt.confirmedAt>=p.matchStartAt)reject('RELEASE_UNCONFIRMED',502);
 return {receipt,stage:'confirmed-intent',published:false};
}
