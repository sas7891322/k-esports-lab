// Private editorial view of RLS-visible requests and existing reviewed archives.
// Read-only. No new published article, settlement record, credential or database mutation.
import {assertMember,assertVersion,uuid,reject,validatePlan} from './analyst-member-core.mjs';
import {validateRequest,inspectRequest} from '../public/analyst-management-core.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {projectCenter,directionText,matchesReady} from '../public/analyst-center-core.mjs';
import {projectDirectory} from '../public/analyst-directory-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
const allowedStates=['draft','submitted','returned','accepted'];
const cleanTime=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const visible=(row,member)=>row&&uuid(row.id)&&allowedStates.includes(row.state)&&Number.isSafeInteger(row.version)&&row.version>0&&(row.owner_id===member.user_id||member.role==='admin'&&['submitted','returned','accepted'].includes(row.state));
function context(data,registry,now){
 const normalized={...data,football:Array.isArray(data.football?.events)?{...data.football,events:data.football.events.map(m=>({...m,startAt:cleanTime(m.startAt)??m.startAt}))}:null};
 const projection=projectCenter(normalized,now);
 return {data:normalized,projection,registry,directory:projectDirectory(registry,projection,now)};
}
function describe(row,member,ctx,now){
 const owned=row.owner_id===member.user_id,base={id:row.id,version:row.version,state:row.state,owned,updated_at:cleanTime(row.updated_at),planned_publish_at:cleanTime(row.planned_publish_at),review_note:typeof row.review_note==='string'?row.review_note.slice(0,300):null};
 let req;try{req=validateRequest(row.request,now);}catch{return {...base,request:null,editorial:{stage:'blocked',reason:'文章格式未通過驗證，請聯繫管理員。'}};}
 const p=req.payload,verdict=inspectRequest(req,ctx,now),independent=typeof row.reviewed_by==='string'&&row.reviewed_by.length>0&&row.reviewed_by!==row.owner_id;
 if(req.operation!=='article')return {...base,request:req,editorial:{stage:row.state,profile:true,reason:verdict.reason,canAccept:row.state==='submitted'&&!owned&&member.role==='admin'&&verdict.state==='ready',canSubmit:row.state==='draft'&&owned&&verdict.state==='ready',canHandoff:row.state==='accepted'&&independent&&verdict.state==='ready'}};
 const group=p.sport==='NBA'?ctx.data.nba:ctx.data.football;
 const m=Array.isArray(group?.events)?group.events.find(m=>m?.id===p.draft.matchId):null;
 const author=ctx.directory.people.find(x=>x.id===p.analystId);
 const actual=ctx.directory.rows.find(x=>x.key===p.sport+':'+p.draft.id);
 const scheduleReady=!!m&&cleanTime(m.startAt)===p.matchStartAt&&matchesReady(p.sport,group,now).some(x=>x.id===m.id);
 let planValid=true;try{if(row.planned_publish_at!=null)validatePlan(cleanTime(row.planned_publish_at)||'invalid',req,now);}catch{planValid=false;}
 const acceptanceReady=verdict.state==='ready'&&scheduleReady&&!p.preparationOnly&&planValid;
 const gitReady=independent&&row.state==='accepted'&&!p.preparationOnly&&scheduleReady&&['ready','approved'].includes(verdict.state);
 const proof=independent&&row.state==='accepted'&&verdict.state==='published'&&actual?.visible&&actual.publishedAt&&actual.analystId===p.analystId?actual:null;
 let stage=row.state,reason=verdict.reason||'';
 if(proof){
  stage=proof.directions.length&&proof.directions.every(d=>['hit','miss','push'].includes(d.state))?'settled':proof.directions.some(d=>d.state==='review')?'settlement-review':'published';
  reason=stage==='settled'?'已核對正式結算紀錄':stage==='settlement-review'?'原結算帳本待獨立覆核':'已核對賽前發布證明';
 }else if(row.state==='accepted'){
  if(gitReady)stage=verdict.state==='approved'?'proof-pending':'git-pending';
  else{stage='blocked';reason=reason||'尚無有效賽前發布條件或獨立覆核。';}
 }else if(['invalid','blocked','conflict','expired','published','approved'].includes(verdict.state)){stage='blocked';reason=reason||'來源或開賽狀態不符。';}
 else if(p.preparationOnly||verdict.state==='preparation'){stage=row.state==='returned'?'returned':'preparation';reason=verdict.reason||'待正式賽程核對，不可送審或發布。';}
 else if(!planValid&&['draft','submitted'].includes(row.state)){stage='blocked';reason='原預定發稿時間已失效，須修訂。';}
 const sourceMatch=m??verdict.match;const match=sourceMatch?{home:sourceMatch.home,away:sourceMatch.away,league:sourceMatch.league,status:sourceMatch.status??'scheduled'}:null;
 const directions=p.sport==='football'?[{market:'football',direction:p.draft.direction}]:p.draft.directions;
 const safeMatch=match??{home:'主隊',away:'客隊'};
 const editorial={stage,reason,authorName:author?.name??p.analystId,sport:p.sport,match,matchStartAt:p.matchStartAt,matchDate:p.draft.matchDate??null,directions:directions.map(d=>directionText(d,safeMatch)),scheduleReady,planValid,
  canSubmit:owned&&row.state==='draft'&&acceptanceReady,canAccept:!owned&&member.role==='admin'&&row.state==='submitted'&&acceptanceReady,
  canReturn:!owned&&member.role==='admin'&&row.state==='submitted',canHandoff:gitReady,
  ...(proof?{evidence:{approvedAt:proof.approvedAt,publishedAt:proof.publishedAt,deploymentRef:proof.proof,finalScore:proof.finalScore,directions:proof.directions.map(({label,state})=>({label,state}))}}:{})};
 return {...base,request:req,editorial};
}
export async function editorialQueue({member,store,now,data=loadCenterData(),registry=analystDirectory}){
 assertMember(member);
 const raw=await store.list();if(!Array.isArray(raw))reject('DATA_UNAVAILABLE',502);
 const ctx=context(data,registry,now);
 return {checkedAt:now,limited:raw.length>=100,rows:raw.filter(row=>visible(row,member)).slice(0,100).map(row=>describe(row,member,ctx,now))};
}
export async function editorialHandoff({member,store,body,now,data=loadCenterData(),registry=analystDirectory}){
 assertMember(member);if(!body||Object.keys(body).sort().join(',')!=='id,version'||!uuid(body.id)||!Number.isSafeInteger(body.version)||body.version<1)reject('INVALID_ACTION');
 const row=await store.one(body.id);if(!visible(row,member))reject('HANDOFF_FORBIDDEN',403);assertVersion(row,body.version);
 const view=describe(row,member,context(data,registry,now),now);
 if(!view.editorial.canHandoff)reject('HANDOFF_NOT_READY',409);
 return {request:view.request,stage:view.editorial.stage,checkedAt:now};
}
