import {directEligibility} from './analyst-direct-eligibility.mjs';
import {validateRequest,inspectRequest} from '../public/analyst-management-core.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {projectCenter} from '../public/analyst-center-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
export class MemberError extends Error{constructor(code,status=400){super(code);this.status=status;}}
export const reject=(code,status)=>{throw new MemberError(code,status);};
const exact=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k));
export const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const analystId=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{1,47}$/.test(s)&&s!=='editorial-desk';
export function assertMember(m){
 if(!m||m.active!==true||!['analyst','admin'].includes(m.role)||typeof m.user_id!=='string'||m.user_id.length>200||!m.user_id||m.role==='analyst'&&!analystId(m.analyst_id)||m.role==='admin'&&m.analyst_id!==null)reject('NOT_AUTHORIZED',403);
 return m;
}
export function normalizeOwnRequest(member,raw,now,check=inspectLive,editorial=false){
 assertMember(member);if(member.role!=='analyst'&&!(member.role==='admin'&&editorial))reject('ANALYST_ONLY',403);
 let req;try{req=validateRequest(raw,now);}catch{reject('INVALID_PUBLIC_REQUEST');}
 const id=req.operation==='article'?req.payload.analystId:req.operation==='update'?req.payload.id:null;
 if(member.role==='admin'?(req.operation!=='article'||id!=='editorial-desk'):id!==member.analyst_id)reject('AUTHOR_MISMATCH',403);
 const verdict=check(req,now);
 if(!['ready','preparation'].includes(verdict.state))reject('REQUEST_NOT_ELIGIBLE',409);
 return {req,verdict};
}
export function inspectLive(req,now,sourceData=loadCenterData(),registry=analystDirectory){
 const data={...sourceData};
 // Normalize equivalent timezone representations before checking the reviewed kickoff.
 if(data.football) data.football={...data.football,events:data.football.events.map(m=>Number.isFinite(Date.parse(m.startAt))?{...m,startAt:new Date(m.startAt).toISOString()}:m)};
 const projection=projectCenter(data,now);
 if(req.operation==='article'&&directEligibility(req,now,data,registry))return {state:'ready',request:req};
 return inspectRequest(req,{data,projection,registry},now);
}
export function assertVersion(row,version){
 if(!row||!Number.isInteger(version)||version<1||version!==row.version)reject('STALE_VERSION',409);
}
export function validateAction(action,body){
 const keys={save:['id','version','request'],submit:['id','version'],review:['id','version','decision','note']};
 if(!Object.hasOwn(keys,action)||!(exact(body,keys[action])||action==='save'&&exact(body,[...keys.save,'plannedPublishAt'])))reject('INVALID_ACTION');
 if(action==='save'&&body.id===null&&body.version===null)return body;
 if(!uuid(body.id)||!Number.isSafeInteger(body.version)||body.version<1)reject('INVALID_VERSION');
 if(action==='review'&&(!['accepted','returned'].includes(body.decision)||typeof body.note!=='string'||body.note.length>300||!body.note.trim()))reject('INVALID_REVIEW');
 return body;
}
export function validatePlan(value,request,now){
 if(value===null||value===undefined)return null;
 if(request.operation!=='article'||!request.payload.matchStartAt||typeof value!=='string'||!Number.isFinite(Date.parse(value))||new Date(value).toISOString()!==value||value<=now||value>=request.payload.matchStartAt)reject('INVALID_PUBLICATION_PLAN',409);
 return value;
}
function storedPlan(value,request,now){
 if(value==null)return null;
 if(!Number.isFinite(Date.parse(value)))reject('INVALID_PUBLICATION_PLAN',409);
 return validatePlan(new Date(value).toISOString(),request,now);
}
export async function publicationAuthor(member,store){
 assertMember(member);
 return member.role==='analyst'?member.analyst_id:typeof store.accountCapability==='function'&&await store.accountCapability()?'editorial-desk':null;
}
export async function mutate({action,body,member,store,now=new Date().toISOString(),check=inspectLive}){
 assertMember(member);validateAction(action,body);
 if(action==='save'){
  const {req}=normalizeOwnRequest(member,body.request,now,check,member.role==='admin'&&await publicationAuthor(member,store)==='editorial-desk');
  const plan=validatePlan(body.plannedPublishAt,req,now);
  if(body.id===null)return store.insert({owner_id:member.user_id,request:req,state:'draft',version:1,planned_publish_at:plan});
  const row=await store.one(body.id);assertVersion(row,body.version);
  if(row.owner_id!==member.user_id||!['draft','returned'].includes(row.state))reject('DRAFT_LOCKED',403);
  return store.patch(body.id,row.version,{request:req,state:'draft',version:row.version+1,review_note:null,reviewed_by:null,planned_publish_at:plan});
 }
 const row=await store.one(body.id);assertVersion(row,body.version);
 if(action==='submit'){
  if(row.owner_id!==member.user_id||row.state!=='draft')reject('DRAFT_LOCKED',403);
  const {verdict}=normalizeOwnRequest(member,row.request,now,check,member.role==='admin'&&await publicationAuthor(member,store)==='editorial-desk');storedPlan(row.planned_publish_at,row.request,now);if(verdict.state!=='ready'||row.request.operation==='article'&&row.request.payload.preparationOnly)reject('NEEDS_VERIFIED_SCHEDULE',409);
  return store.patch(body.id,row.version,{state:'submitted',version:row.version+1});
 }
 if(member.role!=='admin'||row.owner_id===member.user_id||row.state!=='submitted')reject('REVIEW_FORBIDDEN',403);
 if(body.decision==='accepted'){
  let request;try{request=validateRequest(row.request,now);}catch{reject('INVALID_PUBLIC_REQUEST',409);}
  storedPlan(row.planned_publish_at,request,now);
  if(!['article','update'].includes(request.operation)||request.operation==='article'&&request.payload.preparationOnly||check(request,now).state!=='ready')reject('REQUEST_NOT_ELIGIBLE',409);
 }
 return store.patch(body.id,row.version,{state:body.decision,version:row.version+1,review_note:body.note.trim(),reviewed_by:member.user_id});
}

