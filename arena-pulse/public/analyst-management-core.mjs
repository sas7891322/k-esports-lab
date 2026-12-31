// Local public-only preparation queue. Never grants roles, creates proof, or writes archives.
import {extendedSports,validatePreparationDraft,inspectPreparation} from './analyst-unified-preparation.mjs';
import {validateDraft} from './article-core.mjs';
import {validateFootballDraft} from './football-analysis-core.mjs';
import {createCandidate,publicRecords} from './analyst-center-core.mjs';
import {validatePerson,validateDirectory,registerPerson,updatePerson,assignPerson,projectDirectory,editorialId,performance,scopeAvailable} from './analyst-directory-core.mjs';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const personId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{1,47}$/.test(v);
const articleId=v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/.test(v);
const sports=['NBA','football'];
const privateText=/私人(?:投注|決策|追蹤|帳戶|帳號)|(?:當前|起始|剩餘)?本金|投注金額|實際下注|串關金額|資金配置|private[_ -]?(?:bet|bankroll|tracker)|bankroll|(?:password|api.key|access.token)\s*[:=]/i;
const bytes=s=>new TextEncoder().encode(s).length;
export const managementKind='arena-pulse-analyst-management-request',queueKey='arena-pulse:analyst-management-queue:v1',maxQueue=40,maxQueueBytes=524288;
const profileKeys=['id','name','initials','bio','sports'];
const profileSnapshot=p=>Object.fromEntries([...profileKeys,'registeredAt'].map(k=>[k,p[k]]));
function checkText(v){if(typeof v==='string'&&privateText.test(v))throw Error('PRIVATE_CONTENT');}
const profilePayload=(p,now)=>{if(!exact(p,profileKeys))throw Error('INVALID_PROFILE_REQUEST');for(const k of ['name','initials','bio'])checkText(p[k]);const v=validatePerson({...p,registeredAt:now},now);return Object.fromEntries(profileKeys.map(k=>[k,v[k]]));};
function cleanDraft(d,sport){
 if(!d||typeof d!=='object')throw Error('INVALID_ARTICLE_REQUEST');
 for(const k of ['title','summary','body'])checkText(d[k]);
 if(sport==='NBA')return validateDraft(d);
 if(extendedSports.includes(sport))return validatePreparationDraft(d,sport);
 // Shape validation only. Real schedule/authority are checked again in inspectRequest.
 if(typeof d.matchId!=='string'||d.matchId.length>130||!d.matchId.trim())throw Error('INVALID_ARTICLE_REQUEST');
 const v=validateFootballDraft(d,[{id:d.matchId,source:'openfootball',sport:'football',demo:false}]);return Object.freeze(Object.fromEntries(['id','matchId','source','title','summary','body','direction'].map(k=>[k,v[k]])));
}
export function makeRequest(operation,payload,now=new Date().toISOString()){return validateRequest({schemaVersion:1,kind:managementKind,operation,payload},now);}
export function validateRequest(raw,now=new Date().toISOString()){
 if(!iso(now)||!exact(raw,['schemaVersion','kind','operation','payload'])||raw.schemaVersion!==1||raw.kind!==managementKind||bytes(JSON.stringify(raw))>65536)throw Error('INVALID_MANAGEMENT_REQUEST');
 let p=raw.payload;
 switch(raw.operation){
 case'register':p=profilePayload(p,now);break;
 case'update':{
  if(!exact(p,[...profileKeys,'expected']))throw Error('INVALID_PROFILE_REQUEST');
  const expected=validatePerson(p.expected,now);if(expected.id!==p.id)throw Error('STALE_PROFILE');
  p={...profilePayload(Object.fromEntries(profileKeys.map(k=>[k,p[k]])),now),expected:profileSnapshot(expected)};break;
 }
 case'assign':
  if(!exact(p,['sport','articleId','analystId'])||!sports.includes(p.sport)||!articleId(p.articleId)||!personId(p.analystId)||p.analystId===editorialId)throw Error('INVALID_ATTRIBUTION_REQUEST');break;
 case'article':
  if(!exact(p,['sport','analystId','matchStartAt','preparationOnly','draft'])||![...sports,...extendedSports].includes(p.sport)||!personId(p.analystId)||!(iso(p.matchStartAt)||p.matchStartAt===null&&p.sport==='CPBL'&&p.preparationOnly===true)||typeof p.preparationOnly!=='boolean'||p.preparationOnly&&p.sport==='football'||extendedSports.includes(p.sport)&&!p.preparationOnly)throw Error('INVALID_ARTICLE_REQUEST');
  p={...p,draft:cleanDraft(p.draft,p.sport)};if(extendedSports.includes(p.sport)&&(p.matchStartAt===null)!==Object.hasOwn(p.draft,'matchDate'))throw Error('INVALID_PREPARATION_DATE');break;
 default:throw Error('INVALID_OPERATION');
 }
 return Object.freeze({schemaVersion:1,kind:managementKind,operation:raw.operation,payload:Object.freeze(p)});
}
export function requestKey(r){const p=r.payload;return r.operation==='article'?'article:'+p.sport+':'+p.draft.id:r.operation==='assign'?'assign:'+p.sport+':'+p.articleId:'profile:'+p.id;}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const profileMatches=(p,q)=>profileKeys.every(k=>same(p[k],q[k]));
const draftKeys={NBA:['schemaVersion','id','matchId','source','category','audience','title','summary','body','directions'],football:['id','matchId','source','title','summary','body','direction']};
const archivedDraft=(a,s)=>cleanDraft(Object.fromEntries(draftKeys[s].map(k=>[k,a[k]])),s);
export function inspectRequest(raw,{registry,data,projection},now=new Date().toISOString()){
 let r;try{r=validateRequest(raw,now);}catch(e){return {state:'invalid',reason:e.message};}
 const p=r.payload,model=projectDirectory(registry,projection,now);
 if(!model.valid)return {state:'blocked',reason:'INVALID_DIRECTORY'};
 const result=(state,reason='',extra={})=>({state,reason,request:r,...extra});
 const group=s=>s==='NBA'?data.nba:s==='football'?data.football:null;
 const author=(id,s)=>model.people.find(a=>a.id===id&&a.sports.includes(s));
 try{
  const d=validateDirectory(registry,now);
  if(r.operation==='register'||r.operation==='update'){
   const existing=d.people.find(x=>x.id===p.id);
   if(existing&&profileMatches(existing,p))return result('verified','名冊已收錄相同公開資料');
   if(r.operation==='register')registerPerson(d,p,now);else updatePerson(d,p,now);
   return result('ready');
  }
  if(r.operation==='assign'){
   const found=d.assignments.find(a=>a.sport===p.sport&&a.articleId===p.articleId);
   if(found)return result(found.analystId===p.analystId?'verified':'conflict',found.analystId===p.analystId?'已核對作者歸屬':'已有其他作者');
   if(projection.errors.includes(p.sport))return result('blocked','審核資料不可用');
   assignPerson(d,projection,p,now);return result('ready');
  }
  if(!author(p.analystId,p.sport))return result('conflict','作者未建立或未涵蓋這項運動');
  if(extendedSports.includes(p.sport)){const v=inspectPreparation(p,now,data.preparationCatalog);return result(v.state,v.reason,{match:v.match});}
  const g=group(p.sport);if(!g||projection.errors.includes(p.sport))return result('blocked','審核資料不可用');
  const existing=g.articles.find(a=>a.id===p.draft.id),row=model.rows.find(a=>a.key===p.sport+':'+p.draft.id);
  if(existing){
   if(!same(archivedDraft(existing,p.sport),p.draft)||existing.matchStartAt!==p.matchStartAt)return result('conflict','已有不同內容或開賽時間的文章 ID');
   if(!row)return result('blocked','已核准文章無法驗證');
   const binding=d.assignments.find(a=>a.sport===p.sport&&a.articleId===p.draft.id);
   if(binding&&binding.analystId!==p.analystId)return result('conflict','已存在不同作者歸屬');
   if(row.publishedAt)return result(row.analystId===p.analystId?'published':'conflict',row.analystId===p.analystId?'已核對賽前發布證明':'已發布，作者不可事後轉移');
   if(now>=p.matchStartAt)return result('expired','已開賽，待真正發布證明，不能補發或補署名');
   if(p.analystId!==editorialId&&!binding){return result('approved','文章已核准；須於賽前另核對作者歸屬',{assignment:{sport:p.sport,articleId:p.draft.id,analystId:p.analystId}});}
   return result('approved','文章已核准，待核對真正發布證明');
  }
  if(now>=p.matchStartAt)return result('expired','原賽事已開賽，不可事後補發');
  const match=g.events.find(m=>m.id===p.draft.matchId);
  if(!match)return result('preparation','尚無審核賽程；不得發布');
  if(match.startAt!==p.matchStartAt)return result('conflict','賽程已異動，請重新核對');
  if(p.analystId!==editorialId&&d.assignments.some(a=>a.sport===p.sport&&a.matchId===p.draft.matchId&&a.analystId===p.analystId))return result('conflict','同一分析師已署名此賽事');
  const draft=createCandidate(p.sport,p.draft,g,now);
  return result('ready','',{draft,assignment:p.analystId===editorialId?null:{sport:p.sport,articleId:draft.id,analystId:p.analystId}});
 }catch(e){return result(/PREPUBLICATION|NOT_PRE_GAME|PRE_GAME/.test(e.message)?'expired':'conflict',e.message);}
}
export function queueFrom(text,now=new Date().toISOString()){
 try{
  if(typeof text!=='string'||bytes(text)>maxQueueBytes)return [];
  const entries=JSON.parse(text);if(!Array.isArray(entries)||entries.length>maxQueue)return [];
  const seen=new Set();return entries.map(e=>{
   if(!exact(e,['request','savedAt','handedOff'])||!iso(e.savedAt)||e.savedAt>now||typeof e.handedOff!=='boolean')throw Error('INVALID_QUEUE');
   const request=validateRequest(e.request,now),key=requestKey(request);if(seen.has(key))throw Error('DUPLICATE_QUEUE');seen.add(key);
   return {request,savedAt:e.savedAt,handedOff:e.handedOff};
  });
 }catch{return [];}
}
export function addToQueue(queue,raw,{replace=false,now=new Date().toISOString()}={}){
 const request=validateRequest(raw,now),k=requestKey(request),old=queue.find(e=>requestKey(e.request)===k);
 if(old&&!replace){if(same(old.request,request))return queue;throw Error('REQUEST_EXISTS');}
 const next=[{request,savedAt:now,handedOff:false},...queue.filter(e=>requestKey(e.request)!==k)];
 if(next.length>maxQueue||bytes(JSON.stringify(next))>maxQueueBytes)throw Error('QUEUE_LIMIT');return next;
}
export const removeFromQueue=(queue,key)=>queue.filter(e=>requestKey(e.request)!==key);
export const markHandoff=(queue,key)=>queue.map(e=>requestKey(e.request)===key?{...e,handedOff:true}:e);
export function managementStats(registry,projection,scope={},now=new Date().toISOString()){
 const model=projectDirectory(registry,projection,now),rows=scope.analystId?model.rows.filter(r=>r.analystId===scope.analystId):model.rows,all=publicRecords(rows);
 return {model,authors:model.people.filter(p=>p.kind==='person').length,approved:rows.length,published:all.length,awaitingProof:rows.length-all.length,available:scopeAvailable(model,scope.sport??'all'),stats:performance(rows,scope,now)};
}
