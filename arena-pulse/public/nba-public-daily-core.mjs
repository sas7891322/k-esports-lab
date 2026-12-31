// One daily public-only batch; no analysis generation, publication proof, or ledger writes.
import {nbaTeams} from './nba-teams.mjs';
import {validateDraft,prepareDraft,validateArticles} from './article-core.mjs';
import {combineDrafts,serializeHandoff,MAX_BATCH_BYTES} from './handoff-core.mjs';
import {matchesReady} from './analyst-center-core.mjs';
import {checkFeed} from './nba-feed-core.mjs';
const teams=new Set(nbaTeams.map(t=>t.abbreviation));
const exact=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&iso(v+'T00:00:00.000Z');
const hm=v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const privateText=/私人(?:投注|決策|追蹤|帳戶|帳號)|(?:當前|起始|剩餘)?本金|投注金額|實際下注|串關金額|資金配置|private[_ -]?(?:bet|bankroll|tracker)|bankroll/i;
const entryKeys=['time','away','home','category','title','summary','body','primary','secondary'];
const bytes=s=>new TextEncoder().encode(s).length;
const taipeiParts=isoTime=>new Date(Date.parse(isoTime)+8*3600000).toISOString();
const key=(date,time,away,home)=>[date,time,away,home].join('|');
export const dailyKind='arena-pulse-nba-public-daily';
export function parseDaily(text,now=new Date().toISOString()){
 if(typeof text!=='string'||bytes(text)>MAX_BATCH_BYTES)throw Error('DAILY_SIZE');
 return validateDaily(JSON.parse(text),now);
}
export function validateDaily(raw,now=new Date().toISOString()){
 if(!iso(now)||!exact(raw,['schemaVersion','kind','audience','date','lockedAt','entries'])||raw.schemaVersion!==1||raw.kind!==dailyKind||raw.audience!=='public'||!day(raw.date)||!iso(raw.lockedAt)||raw.lockedAt>now||!Array.isArray(raw.entries)||!raw.entries.length||raw.entries.length>20)throw Error('DAILY_SCHEMA');
 if(bytes(JSON.stringify(raw))>MAX_BATCH_BYTES)throw Error('DAILY_SIZE');
 const seen=new Set();
 const entries=raw.entries.map(e=>{
  if(!exact(e,entryKeys)||!hm(e.time)||!teams.has(e.away)||!teams.has(e.home)||e.home===e.away||e.primary===null&&e.secondary!==null)throw Error('DAILY_ENTRY');
  if([e.title,e.summary,e.body].some(v=>typeof v==='string'&&privateText.test(v)))throw Error('PRIVATE_CONTENT');
  const k=key(raw.date,e.time,e.away,e.home);
  if(seen.has(k))throw Error('DAILY_DUPLICATE');seen.add(k);
  const draft=validateDraft({schemaVersion:1,id:'daily-validation',matchId:'bdl-nba:1',source:'analysis-center',category:e.category,audience:'public',title:e.title,summary:e.summary,body:e.body,directions:[e.primary,e.secondary].filter(r=>r!==null)});
  return Object.freeze({...e,title:draft.title,summary:draft.summary,body:draft.body,primary:draft.directions[0]??null,secondary:draft.directions[1]??null});
 });
 return Object.freeze({...raw,entries:Object.freeze(entries)});
}
const matchKey=m=>iso(m.startAt)&&m.date===taipeiParts(m.startAt).slice(0,10)&&m.time===taipeiParts(m.startAt).slice(11,16)&&/^nba-team-[A-Z]{3}$/.test(m.awayId)&&/^nba-team-[A-Z]{3}$/.test(m.homeId)?key(m.date,m.time,m.awayId.slice(9),m.homeId.slice(9)):'';
const dailyId=(date,m)=>'nba-public-'+date.replaceAll('-','')+'-'+m.id.slice(8);
const genuine=m=>m.demo===false&&m.source==='bdl-nba'&&m.sport==='basketball'&&m.league==='NBA'&&/^bdl-nba:[1-9]\d{0,14}$/.test(m.id)&&m.id==='bdl-nba:'+m.externalId;
export function prepareDaily(raw,{events,articles,feed=null,now=new Date().toISOString()}){
 const payload=validateDaily(raw,now);
 if(!Array.isArray(events)||!Array.isArray(articles))throw Error('DAILY_ARCHIVE');
 const existing=validateArticles(articles,events),known=events.filter(genuine),ready=new Set(matchesReady('NBA',{events:known},now).map(e=>e.id));
 let fresh=[];
 if(feed!==null){const f=checkFeed(feed,{now:Date.parse(now)});if(f.observedAt>now||Date.parse(now)-Date.parse(f.observedAt)>86400000)throw Error('DAILY_FEED_STALE');fresh=f.snapshots.flatMap(s=>s.events).filter(genuine);}
 const rows=payload.entries.map(entry=>{
  const k=key(payload.date,entry.time,entry.away,entry.home),a=known.filter(m=>matchKey(m)===k),b=fresh.filter(m=>matchKey(m)===k);
  const result=(state,match=null,draft=null)=>({entry,state,match,draft});
  if(a.length>1||b.length>1||a.length&&b.length&&a[0].id!==b[0].id)return result('conflict');
  const m=a[0]??b[0];if(!m)return result('missing');
  // A changed start time, status or re-used ID in either source blocks the batch.
  if([...known,...fresh].some(x=>x.id===m.id&&(matchKey(x)!==k||x.status!==m.status||x.homeScore!==m.homeScore||x.awayScore!==m.awayScore)))return result('conflict',m);
  if(m.status!=='scheduled'||m.startAt<=now||m.startAt<=payload.lockedAt||m.homeScore!==null||m.awayScore!==null)return result('closed',m);
  const id=dailyId(payload.date,m);
  if(existing.some(x=>x.id===id||x.matchId===m.id))return result('duplicate',m);
  if(a.length&&!ready.has(m.id))return result('review',m);
  const draft=prepareDraft({schemaVersion:1,id,matchId:m.id,source:'analysis-center',category:entry.category,audience:'public',title:entry.title,summary:entry.summary,body:entry.body,directions:[entry.primary,entry.secondary].filter(r=>r!==null)},[m],now);
  return result(a.length?'ready':'review',m,draft);
 });
 // Require full coverage of the source batch; never silently drop unavailable games.
 const allMatched=rows.every(r=>r.draft!==null)&&new Set(rows.map(r=>r.match.id)).size===rows.length;
 const represented=new Set(payload.entries.map(e=>key(payload.date,e.time,e.away,e.home)));
 const omitted=[...new Map([...known,...fresh].filter(m=>m.date===payload.date&&m.status==='scheduled'&&m.startAt>now&&!existing.some(a=>a.matchId===m.id)&&!represented.has(matchKey(m))).map(m=>[m.id,m])).values()];
 const canStage=allMatched&&omitted.length===0&&rows.every(r=>r.state==='ready');
 const handoff=canStage?combineDrafts(rows.map(r=>r.draft),events,articles,now):null;
 const exportText=handoff?serializeHandoff(handoff,events,articles,now):null;
 return {date:payload.date,lockedAt:payload.lockedAt,rows,omitted,canStage,exportText,preparationOnly:allMatched&&omitted.length===0&&!canStage};
}
const countRole=rows=>{
 const c={hit:0,miss:0,push:0,pending:0};
 for(const r of rows)if(r){if(['hit','miss','push'].includes(r.state))c[r.state]++;else c.pending++;}
 return {...c,rate:c.hit+c.miss?c.hit/(c.hit+c.miss):null};
};
// Role split applies ONLY to daily-import IDs, not legacy/manual records.
export function dailyPerformance(rows,date){
 if(!day(date))throw Error('DAILY_DATE');
 const daily=rows.filter(r=>r.sport==='NBA'&&r.match?.date===date&&r.id==='nba-public-'+date.replaceAll('-','')+'-'+String(r.match.id).slice(8)&&/^bdl-nba:[1-9]\d{0,14}$/.test(r.match.id)&&r.directions.length<=2);
 const published=daily.filter(r=>r.visible&&r.publishedAt);
 return {date,approved:daily.length,published:published.length,unverified:daily.length-published.length,primary:countRole(published.map(r=>r.directions[0])),secondary:countRole(published.map(r=>r.directions[1]))};
}
export const taipeiToday=(now=new Date().toISOString())=>taipeiParts(now).slice(0,10);
