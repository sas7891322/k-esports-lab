// Single editorial publisher. Public records derive from the existing reviewed archives;
// this module never grants permissions, changes a ledger, or creates publication proof.
import {prepareDraft,validateArticles} from './article-core.mjs';
import {publicationReport} from './handoff-core.mjs';
import {gradeAnalysis} from './nba-settlement.mjs';
import {footballPerformance,footballVisibleArticles,prepareFootballDraft,validateFootballArticles} from './football-analysis-core.mjs';
import {localCandidate,availableMatches,markets} from './editor-core.mjs';
export const leagues=Object.freeze({NBA:'NBA',football:'五大足球',MLB:'MLB',CPBL:'CPBL',LoL:'英雄聯盟'});
export const publisher=Object.freeze({name:'競技脈動編輯室',brand:'ARENA PULSE',description:'公開賽前分析及賽後績效，由已開通分析師發布。'});
export const supported=Object.freeze(['NBA','football']);
export const outcomes=Object.freeze({hit:'命中',miss:'未中',push:'走盤',pending:'待結算',review:'待覆核',unverified:'待發布證明'});
const verifiedTime=(t,now)=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&Date.parse(t)<=Date.parse(now);
const eventId=(m)=>String(m.id);
const time=(m)=>{const t=Date.parse(m.startAt);return Number.isFinite(t)?new Date(t).toISOString():null};
const matchView=(m)=>({id:eventId(m),league:m.league,home:m.home,away:m.away,startAt:time(m),date:m.date,status:m.status});
export function directionText(rule,match){
 const side=['home','a'].includes(rule.side)?match.home:match.away,dir=rule.direction==='over'?'大':'小';
 switch(rule.market){case'winner':return side+' 獨贏';case'spread':return side+' '+(rule.line>0?'+':'')+rule.line;case'total':return '全場'+dir+' '+rule.line;case'team_total':return side+' 單隊'+dir+' '+rule.line;case'margin':return side+' 淨勝 '+rule.min+'–'+rule.max;case'series_winner':return side+' 系列賽勝';case'map_spread':return side+' 局數 '+(rule.line>0?'+':'')+rule.line;case'total_maps':return '總局數'+dir+' '+rule.line;case'exact_score':return match.home+' '+rule.aScore+' : '+rule.bScore+' '+match.away;case'map_winner':return '第 '+rule.map+' 局 '+side+' 勝';case'football':return rule.direction==='draw'?'和局':rule.direction==='home'?match.home+' 勝':match.away+' 勝';default:throw Error('INVALID_DIRECTION');}
}
function nbaProjection(data,now){
 const {articles,events,audit,reviewLog}=data,report=publicationReport(articles,events,audit,now,reviewLog),byId=new Map(articles.map(a=>[a.id,a])),matches=new Map(events.map(m=>[m.id,m]));
 return report.rows.map(r=>{const a=byId.get(r.id),m=matches.get(a.matchId),match=matchView(m),confirmed=!!r.publishedAt&&r.visible;
  return {key:'NBA:'+a.id,sport:'NBA',id:a.id,title:a.title,summary:a.summary,body:a.body,category:a.category,match,reviewDigest:a.reviewDigest,approvedAt:a.approvedAt,publishedAt:confirmed?r.publishedAt:null,visible:confirmed,proof:r.deploymentRef,finalScore:r.finalScore? [r.finalScore.home,r.finalScore.away]:null,
   directions:r.directions.map((d,i)=>{const rule=a.directions[i],candidate=confirmed?gradeAnalysis({...rule,id:d.id,approved:true,matchId:a.matchId,publishedAt:r.publishedAt},m):null;
    return {market:rule.market,label:directionText(rule,match),state:!confirmed?'unverified':d.status==='settled'?d.outcome:d.status==='review'?'review':'pending',candidate:candidate?.state==='settled'?candidate.outcome:null};})};
 });
}
function footballProjection(data,now){
 const {articles,events,ledger}=data,p=footballPerformance(articles,ledger,events,now),visible=new Set(footballVisibleArticles(articles,events,now).map(a=>a.id)),matches=new Map(events.map(m=>[m.id,m]));
 return p.rows.filter(r=>verifiedTime(r.article.approvedAt,now)).map(r=>{const a=r.article,m=matches.get(a.matchId),match=matchView(m),confirmed=visible.has(a.id)&&verifiedTime(a.proof?.observedAt,now);
  return {key:'football:'+a.id,sport:'football',id:a.id,title:a.title,summary:a.summary,body:a.body,category:'general',match,reviewDigest:a.digest,approvedAt:a.approvedAt,publishedAt:confirmed?a.proof.observedAt:null,visible:confirmed,proof:confirmed?a.proof.deploymentRef:null,finalScore:r.candidate?.score??null,
   directions:[{market:'football',label:directionText({market:'football',direction:a.direction},match),state:!confirmed?'unverified':['hit','miss'].includes(r.state)?r.state:['review-pending','revision-pending'].includes(r.state)?'review':'pending',candidate:r.candidate?.outcome??null}]};
 });
}
export function projectCenter({nba,football},now=new Date().toISOString()){
 if(!verifiedTime(now,now))throw Error('INVALID_CLOCK');
 const rows=[],errors=[];for(const [sport,data,fn] of [['NBA',nba,nbaProjection],['football',football,footballProjection]]){
  try{if(!data||!Array.isArray(data.articles)||!Array.isArray(data.events)||sport==='NBA'&&(!Array.isArray(data.audit)||!Array.isArray(data.reviewLog))||sport==='football'&&!Array.isArray(data.ledger))throw Error('INVALID_ARCHIVE');rows.push(...fn(data,now));}catch{errors.push(sport);}
 }
 return {rows:rows.sort((a,b)=>(b.publishedAt??b.approvedAt).localeCompare(a.publishedAt??a.approvedAt)||a.key.localeCompare(b.key)),errors};
}
export function publicRecords(rows){return rows.filter(r=>r.visible&&r.publishedAt)}
export function countRecords(rows){const eligible=publicRecords(rows).filter(r=>r.performanceExcluded!==true),c={articles:eligible.length,hit:0,miss:0,push:0,pending:0};for(const a of eligible)for(const d of a.directions){if(['hit','miss','push'].includes(d.state))c[d.state]++;else c.pending++;}return {...c,decided:c.hit+c.miss,rate:c.hit+c.miss?c.hit/(c.hit+c.miss):null}}
export function filterRecords(rows,{sport='all',state='all',query=''}={}){const q=String(query).trim().toLowerCase();return rows.filter(r=>(sport==='all'||r.sport===sport)&&(state==='all'||(state==='pending'?r.directions.some(d=>['pending','review','unverified'].includes(d.state)):state==='unverified'?!r.visible:r.directions.some(d=>d.state===state)))&&(!q||[r.title,r.match.home,r.match.away,r.match.league].some(s=>s.toLowerCase().includes(q))));}
export function matchesReady(sport,data,now=new Date().toISOString()){
 if(!verifiedTime(now,now)||!data||!Array.isArray(data.events))return [];
 if(sport==='NBA')return availableMatches(data.events,now).filter(m=>m.demo===false&&m.autoDisplay!==true&&m.settlementAllowed!==false&&m.homeScore===null&&m.awayScore===null);
 if(sport==='football')return data.events.filter(m=>m.demo===false&&m.source==='openfootball'&&m.sport==='football'&&m.status==='scheduled'&&m.kickoffChecked===true&&m.homeScore===null&&m.awayScore===null&&Date.parse(m.startAt)>Date.parse(now)).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt));
 return [];
}
// Existing editors' exact JSON schemas, not a second publishing system. No user-provided
// proof or timestamps accepted. Revalidate before both copy and download.
export function createCandidate(sport,draft,data,now=new Date().toISOString()){
 if(!matchesReady(sport,data,now).some(m=>m.id===draft.matchId))throw Error('NOT_PRE_GAME');
 if(sport==='NBA')return localCandidate(draft,data.events,data.articles,now);
 if(sport==='football'){
  const d=prepareFootballDraft(draft,data.events,now),existing=validateFootballArticles(data.articles,data.events);
  if(existing.some(a=>a.id===d.id||a.matchId===d.matchId))throw Error('DUPLICATE_ARTICLE');return d;
 }
 throw Error('UNSUPPORTED_SPORT');
}
export {markets};

// A checked read-only feed may be used to PREPARE an NBA draft before editorial schedule
// review. It cannot promote a result, create proof, or bypass the regular review script.
export function unreviewedNbaMatches(feed,reviewedEvents,now=new Date().toISOString()){
 if(!verifiedTime(now,now)||!feed||!Array.isArray(feed.snapshots)||!verifiedTime(feed.observedAt,now)||Date.parse(now)-Date.parse(feed.observedAt)>86400000)return [];
 const known=new Set((reviewedEvents??[]).map(m=>m.id));
 return matchesReady('NBA',{events:feed.snapshots.flatMap(s=>s.events)},now).filter(m=>!known.has(m.id));
}
export function createPreparationDraft(draft,feed,reviewed,now=new Date().toISOString()){
 const candidates=unreviewedNbaMatches(feed,reviewed.events,now);
 if(!candidates.some(m=>m.id===draft.matchId))throw Error('NOT_PRE_GAME');
 const d=prepareDraft(draft,candidates,now);
 if(validateArticles(reviewed.articles,reviewed.events).some(a=>a.id===d.id))throw Error('DUPLICATE_ARTICLE');
 return d;
}

