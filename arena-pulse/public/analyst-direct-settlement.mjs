// Read-only, reproducible grading of immutable DB publications against reviewed score archives.
// Never uses live/display-only data, client inputs, or a new provider. Never changes a publication.
import {gradeAnalysis,resultFacts} from './nba-settlement.mjs';
import {taipeiDate,validateDate} from './contract.mjs';
const instant=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
const outcomes=['hit','miss','push'];
export const verifiedFootballSources=['football-data','openfootball','openligadb','sportscore'];
const sourceList=v=>Array.isArray(v)&&v.length>=2&&v.length<=4&&v.every((x,i)=>verifiedFootballSources.includes(x)&&(i===0||v[i-1]<x));
const footballHosts={'英超':['www.premierleague.com','www.chelseafc.com'],'西甲':['www.laliga.com','iaas-public-front-pro.laliga.com'],'德甲':['www.bundesliga.com','products.bundesliga.com'],'義甲':['www.legaseriea.it','images.legaseriea.it'],'法甲':['ligue1.com']};
const officialRef=(ref,league)=>{try{const u=new URL(ref);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&footballHosts[league]?.includes(u.hostname);}catch{return false;}};
const scores=(v,max)=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=max);
export const qaAuthor=id=>typeof id==='string'&&/^(?:ap-)?qa(?:-|$)/.test(id);
const held=(state,reason,test=false)=>({states:null,finalScore:null,settlement:{mode:'reviewed-results-v1',state,reason,source:null,revision:null,observedAt:null},performanceExcluded:test});
export function directSettlement({sport,author,draft,snapshot,publishedAt,now,group,verified=true}){
 const test=qaAuthor(author);
 if(test)return held('pending','QA_EXCLUDED',true);
 if(!instant(now)||!instant(publishedAt)||!instant(snapshot?.startAt)||publishedAt>=snapshot.startAt||publishedAt>now)return held('review','PUBLICATION_TIME');
 if(!verified||!Array.isArray(group?.events))return held('review','SOURCE_UNAVAILABLE');
 const matches=group.events.filter(x=>x.id===snapshot.id);
 if(matches.length!==1)return held('review',matches.length?'DUPLICATE_MATCH':'MATCH_MISSING');
 const m=matches[0];
 if(m.demo!==false||m.autoDisplay===true||m.displayRevision===true||m.id!==draft.matchId||m.league!==snapshot.league||m.home!==snapshot.home||m.away!==snapshot.away||m.date!==snapshot.date||instant(m.startAt)!==snapshot.startAt)return held('review','MATCH_IDENTITY_CHANGED');
 if(!['scheduled','live','final'].includes(m.status))return held('review','MATCH_STATUS_REVIEW');
 if(m.status!=='final')return held('pending','NOT_FINAL');
 if(now<=snapshot.startAt)return held('review','FUTURE_RESULT');
 try{
  let states,finalScore,source,revision,observedAt;
  if(sport==='NBA'){
   if(m.settlementAllowed===false||m.source!=='bdl-nba'||m.sport!=='basketball')return held('review','SOURCE_UNVERIFIED');
   const facts=resultFacts(m);
   if(!facts||facts.observedAt<=snapshot.startAt||facts.observedAt>now||!scores([facts.homeScore,facts.awayScore],500))return held('review','INVALID_FINAL');
   states=draft.directions.map((rule,i)=>{const r=gradeAnalysis({...rule,id:draft.id+'-'+(i+1),matchId:draft.matchId,approved:true,publishedAt},m);if(r.state!=='settled')throw Error('INVALID_FINAL');return r.outcome;});
   finalScore=[facts.homeScore,facts.awayScore];source=m.verifiedTwoPathConsensus===true?'nba-bdl-two-paths':'nba-reviewed-archive';revision=facts.revision;observedAt=facts.observedAt;
  }else if(sport==='football'){
   const review=m.review,ft=[m.homeScore,m.awayScore],day=taipeiDate(new Date(now));
   if(m.verifiedFeed){
    const evidence=m.verifiedFeed;
    if(m.source!=='openfootball'||m.sport!=='football'||m.kickoffChecked!==true||!sourceList(evidence.sources)||!scores(ft,99)||instant(evidence.observedAt)!==evidence.observedAt||evidence.observedAt<=snapshot.startAt||evidence.observedAt>now)return held('review','SOURCE_UNVERIFIED');
    const actual=ft[0]===ft[1]?'draw':ft[0]>ft[1]?'home':'away';
    states=[draft.direction===actual?'hit':'miss'];finalScore=ft;source='football-verified-feed';observedAt=evidence.observedAt;revision=JSON.stringify([m.id,m.homeId,m.awayId,snapshot.startAt,...ft,observedAt,evidence.sources]);
   }else{
   // The reviewed baseline is authoritative, even though the display adapter's
   // settlementAllowed flag is false. Only the explicit official review qualifies.
   if(m.source!=='openfootball'||m.sport!=='football'||m.kickoffChecked!==true||m.scoreChecked!==true||review?.kickoffChecked!==true||review?.scoreChecked!==true||!scores(ft,99)||!scores(review.ft,99)||ft.some((n,i)=>n!==review.ft[i])||!Array.isArray(review.refs)||!review.refs.length||review.refs.some(r=>!officialRef(r,m.league))||validateDate(review.checked)>day||review.checked<validateDate(m.sourceDate??m.date))return held('review','SOURCE_UNVERIFIED');
   const actual=ft[0]===ft[1]?'draw':ft[0]>ft[1]?'home':'away';
   states=[draft.direction===actual?'hit':'miss'];finalScore=ft;source='football-official-review';revision=JSON.stringify([m.id,m.homeId,m.awayId,snapshot.startAt,...ft,review.checked]);observedAt=review.checked;
   }
  }else return held('review','UNSUPPORTED_SPORT');
  return {states,finalScore,settlement:{mode:'reviewed-results-v1',state:'settled',reason:null,source,revision,observedAt},performanceExcluded:false};
 }catch{return held('review','INVALID_FINAL');}
}
// A malformed direct row must not feed statistics. No browser-side recalculation
// of predictions or extra source requests; the same-origin server projects them.
export function validDirectSettlementRow(r,now){
 const s=r?.settlement;
 if(!s||s.mode!=='reviewed-results-v1'||!['pending','review','settled'].includes(s.state)||r.performanceExcluded!==qaAuthor(r.analystId)||!Array.isArray(r.directions)||r.directions.length>5||!r.directions.every(d=>d&&typeof d.label==='string'&&['winner','spread','total','team_total','margin','football'].includes(d.market)))return false;
 if(r.performanceExcluded&&s.reason!=='QA_EXCLUDED')return false;
 if(s.state!=='settled')return r.finalScore===null&&s.source===null&&s.revision===null&&s.observedAt===null&&typeof s.reason==='string'&&r.directions.every(d=>d.state===s.state&&d.candidate===null);
 if(r.performanceExcluded||s.reason!==null||!scores(r.finalScore,r.sport==='NBA'?500:99)||typeof s.revision!=='string'||!s.revision||r.match.status!=='final'||r.match.startAt>=now||!r.directions.every(d=>outcomes.includes(d.state)&&d.candidate===null))return false;
 let revision;try{revision=JSON.parse(s.revision);}catch{return false;}
 if(!Array.isArray(revision)||revision[0]!==r.match.id||revision[3]!==r.match.startAt||revision[4]!==r.finalScore[0]||revision[5]!==r.finalScore[1])return false;
 if(r.sport==='NBA')return revision.length===6&&['nba-reviewed-archive','nba-bdl-two-paths'].includes(s.source)&&instant(s.observedAt)===s.observedAt&&s.observedAt>r.match.startAt&&s.observedAt<=now&&r.finalScore[0]!==r.finalScore[1]&&r.directions.every(d=>d.market!=='football');
 if(r.sport==='football'&&s.source==='football-verified-feed')return revision.length===8&&revision[6]===s.observedAt&&sourceList(revision[7])&&instant(s.observedAt)===s.observedAt&&s.observedAt>r.match.startAt&&s.observedAt<=now&&r.directions.length===1&&r.directions[0].market==='football'&&r.directions[0].state!=='push';
 if(r.sport==='football')return revision.length===7&&revision[6]===s.observedAt&&s.source==='football-official-review'&&typeof s.observedAt==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s.observedAt)&&s.observedAt<=taipeiDate(new Date(now))&&r.directions.length===1&&r.directions[0].market==='football'&&r.directions[0].state!=='push';
 return false;
}

