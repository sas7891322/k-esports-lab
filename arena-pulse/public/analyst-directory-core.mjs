// Public bylines and derived performance only. No auth, private tracker, or new ledger.
import {applyPublicNicknames} from './analyst-nickname-core.mjs';
import {publicRecords,countRecords,publisher,leagues} from './analyst-center-core.mjs';
import {validateDate,taipeiDate} from './contract.mjs';
import {validDirectSettlementRow,qaAuthor} from './analyst-direct-settlement.mjs';
export const editorialId='editorial-desk';
export const editorial=Object.freeze({id:editorialId,name:publisher.name,initials:'AP',bio:publisher.description,sports:['NBA','football','MLB','CPBL','LoL'],kind:'editorial'});
export const marketLabels=Object.freeze({all:'所有方向',winner:'獨贏',spread:'讓分／受讓',total:'全場大小',team_total:'單隊大小',margin:'淨勝分',football:'勝／和／負',series_winner:'系列賽勝負',map_spread:'局數讓分',total_maps:'總局數大小',exact_score:'系列賽正確比分',map_winner:'單局勝負',primary:'主要方向（每日交接）',secondary:'次要方向（每日交接）'});
export const periodLabels=Object.freeze({'7':'近 7 天','30':'近 30 天',all:'累計'});
export const minDecided=30,minMatches=20,followKey='arena-pulse:analyst-follows:v1';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const personId=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{1,47}$/.test(v)&&v!==editorialId;
const articleId=v=>typeof v==='string'&&/^[a-z0-9_-]{1,64}$/.test(v);
const plain=(s,max)=>typeof s==='string'&&s===s.trim()&&s.length>0&&s.length<=max&&!/[<>\x00-\x1f\x7f]/.test(s);
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const supported=['NBA','football'];
const sportKeys=Object.keys(leagues).filter(x=>x!=='all');
const nameKey=s=>s.normalize('NFKC').toLocaleLowerCase('zh-TW');
export function validatePerson(p,now){
 if(!exact(p,['id','name','initials','bio','sports','registeredAt'])||!personId(p.id)||!plain(p.name,40)||!plain(p.initials,5)||!plain(p.bio,220)||!Array.isArray(p.sports)||!p.sports.length||p.sports.length>sportKeys.length||new Set(p.sports).size!==p.sports.length||!p.sports.every(s=>sportKeys.includes(s))||!iso(p.registeredAt)||p.registeredAt>now)throw Error('INVALID_PERSON');
 return Object.freeze({...p,sports:Object.freeze([...p.sports])});
}
export function validateDirectory(raw,now=new Date().toISOString()){
 if(!iso(now)||!exact(raw,['schemaVersion','people','assignments'])||raw.schemaVersion!==1||!Array.isArray(raw.people)||raw.people.length>200||!Array.isArray(raw.assignments)||raw.assignments.length>20000)throw Error('INVALID_DIRECTORY');
 const ids=new Set([editorialId]),names=new Set([nameKey(editorial.name)]);
 const people=raw.people.map(p=>{const v=validatePerson(p,now);if(ids.has(v.id)||names.has(nameKey(v.name)))throw Error('DUPLICATE_PERSON');ids.add(v.id);names.add(nameKey(v.name));return v;});
 const authorMap=new Map(people.map(p=>[p.id,p])),keys=new Set(),matchKeys=new Set();
 const assignments=raw.assignments.map(a=>{
  if(!exact(a,['sport','articleId','matchId','analystId','articleDigest','attributedAt'])||!supported.includes(a.sport)||!articleId(a.articleId)||!plain(a.matchId,130)||!digest(a.articleDigest)||!iso(a.attributedAt)||a.attributedAt>now)throw Error('INVALID_ATTRIBUTION');
  const p=authorMap.get(a.analystId),k=a.sport+':'+a.articleId,m=a.analystId+':'+a.sport+':'+a.matchId;
  if(!p||!p.sports.includes(a.sport)||a.attributedAt<p.registeredAt||keys.has(k)||matchKeys.has(m))throw Error('INVALID_ATTRIBUTION');
  keys.add(k);matchKeys.add(m);return Object.freeze({...a});
 });
 return Object.freeze({schemaVersion:1,people:Object.freeze(people),assignments:Object.freeze(assignments)});
}
function validBinding(a,row){
 return row&&row.sport===a.sport&&row.id===a.articleId&&row.match?.id===a.matchId&&row.reviewDigest===a.articleDigest&&iso(row.approvedAt)&&iso(row.match.startAt)&&row.approvedAt<=a.attributedAt&&a.attributedAt<row.match.startAt&&(!row.publishedAt||a.attributedAt<=row.publishedAt);
}
// All attribution comes from reviewed metadata; malformed registry is quarantined and
// never silently reassigned to the desk. Source-specific archive failures remain isolated.
export function projectDirectory(raw,projection,now=new Date().toISOString()){
 try{
  const directory=validateDirectory(raw,now),byKey=new Map(projection.rows.map(r=>[r.key,r])),bindings=new Map();
  for(const a of directory.assignments){
   if(projection.errors.includes(a.sport))continue;
   const k=a.sport+':'+a.articleId;
   if(!validBinding(a,byKey.get(k)))throw Error('ATTRIBUTION_MISMATCH');
   bindings.set(k,a.analystId);
  }
  const people=[editorial,...directory.people.map(p=>({...p,kind:'person'}))],rows=projection.rows.map(r=>({...r,analystId:bindings.get(r.key)??editorialId}));
  // Public DB rows are separate from Git evidence. Only accept exact known authors and unique content.
  let directComplete=projection.directComplete!==false;
  const keys=new Set(rows.map(r=>r.key)),matches=new Set(rows.map(r=>r.analystId+'|'+r.sport+'|'+r.match.id));
  for(const r of projection.directRows??[]){
   const mk=r?.analystId+'|'+r?.sport+'|'+r?.match?.id;
   if(!r||r.publicationKind!=='direct'||r.visible!==true||!iso(r.publishedAt)||r.publishedAt>now||!iso(r.match?.startAt)||r.publishedAt>=r.match.startAt||!people.some(p=>p.id===r.analystId&&p.sports.includes(r.sport))||r.key!==r.sport+':'+r.id||keys.has(r.key)||matches.has(mk)||!validDirectSettlementRow(r,now)||!/^neon:[a-f0-9-]{36}$/.test(r.proof)){directComplete=false;continue;}
   keys.add(r.key);matches.add(mk);rows.push(r);
  }
  let performanceRows=rows;
  if(projection.directPerformanceRows!==undefined){
   const historical=rows.filter(r=>r.publicationKind!=='direct'),publicMap=new Map(rows.filter(r=>r.publicationKind==='direct').map(r=>[r.key,r])),perfKeys=new Set(historical.map(r=>r.key)),perfMatches=new Set(historical.map(r=>r.analystId+'|'+r.sport+'|'+r.match.id)),accepted=new Set();
   performanceRows=[...historical];
   if(!Array.isArray(projection.directPerformanceRows))directComplete=false;
   else for(const r of projection.directPerformanceRows){
    const mk=r?.analystId+'|'+r?.sport+'|'+r?.match?.id,publicRow=publicMap.get(r?.key);
    if(!r||r.historyOnly!==true||typeof r.hidden!=='boolean'||r.visible!==true||r.publicationKind!=='direct'||r.key!==r.sport+':'+r.id||!iso(r.publishedAt)||r.publishedAt>now||!iso(r.match?.startAt)||r.publishedAt>=r.match.startAt||!people.some(p=>p.id===r.analystId&&p.sports.includes(r.sport))||perfKeys.has(r.key)||perfMatches.has(mk)||!validDirectSettlementRow(r,now)||!/^neon:[a-f0-9-]{36}$/.test(r.proof)||!Number.isInteger(r.ledgerSequence)||r.ledgerSequence<0||r.settlement.state==='settled'&&(!r.ledgerSequence||!iso(r.recordedAt)||r.recordedAt>now)||r.hidden&&publicRow||!r.hidden&&(!publicRow||publicRow.proof!==r.proof||publicRow.ledgerSequence!==r.ledgerSequence||JSON.stringify(publicRow.directions.map(d=>[d.market,d.state]))!==JSON.stringify(r.directions.map(d=>[d.market,d.state])))){directComplete=false;continue;}
    perfKeys.add(r.key);perfMatches.add(mk);accepted.add(r.key);performanceRows.push(r);
   }
   if([...publicMap.keys()].some(key=>!accepted.has(key)))directComplete=false;
  }
  // Paid rows contribute solely to performance, never to the public article list.
  // The existing one-author/one-match policy protects against double counting.
  if(projection.paidPerformanceRows!==undefined){
   performanceRows=[...performanceRows];
   const seen=new Set(performanceRows.map(r=>r.key)),usedMatches=new Set(performanceRows.map(r=>r.analystId+'|'+r.sport+'|'+r.match.id));
   if(!Array.isArray(projection.paidPerformanceRows))directComplete=false;
   else for(const r of projection.paidPerformanceRows){
    const mk=r?.analystId+'|'+r?.sport+'|'+r?.match?.id;
    if(!exact(r,['key','id','sport','analystId','match','publishedAt','visible','publicationKind','historyOnly','performanceExcluded','settlement','directions'])||r.publicationKind!=='paid'||r.historyOnly!==true||r.visible!==true||!/^paid-[a-f0-9-]{36}$/.test(r.id)||r.key!==r.sport+':'+r.id||seen.has(r.key)||!people.some(p=>p.id===r.analystId&&p.sports.includes(r.sport))||!exact(r.match,['id','date','startAt','status'])||typeof r.match.id!=='string'||!r.match.id||!/^\d{4}-\d{2}-\d{2}$/.test(r.match.date)||!iso(r.match.startAt)||!iso(r.publishedAt)||r.publishedAt>=r.match.startAt||r.publishedAt>now||!exact(r.settlement,['state'])||!['settled','pending','review'].includes(r.settlement.state)||r.performanceExcluded!==qaAuthor(r.analystId)||r.match.status!==(r.settlement.state==='settled'?'final':'scheduled')||r.settlement.state==='settled'&&(r.match.startAt>=now||r.performanceExcluded)||!Array.isArray(r.directions)||r.directions.length>(r.sport==='NBA'?5:1)||!r.directions.every(d=>exact(d,['market','state','label','candidate'])&&d.label==='付費方向'&&d.candidate===null&&(r.sport==='NBA'?['winner','spread','total','team_total','margin'].includes(d.market):r.sport==='football'&&d.market==='football')&&(r.settlement.state==='settled'?['hit','miss','push'].includes(d.state)&&(r.sport==='NBA'||d.state!=='push'):d.state===r.settlement.state))){directComplete=false;continue;}
    seen.add(r.key);
    if(usedMatches.has(mk))continue;
    usedMatches.add(mk);performanceRows.push(r);
   }
  }
  rows.sort((a,b)=>(b.publishedAt??b.approvedAt).localeCompare(a.publishedAt??a.approvedAt)||a.key.localeCompare(b.key));
  return {valid:true,people:applyPublicNicknames(people,projection.nicknames),rows,performanceRows,errors:[...projection.errors],directComplete};
 }catch{return {valid:false,people:[],rows:[],performanceRows:[],errors:[...projection.errors,'directory']};}
}
export function registerPerson(raw,person,now=new Date().toISOString()){
 const d=validateDirectory(raw,now);
 if(!exact(person,['id','name','initials','bio','sports']))throw Error('INVALID_PERSON_REQUEST');
 return validateDirectory({...d,people:[...d.people,{...person,registeredAt:now}]},now);
}
export function updatePerson(raw,request,now=new Date().toISOString()){
 const d=validateDirectory(raw,now);
 if(!exact(request,['id','name','initials','bio','sports','expected']))throw Error('INVALID_PERSON_REQUEST');
 const old=d.people.find(p=>p.id===request.id);
 const expected=validatePerson(request.expected,now);
 if(!old||!['id','name','initials','bio','sports','registeredAt'].every(k=>JSON.stringify(old[k])===JSON.stringify(expected[k])))throw Error('STALE_PROFILE');
 // An author who has been assigned work retains the same public identity.
 if(old.name!==request.name&&d.assignments.some(a=>a.analystId===old.id))throw Error('AUTHOR_NAME_LOCKED');
 const {expected:ignored,...changes}=request;
 return validateDirectory({...d,people:d.people.map(p=>p.id===old.id?{...changes,registeredAt:old.registeredAt}:p)},now);
}
export function assignPerson(raw,projection,request,now=new Date().toISOString()){
 const d=validateDirectory(raw,now);
 if(!exact(request,['sport','articleId','analystId'])||!supported.includes(request.sport)||!articleId(request.articleId)||!personId(request.analystId)||projection.errors.includes(request.sport))throw Error('INVALID_ATTRIBUTION_REQUEST');
 if(!projectDirectory(d,projection,now).valid)throw Error('ATTRIBUTION_MISMATCH');
 const row=projection.rows.find(r=>r.key===request.sport+':'+request.articleId);
 if(!row||row.publishedAt||row.visible||row.match.status!=='scheduled'||!iso(row.match.startAt)||row.match.startAt<=now||row.approvedAt>now)throw Error('PREPUBLICATION_ONLY');
 // Assignment is seated after article approval, before the deployment/publication proof.
 return validateDirectory({...d,assignments:[...d.assignments,{...request,matchId:row.match.id,articleDigest:row.reviewDigest,attributedAt:now}]},now);
}
const todayOf=now=>{if(!iso(now))throw Error('INVALID_CLOCK');return taipeiDate(new Date(now));};
export function periodBounds(period,now=new Date().toISOString()){
 if(!Object.hasOwn(periodLabels,period))throw Error('INVALID_PERIOD');
 const end=todayOf(now),start=period==='all'?null:new Date(Date.parse(end+'T00:00:00.000Z')-(Number(period)-1)*86400000).toISOString().slice(0,10);
 return {start,end};
}
export function scopePublic(rows,{analystId=null,sport='all',market='all',period='all',includeUpcoming=false}={},now=new Date().toISOString()){
 if((sport!=='all'&&!Object.hasOwn(leagues,sport))||!Object.hasOwn(marketLabels,market))throw Error('INVALID_SCOPE');
 const {start,end}=periodBounds(period,now);
 return publicRecords(rows).filter(r=>{
  let date;try{date=validateDate(r.match.date);}catch{return false;}
  return (!analystId||r.analystId===analystId)&&(sport==='all'||r.sport===sport)&&(!start||date>=start)&&(date<=end||includeUpcoming);
 }).map(r=>{
  if(market==='all')return {...r,directions:r.directions};
  if(market==='primary'||market==='secondary'){
   const daily=r.sport==='NBA'&&/^bdl-nba:[1-9]\d{0,14}$/.test(r.match.id)&&r.id==='nba-public-'+r.match.date.replaceAll('-','')+'-'+r.match.id.slice(8)&&r.directions.length<=2;
   const d=daily?r.directions[market==='primary'?0:1]:null;return {...r,directions:d?[d]:[]};
  }
  return {...r,directions:r.directions.filter(d=>d.market===market)};
 }).filter(r=>market==='all'||r.directions.length);
}
export function performance(rows,scope={},now=new Date().toISOString()){
 const selected=scopePublic(rows,scope,now).filter(r=>r.performanceExcluded!==true&&!qaAuthor(r.analystId)),c=countRecords(selected);
 const matches=new Set(selected.filter(r=>r.directions.some(d=>['hit','miss'].includes(d.state))).map(r=>r.sport+':'+r.match.id));
 return {...c,decidedMatches:matches.size};
}
export function scopeAvailable(directory,sport){
 return directory.valid&&directory.directComplete!==false&&!(sport==='all'?directory.errors.length:directory.errors.includes(sport))&&!(['MLB','CPBL','LoL'].includes(sport));
}
export function leaderboard(directory,scope={},now=new Date().toISOString()){
 const {sport='all'}=scope;
 if(!scopeAvailable(directory,sport))return {available:false,ranked:[],unranked:[]};
 const candidates=directory.people.filter(p=>p.kind==='person'&&!qaAuthor(p.id)&&(sport==='all'||p.sports.includes(sport))).map(person=>({person,stats:performance(directory.performanceRows??directory.rows,{...scope,analystId:person.id},now)}));
 const qualified=candidates.filter(x=>x.stats.decided>=minDecided&&x.stats.decidedMatches>=minMatches);
 // Integer cross multiplication avoids rounding-induced rank changes; equal rate/sample share rank.
 qualified.sort((a,b)=>b.stats.hit*a.stats.decided-a.stats.hit*b.stats.decided||b.stats.decided-a.stats.decided||b.stats.decidedMatches-a.stats.decidedMatches||a.person.id.localeCompare(b.person.id));
 let previous=null,rank=0;
 const ranked=qualified.map((x,i)=>{if(!previous||previous.stats.hit*x.stats.decided!==x.stats.hit*previous.stats.decided||previous.stats.decided!==x.stats.decided||previous.stats.decidedMatches!==x.stats.decidedMatches)rank=i+1;previous=x;return {...x,rank};});
 const unranked=candidates.filter(x=>!qualified.includes(x)).sort((a,b)=>b.stats.decided-a.stats.decided||a.person.id.localeCompare(b.person.id));
 return {available:true,ranked,unranked};
}
export function parseFollows(text,people){
 const validIds=new Set(people.map(p=>p.id));try{const list=JSON.parse(text??'[]');return Array.isArray(list)?[...new Set(list.filter(x=>typeof x==='string'&&validIds.has(x)))].slice(0,200):[];}catch{return [];}
}
export function toggleFollow(ids,id,people){
 if(!people.some(p=>p.id===id))throw Error('UNKNOWN_ANALYST');
 return parseFollows(JSON.stringify(ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]),people);
}


