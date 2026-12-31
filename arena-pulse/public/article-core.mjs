// Editorial content only. Drafts are local; public articles contain no private fields.
// A local approval is not evidence of actual pre-game publication.
import {normalizeAnalysis} from './nba-settlement.mjs';
const id=v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/.test(v);
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const fields=(obj,keys)=>!!obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).every(k=>keys.includes(k))&&keys.every(k=>Object.hasOwn(obj,k));
const text=(v,max)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v))throw Error('INVALID_ARTICLE_TEXT');return v.trim()};
const ruleKeys={winner:['side'],spread:['side','line'],total:['direction','line'],team_total:['side','direction','line'],margin:['side','min','max']};
const articleKeys=['schemaVersion','id','matchId','source','category','audience','title','summary','body','directions'];
export function validateDraft(raw){
 if(!fields(raw,articleKeys)||raw.schemaVersion!==1||!id(raw.id)||typeof raw.matchId!=='string'||!/^bdl-nba:[A-Za-z0-9_-]+$/.test(raw.matchId)||raw.source!=='analysis-center'||raw.audience!=='public'||!['general','featured'].includes(raw.category)||!Array.isArray(raw.directions)||raw.directions.length>5)throw Error('INVALID_ARTICLE');
 const directions=raw.directions.map((r,i)=>{
  if(!r||!Object.hasOwn(ruleKeys,r.market)||!fields(r,['market',...ruleKeys[r.market]]))throw Error('INVALID_DIRECTION');
  const validated=normalizeAnalysis({...r,id:raw.id+'-'+(i+1),matchId:raw.matchId,approved:true,publishedAt:'2000-01-01T00:00:00.000Z'});
  const {market,...rule}=Object.fromEntries(['market',...ruleKeys[r.market]].map(k=>[k,validated[k]]));
  return Object.freeze({market,...rule});
 });
 if(new Set(directions.map(r=>JSON.stringify(r))).size!==directions.length)throw Error('DUPLICATE_DIRECTION');
 return Object.freeze({schemaVersion:1,id:raw.id,matchId:raw.matchId,source:raw.source,category:raw.category,audience:raw.audience,title:text(raw.title,100),summary:text(raw.summary,300),body:text(raw.body,12000),directions:Object.freeze(directions)});
}
function matchFor(draft,events){
 const m=events.find(e=>e.id===draft.matchId);
 if(!m||m.demo||m.source!=='bdl-nba'||m.league!=='NBA'||!iso(m.startAt))throw Error('UNVERIFIED_MATCH');
 return m;
}
export function prepareDraft(raw,events,now=new Date().toISOString()){
 const d=validateDraft(raw),m=matchFor(d,events);
 if(!iso(now)||m.status!=='scheduled'||now>=m.startAt)throw Error('NOT_PRE_GAME');
 return d;
}
export function approveDraft(raw,events,{reviewDigest,now}){
 const d=prepareDraft(raw,events,now);
 if(!digest(reviewDigest))throw Error('INVALID_REVIEW_DIGEST');
 return Object.freeze({...d,approvedAt:now,matchStartAt:matchFor(d,events).startAt,reviewDigest,publicationProof:null});
}
export function validateArticles(raw,events){
 if(!Array.isArray(raw))throw Error('INVALID_ARTICLE_ARCHIVE');
 const ids=new Set(),result=[];
 for(const a of raw){
  if(!fields(a,[...articleKeys,'approvedAt','matchStartAt','reviewDigest','publicationProof']))throw Error('INVALID_PUBLISHED_ARTICLE');
  const d=validateDraft(Object.fromEntries(articleKeys.map(k=>[k,a[k]]))),m=matchFor(d,events);
  if(ids.has(d.id)||!iso(a.approvedAt)||!iso(a.matchStartAt)||a.matchStartAt!==m.startAt||a.approvedAt>=m.startAt||!digest(a.reviewDigest))throw Error('INVALID_PUBLISHED_ARTICLE');
  ids.add(d.id);
  const proof=a.publicationProof;
  if(proof!==null&&(!fields(proof,['observedAt','deploymentRef'])||!iso(proof.observedAt)||proof.observedAt<a.approvedAt||proof.observedAt>=m.startAt||typeof proof.deploymentRef!=='string'||!(/^(?:[a-f0-9]{40}|dpl_[A-Za-z0-9]{8,100})$/.test(proof.deploymentRef))))throw Error('INVALID_PUBLICATION_PROOF');
  result.push(Object.freeze({...d,approvedAt:a.approvedAt,matchStartAt:a.matchStartAt,reviewDigest:a.reviewDigest,publicationProof:proof?Object.freeze({...proof}):null}));
 }
 return Object.freeze(result.sort((a,b)=>b.approvedAt.localeCompare(a.approvedAt)||a.id.localeCompare(b.id)));
}
export function appendArticle(archive,article,events){
 const old=validateArticles(archive,events);
 if(old.some(a=>a.id===article.id))throw Error('DUPLICATE_ARTICLE');
 return validateArticles([...old,article],events);
}
export function confirmPublication(archive,articleId,proof,events,now=new Date().toISOString()){
 const old=validateArticles(archive,events),article=old.find(a=>a.id===articleId);
 if(!article||article.publicationProof!==null||!iso(now)||!iso(proof?.observedAt)||proof.observedAt>now)throw Error('PUBLICATION_CONFIRMATION_REJECTED');
 return validateArticles(old.map(a=>a.id===articleId?{...a,publicationProof:proof}:a),events);
}
// Before the start, an approved article may be displayed. Without verified publication
// evidence it is hidden after the start and never enters the historical performance ledger.
export function visibleArticles(archive,events,now=new Date().toISOString()){
 if(!iso(now))throw Error('INVALID_CLOCK');
 return validateArticles(archive,events).filter(a=>a.approvedAt<=now&&((a.publicationProof!==null&&a.publicationProof.observedAt<=now)||(now<a.matchStartAt&&matchFor(a,events).status==='scheduled')));
}
export function eligibleAnalyses(archive,events,now=new Date().toISOString()){
 if(!iso(now))throw Error('INVALID_CLOCK');
 return validateArticles(archive,events).filter(a=>a.publicationProof&&a.publicationProof.observedAt<=now).flatMap(a=>a.directions.map((r,i)=>({...r,id:a.id+'-'+(i+1),matchId:a.matchId,approved:true,publishedAt:a.publicationProof.observedAt})));
}
