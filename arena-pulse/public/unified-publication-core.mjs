// Shared, local-only orchestration. Native article/settlement rules remain authoritative.
import {demoCan,readDemoScenario} from './member-core.mjs';
import {leagueScope} from './contract.mjs';
import {validateHistory} from './nba-archive.mjs';
import {validateArticles} from './article-core.mjs';
import {validateHandoff,serializeHandoff,publicationReport} from './handoff-core.mjs';
import {resultFacts} from './nba-settlement.mjs';
import {availableMatches} from './editor-core.mjs';
import {prepareFootballBatch} from './football-batch-core.mjs';
import {eligibleFootballMatches} from './football-publication-core.mjs';
import {footballPerformance,footballVisibleArticles} from './football-analysis-core.mjs';
const fail=c=>{throw Error(c)},iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const encode=x=>JSON.stringify(x,null,2)+'\n',size=x=>new TextEncoder().encode(x).length;
export const unifiedKind='arena-pulse-unified-handoff-v1',unifiedLimit=262144,unifiedMax=20;
export const sportLabels=Object.freeze({basketball:'籃球｜NBA',baseball:'棒球｜MLB・CPBL',football:'足球｜五大聯賽',lol:'英雄聯盟｜職業賽事'});
export function unifiedAccess(storage){
 const s=readDemoScenario(storage),id=s.ok?s.id:'guest';
 return {id,edit:demoCan(id,'article.draft'),review:demoCan(id,'article.review'),inspect:demoCan(id,'system.inspect')};
}
export function requireUnifiedRole(storage,role){if(!['edit','review','inspect'].includes(role)||!unifiedAccess(storage)[role])fail('DENIED')}
const activeSports=['basketball','football'];
const heldSports=['baseball','lol'];
const text=(v,n)=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v);
function heldDraft(d,sport){
 // Unverified independent-center text only. Never produces a native publishable article.
 if(!exact(d,['id','matchId','source','league','title','summary','body'])||typeof d.id!=='string'||!/^[a-z0-9_-]{1,64}$/.test(d.id)||typeof d.matchId!=='string'||!/^[A-Za-z0-9:_-]{1,150}$/.test(d.matchId)||/^demo[-:]/i.test(d.matchId)||d.source!=='analysis-center'||!leagueScope[sport].includes(d.league)||!text(d.title,100)||!text(d.summary,300)||!text(d.body,12000))fail('INVALID_HELD_DRAFT');
 return Object.fromEntries(['id','matchId','source','league','title','summary','body'].map(k=>[k,d[k]]));
}
export function wrapUnifiedInputs(rawTexts){
 if(!Array.isArray(rawTexts)||!rawTexts.length||rawTexts.length>unifiedMax||rawTexts.some(t=>typeof t!=='string')||rawTexts.reduce((n,t)=>n+size(t),0)>unifiedLimit)fail('INPUT_SIZE');
 const entries=[];
 for(const raw of rawTexts){
  const x=JSON.parse(raw);
  if(exact(x,['kind','entries'])&&x.kind===unifiedKind&&Array.isArray(x.entries)){entries.push(...x.entries);continue}
  if(exact(x,['schemaVersion','kind','articles'])&&x.kind==='arena-pulse-analysis-handoff'&&x.schemaVersion===1&&Array.isArray(x.articles)&&x.articles.length){entries.push(...x.articles.map(draft=>({sport:'basketball',draft})));continue}
  if(exact(x,['schema','articles'])&&x.schema==='arena-football-batch-v1'&&Array.isArray(x.articles)&&x.articles.length){entries.push(...x.articles.map(draft=>({sport:'football',draft})));continue}
  if(exact(x,['sport','draft'])){entries.push(x);continue}
  if(x?.schemaVersion===1&&typeof x.matchId==='string'&&x.matchId.startsWith('bdl-nba:')){entries.push({sport:'basketball',draft:x});continue}
  if(typeof x?.matchId==='string'&&x.matchId.startsWith('of-')){entries.push({sport:'football',draft:x});continue}
  fail('UNKNOWN_INPUT');
 }
 const raw=encode({kind:unifiedKind,entries});if(size(raw)>unifiedLimit||!entries.length||entries.length>unifiedMax)fail('INPUT_SIZE');return raw;
}
export function prepareUnified(raw,ctx,now){
 if(!iso(now)||typeof raw!=='string'||size(raw)>unifiedLimit)fail('INPUT_SIZE');
 const x=JSON.parse(raw);
 if(!exact(x,['kind','entries'])||x.kind!==unifiedKind||!Array.isArray(x.entries)||!x.entries.length||x.entries.length>unifiedMax)fail('INVALID_BATCH');
 if(x.entries.some(e=>!exact(e,['sport','draft'])||!Object.hasOwn(sportLabels,e.sport)))fail('INVALID_SPORT');
 const ids=new Set(),groups=Object.fromEntries(Object.keys(sportLabels).map(s=>[s,[]]));
 for(const e of x.entries){const id=e.draft?.id;if(typeof id!=='string'||ids.has(id))fail('DUPLICATE_ARTICLE');ids.add(id);groups[e.sport].push(e.draft)}
 // A given candidate ID may not collide with either archive even across sport boundaries.
 if([...ctx.nbaArticles,...ctx.footballArticles].some(a=>ids.has(a.id)))fail('DUPLICATE_ARTICLE');
 const nba=groups.basketball.length?validateHandoff({schemaVersion:1,kind:'arena-pulse-analysis-handoff',articles:groups.basketball},ctx.nbaEvents,ctx.nbaArticles,now):null;
 const football=groups.football.length?prepareFootballBatch({schema:'arena-football-batch-v1',articles:groups.football},ctx.footballEvents,ctx.footballArticles,now):null;
 if(nba&&nba.articles.some(a=>{const m=ctx.nbaEvents.find(e=>e.id===a.matchId);return m.sport!=='basketball'||m.demo!==false||m.homeScore!==null||m.awayScore!==null}))fail('UNVERIFIED_MATCH');
 const prepared={basketball:nba?.articles??[],football:football?.articles??[],baseball:groups.baseball.map(d=>heldDraft(d,'baseball')),lol:groups.lol.map(d=>heldDraft(d,'lol'))};
 const rows=x.entries.map(e=>{
  const draft=prepared[e.sport].find(d=>d.id===e.draft.id),held=heldSports.includes(e.sport);
  const m=held?null:(e.sport==='basketball'?ctx.nbaEvents:ctx.footballEvents).find(q=>q.id===draft.matchId);
  return {sport:e.sport,league:held?draft.league:m.league,draft,match:m?{id:m.id,league:m.league,home:m.home,away:m.away,startAt:m.startAt}:null,held};
 });
 const canonical=encode({kind:unifiedKind,entries:rows.map(({sport,draft})=>({sport,draft}))});
 const held=rows.filter(r=>r.held).length;
 const previewKey=JSON.stringify({canonical,matches:rows.map(r=>r.match),footballRevision:ctx.footballRevision??null,nbaRevisions:ctx.nbaHistory?.map(s=>[s.date,s.syncedAt])??[]});
 return {canonical,previewKey,rows,held,exportable:held===0,formats:held?{}:{...(nba?{basketball:serializeHandoff(nba,ctx.nbaEvents,ctx.nbaArticles,now)}:{}),...(football?{football:encode(football)}:{})}};
}
export function confirmedUnifiedExport(storage,role,raw,expected,confirmed,ctx,now,sport){
 if(!['edit','review'].includes(role)||!activeSports.includes(sport))fail('DENIED');
 requireUnifiedRole(storage,role);
 if(confirmed!==true)fail('CONFIRM_REQUIRED');
 const p=prepareUnified(raw,ctx,now);
 if(!p.exportable)fail('SOURCE_HOLD');
 if(p.previewKey!==expected)fail('STALE_PREVIEW');
 if(!Object.hasOwn(p.formats,sport))fail('EMPTY_PARTITION');
 return p.formats[sport];
}
export function publicationOverview(ctx,now){
 if(!iso(now))fail('INVALID_CLOCK');
 const blank=(sport)=>({sport,source:'尚未核驗真實來源',observedAt:null,revision:null,events:0,final:0,eligible:0,articles:0,visible:0,rows:[],performance:null,leagues:leagueScope[sport].map(league=>({league,events:0,final:0,articles:0,performance:null})),state:'source-hold'});
 const rows=Object.keys(sportLabels).map(blank);
 // Inconsistent source/ledger fails closed per sport, not as a fake 0% rate.
 const set=(sport,fn)=>{const i=rows.findIndex(r=>r.sport===sport);try{rows[i]=fn(rows[i])}catch{rows[i]={...rows[i],state:'invalid',source:'資料驗證未通過',events:null,final:null,eligible:null,articles:null,visible:null,leagues:[],performance:null}}};
 set('basketball',base=>{
  const history=validateHistory(ctx.nbaHistory),events=history.flatMap(s=>s.events);
  const all=validateArticles(ctx.nbaArticles,events),p=publicationReport(all,events,ctx.nbaAudit,now,ctx.nbaReviewLog);
  const final=events.filter(m=>resultFacts(m)).length,eligible=availableMatches(events,now).length;
  const performance={hit:p.summary.hit,miss:p.summary.miss,push:p.summary.push,decided:p.summary.decided,rate:p.summary.winRate,held:p.held,unit:'分析方向'};
  return {...base,state:history.length?'snapshot':'source-hold',source:history.length?'BALLDONTLIE 已核驗快照（非即時）':'尚無 NBA 快照',observedAt:history.map(s=>s.syncedAt).sort().at(-1)??null,events:events.length,final,eligible,articles:all.length,visible:p.rows.filter(r=>r.visible).length,rows:p.rows.map(r=>({id:r.id,title:r.title,matchId:r.matchId,league:'NBA',status:r.publishedAt?'已有發布證明':r.visible?'賽前顯示，證明待核對':'未確認賽前發布',settled:r.settled})),performance:history.length?performance:null,leagues:[{league:'NBA',events:events.length,final,articles:all.length,performance:history.length?performance:null}]};
 });
 set('football',base=>{
  const events=ctx.footballEvents;if(events.some(e=>e.sport!=='football'||e.demo!==false||e.source!=='openfootball'))fail('INVALID_SOURCE');
  const p=footballPerformance(ctx.footballArticles,ctx.footballLedger,events,now);
  const visible=footballVisibleArticles(ctx.footballArticles,events,now);
  const performance=v=>({...v,held:v.pending,push:null,unit:'主／和／客'});
  const final=events.filter(m=>m.scoreChecked===true).length;
  return {...base,state:events.length?'snapshot':'source-hold',source:events.length?'OpenFootball 固定快照（非即時）':'尚無足球快照',observedAt:ctx.footballObservedAt??null,revision:ctx.footballRevision??null,events:events.length,final,eligible:eligibleFootballMatches(events,ctx.footballArticles,'all',now).length,articles:p.rows.length,visible:visible.length,rows:p.rows.map(r=>({id:r.article.id,title:r.article.title,matchId:r.article.matchId,league:r.league,status:r.state,settled:['hit','miss'].includes(r.state)?1:0})),performance:events.length?performance(p.overall):null,leagues:leagueScope.football.map(league=>({league,events:events.filter(e=>e.league===league).length,final:events.filter(e=>e.league===league&&e.scoreChecked).length,articles:p.rows.filter(r=>r.league===league).length,performance:events.length?performance(p.leagues[league]):null}))};
 });
 return rows;
}
