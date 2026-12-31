// Browser-only handoff validation; role choice is a demo, not server authentication.
import {demoCan,readDemoScenario} from './member-core.mjs';
import {prepareFootballDraft,validateFootballArticles,confirmFootballPublication,footballPerformance} from './football-analysis-core.mjs';
import {reviewBaseKey,stageOfficialRevision} from './openfootball-revision-core.mjs';
import {validateDate,taipeiDate} from './contract.mjs';
import {footballLeagues} from './football-core.mjs';
const fail=c=>{throw Error(c)},iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const scope=l=>{if(l!=='all'&&!footballLeagues.includes(l))fail('INVALID_LEAGUE');return l};
const size=t=>new TextEncoder().encode(t).length;
export const publicationLimit=64000;
export function publicationAccess(storage){
 const s=readDemoScenario(storage),id=s.ok?s.id:'guest';
 return {id,edit:demoCan(id,'article.draft'),review:demoCan(id,'article.review')&&demoCan(id,'fixture.review','football'),inspect:demoCan(id,'system.inspect')};
}
export function requirePublicationAccess(storage,action){if(!['edit','review','inspect'].includes(action)||!publicationAccess(storage)[action])fail('DENIED')}
export function eligibleFootballMatches(events,articles,league,now){
 scope(league);if(!iso(now))fail('INVALID_CLOCK');
 const used=new Set(validateFootballArticles(articles,events).map(a=>a.matchId));
 return events.filter(m=>m.sport==='football'&&m.demo===false&&m.source==='openfootball'&&m.kickoffChecked===true&&m.status==='scheduled'&&m.homeScore===null&&m.awayScore===null&&Number.isFinite(Date.parse(m.startAt))&&Date.parse(m.startAt)>Date.parse(now)&&!used.has(m.id)&&(league==='all'||m.league===league)).sort((a,b)=>Date.parse(a.startAt)-Date.parse(b.startAt));
}
export function footballDraftHandoff(draft,events,articles,now){
 const d=prepareFootballDraft(draft,events,now);
 if(validateFootballArticles(articles,events).some(a=>a.id===d.id||a.matchId===d.matchId))fail('DUPLICATE_ARTICLE_OR_MATCH');
 return JSON.stringify(d,null,2)+'\n';
}
export function readFootballDraftHandoff(raw,events,articles,now){
 if(typeof raw!=='string'||size(raw)>publicationLimit)fail('IMPORT_SIZE');
 return JSON.parse(footballDraftHandoff(JSON.parse(raw),events,articles,now));
}
export function confirmedDraftExport(storage,role,raw,expected,confirmed,events,articles,now){
 requirePublicationAccess(storage,role);if(confirmed!==true||typeof expected!=='string')fail('CONFIRM_REQUIRED');
 const staged=footballDraftHandoff(raw,events,articles,now);
 if(staged!==expected)fail('STALE_PREVIEW');return staged;
}
// A single reviewed score candidate bound to exact active revision, no activation.
export function makeScoreHandoff(input,sourceEvents,review,meta,now){
 if(!iso(now))fail('INVALID_CLOCK');
 const m=sourceEvents.find(x=>x.id===input.id);if(!m)fail('UNKNOWN_MATCH');
 validateDate(input.localDate);
 if(!Array.isArray(input.ft)||input.ft.length!==2||!input.ft.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99)||!Array.isArray(input.refs)||!input.refs.length||input.refs.length>5||input.refs.some(r=>typeof r!=='string'||r.length>2048)||input.localTime!==null&&!/^\d\d:\d\d$/.test(input.localTime))fail('INVALID_RESULT');
 const checked=taipeiDate(new Date(now)),prior=review.checks.find(x=>x.id===m.id)??null;
 const fact={id:m.id,localDate:input.localDate,localTime:input.localTime,ft:input.ft,refs:[...new Set(input.refs)],checked};
 if(prior&&['id','localDate','localTime','ft','refs'].every(k=>JSON.stringify(prior[k])===JSON.stringify(fact[k])))fail('NO_CHANGE');
 const version='beta'+(Number(review.version.match(/^beta(\d+)-r\d+$/)?.[1])+1)+'-r1';
 const batch={version,parent:review.version,sourceCommit:meta.upstreamCommit,checked,records:[{expected:reviewBaseKey(m),previous:prior,fact}],settlementAllowed:false};
 const candidate=stageOfficialRevision(sourceEvents,review.checks,batch,{sourceCommit:meta.upstreamCommit,revision:review.version});
 const next=candidate.reviewed.find(x=>x.id===m.id);
 // Only a past match is eligible; date-only must be strictly before UTC day.
 if(input.localTime!==null){const time=Date.parse(next.date+'T'+next.time+':00+08:00');if(!Number.isFinite(time)||time+90*60000>Date.parse(now))fail('NOT_PAST_MATCH')}
 else if(input.localDate>=now.slice(0,10))fail('DATE_ONLY_NOT_PAST');
 const raw=JSON.stringify(batch,null,2)+'\n';
 return {raw,change:candidate.changes[0],next,previous:review.reviewed.find(x=>x.id===m.id)};
}
export function confirmedScoreExport(storage,input,expected,confirmed,sourceEvents,review,meta,now){
 requirePublicationAccess(storage,'review');if(confirmed!==true)fail('CONFIRM_REQUIRED');
 const staged=makeScoreHandoff(input,sourceEvents,review,meta,now);
 if(staged.raw!==expected)fail('STALE_PREVIEW');return staged.raw;
}
export function publicationRows(articles,ledger,events,league,now){
 scope(league);return footballPerformance(articles,ledger,events,now).rows.filter(r=>league==='all'||r.league===league);
}
export function checkPublicationProof(storage,articles,events,input,now){
 requirePublicationAccess(storage,'review');
 const a=articles.find(x=>x.id===input.articleId);if(!a||input.attested!==true)fail('CONFIRM_REQUIRED');
 const proof={observedAt:input.observedAt,deploymentRef:input.deploymentRef,digest:a.digest};
 confirmFootballPublication(articles,a.id,proof,events,now);
 return {articleId:a.id,...proof,operatorAttestationOnly:true,published:false};
}
