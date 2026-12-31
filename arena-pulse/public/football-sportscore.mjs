// SportScore Widget API: display only. No key, subscription, raw-feed export or settlement.
import {footballTeamDirectory} from './football-direct-logo-sources.mjs';
import {taipeiDate} from './contract.mjs';
import {boundedJson} from './nba-feed-core.mjs';
export const SPORT_SCORE_HOME='https://sportscore.com/';
export const SPORT_SCORE_TERMS='https://sportscore.com/developers/terms/';
export const SPORT_SCORE_TEAM='https://sportscore.com/api/widget/team/';
export const SPORT_SCORE_PERIOD=60000;
const seasons='2026/27';
export const FOOTBALL_SLUGS=Object.freeze({'英超':'english-premier-league','西甲':'spanish-la-liga','德甲':'bundesliga','義甲':'italian-serie-a','法甲':'french-ligue-1'});
// Explicit 96 team identities reviewed against the five public standings tables on 2026-12-27.
const aliases={
 '英超':{ARS:'arsenal',AVL:'aston-villa',BOU:'bournemouth-afc',BRE:'brentford',BHA:'brighton-hove-albion',CHE:'chelsea',COV:'coventry-city',CRY:'crystal-palace',EVE:'everton',FUL:'fulham',HUL:'hull-city',IPS:'ipswich-town',LEE:'leeds-united',LIV:'liverpool',MCI:'manchester-city',MUN:'manchester-united',NEW:'newcastle-united',NFO:'nottingham-forest',SUN:'sunderland',TOT:'tottenham-hotspur'},
 '西甲':{ATH:'athletic-club',ATM:'atletico-madrid',OSA:'ca-osasuna',CEL:'rc-celta',ALA:'deportivo-alaves',ELC:'elche-cf',BAR:'fc-barcelona',GET:'getafe',LEV:'levante',MAL:'malaga',RAC:'racing-santander',RAY:'rayo-vallecano',DEP:'rc-deportivo',ESP:'rcd-espanyol-de-barcelona',BET:'real-betis',RMA:'real-madrid',RSO:'real-sociedad',SEV:'sevilla-fc',VAL:'valencia-cf',VIL:'villarreal-cf'},
 '德甲':{FCB:'fc-bayern-munich',BVB:'borussia-dortmund',RBL:'rb-leipzig',VFB:'vfb-stuttgart',TSG:'tsg-hoffenheim',B04:'bayer-04-leverkusen',SCF:'sc-freiburg',SGE:'eintracht-frankfurt',FCA:'fc-augsburg',M05:'1-fsv-mainz-05',FCU:'1-fc-union-berlin',BMG:'borussia-monchengladbach',HSV:'hamburger-sv',KOE:'fc-koln',SVW:'sv-werder-bremen',S04:'schalke-04',SVE:'sv-07-elversberg',SCP:'sc-paderborn-07'},
 '義甲':{ATA:'atalanta',BOL:'bologna',CAG:'cagliari',COM:'como',FIO:'fiorentina',FRO:'frosinone',GEN:'genoa',INT:'inter-milan',JUV:'juventus',LAZ:'lazio',LEC:'lecce',MIL:'ac-milan',MON:'monza',NAP:'napoli',PAR:'parma',ROM:'as-roma',SAS:'sassuolo',TOR:'torino',UDI:'udinese',VEN:'venezia'},
 '法甲':{PSG:'paris-saint-germain',OM:'marseille',PFC:'paris-fc',OL:'lyon',ASM:'as-monaco',REN:'stade-rennais-fc',LOSC:'losc-lille',FCL:'lorient',BRE:'stade-brestois-29',RCL:'rc-lens',NIC:'ogc-nice',TFC:'toulouse-fc',LMF:'le-mans',EST:'troyes',RCS:'rc-strasbourg-alsace',AJA:'aj-auxerre',SCO:'angers-sco',HAC:'havre-athletic-club'}
};
const bindings=new Map(footballTeamDirectory.map(t=>[t.teamId,{league:t.league,slug:aliases[t.league]?.[t.abbreviation]}]));
export const sportScoreBinding=id=>bindings.get(id)??null;
export const eligibleSportScoreBase=m=>m?.source==='openfootball'&&m.demo===false&&m.season===seasons&&bindings.get(m.homeId)?.league===m.league&&bindings.get(m.awayId)?.league===m.league&&bindings.get(m.homeId)?.slug&&bindings.get(m.awayId)?.slug;
export const validSportScoreBase=m=>eligibleSportScoreBase(m)&&m.homeScore===null&&m.awayScore===null&&!m.scoreChecked;
const validStamp=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(s)&&Number.isFinite(Date.parse(s));
const score=v=>typeof v==='number'&&Number.isInteger(v)&&v>=0&&v<=30?v:typeof v==='string'&&/^(?:0|[1-9]\d?)$/.test(v)&&Number(v)<=30?Number(v):null;
const zones={'英超':'Europe/London','西甲':'Europe/Madrid','德甲':'Europe/Berlin','義甲':'Europe/Rome','法甲':'Europe/Paris'};
const localDate=(d,zone)=>new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
const localTime=d=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
function parseProgress(r){
 if(r.status_text==='Half time'||r.live_minute==='HT')return {phase:'half',minute:null,added:0};
 const phase=r.status_text==='1st half'?'first':r.status_text==='2nd half'?'second':null;
 if(!phase)return null;
 const match=/^(\d{1,2})(?:\+(\d{1,2}))?'?$/.exec(String(r.live_minute??''));
 const min=match?Number(match[1]):null,added=match?.[2]?Number(match[2]):0;
 if(min===null||min<1||min>(phase==='first'?45:90)||phase==='second'&&min<45||added>30||added&&min!==(phase==='first'?45:90))return {phase,minute:null,added:0};
 return {phase,minute:min,added};
}
function parseRow(m,r,at,{loose=false,allowScored=false}={}){
 if(!(allowScored?eligibleSportScoreBase(m):validSportScoreBase(m))||!r||r.competition_slug!==FOOTBALL_SLUGS[m.league]||r.home_slug!==bindings.get(m.homeId).slug||r.away_slug!==bindings.get(m.awayId).slug||!validStamp(r.time))return null;
 const dateObj=new Date(r.time),stamp=dateObj.toISOString();
 // Known kickoff must match exactly. Unknown kickoff may resolve next Taiwan day only
 // when the verified home/away and local match date agree; no arbitrary reschedule.
 const local=localDate(dateObj,zones[m.league]);if(local<'2026-08-01'||local>'2027-06-30')return null;
 if(!loose&&(m.startAt?Date.parse(m.startAt)!==+dateObj:local!==m.sourceDate))return null;
 const id=/^\/football\/match\/[a-z0-9-]+\/([a-z0-9]{8,32})\/$/.exec(r.url??'')?.[1];if(!id)return null;
 const abnormal=({Postponed:'postponed',Cancelled:'cancelled',Interrupted:'suspended',Abandoned:'abandoned'})[r.status_text];
 const status=abnormal??(r.status==='upcoming'?'scheduled':r.status==='live'?'live':r.status==='finished'?'final':null);
 if(!status||status==='scheduled'&&r.status_text==='To be determined')return null;
 const h=score(r.home_score),a=score(r.away_score);
 if(['live','final'].includes(status)&&(h===null||a===null||+dateObj>at+120000))return null;
 if(status==='scheduled'&&(r.home_score!==null||r.away_score!==null))return null;
 if(r.home_shootout_score!=null||r.away_shootout_score!=null)return null;
 const observedAt=new Date(at).toISOString();
 return Object.freeze({id:m.id,providerId:id,homeSlug:r.home_slug,awaySlug:r.away_slug,competition:FOOTBALL_SLUGS[m.league],startAt:stamp,date: taipeiDate(dateObj),time:localTime(dateObj),status,homeScore:['live','final'].includes(status)?h:null,awayScore:['live','final'].includes(status)?a:null,progress:status==='live'?parseProgress(r):null,observedAt});
}
// Only a unique exact league/teams/kickoff meeting; missing matches are not scores or postponements.
export function sportScoreObservation(m,packet,now=Date.now()){
 if(!validSportScoreBase(m)||packet?.sport!=='football'||packet.team?.slug!==bindings.get(m.homeId).slug||!Array.isArray(packet.matches)||packet.matches.length>100)return null;
 // Response timestamp is provider envelope generation time, not estimated game time.
 const sampledAt=validStamp(packet.updated)&&Date.parse(packet.updated)<=now+120000?Math.min(now,Date.parse(packet.updated)):now;
 const found=packet.matches.map(r=>parseRow(m,r,sampledAt)).filter(Boolean);return found.length===1?found[0]:null;
}
export function mergeSportScore(previous,next){
 if(!next)return previous??null;
 if(!previous)return next;
 if(previous.id!==next.id||previous.providerId!==next.providerId||(previous.startAt!==next.startAt&&!next.scheduleProof)||previous.observedAt>next.observedAt||previous.status==='final'||previous.status==='live'&&next.status==='scheduled')return previous;
 return next;
}
export function sportScoreDisplay(m,o){
 if(!validSportScoreBase(m)||!o||o.id!==m.id||o.homeSlug!==bindings.get(m.homeId).slug||o.awaySlug!==bindings.get(m.awayId).slug||o.competition!==FOOTBALL_SLUGS[m.league])return m;
 return {...m,date:o.date,taipeiDate:o.date,startAt:o.startAt,time:o.time,status:o.status,homeScore:o.homeScore,awayScore:o.awayScore,progress:o.progress,sportscore:o,settlementAllowed:false,scoreChecked:false};
}
const MIN=60000, HOUR=60*MIN;
function interval(m,o,now){
 if(!validSportScoreBase(m)||o?.status==='final')return Infinity;
 // Only yesterday/today/next day. 5h pre/post window uses minute checks;
 // older/no-time games use 15–30 minute checks. No hidden-tab or all-season scans.
 const diff=Date.parse(m.date+'T12:00:00+08:00')-now;if(diff< -48*HOUR||diff>36*HOUR)return Infinity;
 const start=Date.parse(o?.startAt??m.startAt??'');
 if(!Number.isFinite(start))return 15*MIN;
 if(start-now>2*HOUR)return Infinity;
 if(now-start>5*HOUR)return 30*MIN;
 return o?.status==='scheduled'&&start-now>15*MIN?15*MIN:MIN;
}
export function sportScoreDue(matches,observations,attempts,now=Date.now(),limit=6){
 return matches.filter(m=>now-(attempts.get(m.id)??-Infinity)>=interval(m,observations.get(m.id),now))
 .filter(m=>Number.isFinite(interval(m,observations.get(m.id),now)))
 .sort((a,b)=>(attempts.get(a.id)??0)-(attempts.get(b.id)??0)||a.id.localeCompare(b.id))
 .slice(0,limit);
}
export async function readSportScoreTeam(m,fetcher=fetch){
 if(!eligibleSportScoreBase(m))throw Error('SPORTSCORE_UNBOUND');
 const u=new URL(SPORT_SCORE_TEAM);u.searchParams.set('sport','football');u.searchParams.set('slug',bindings.get(m.homeId).slug);u.searchParams.set('limit','30');
 const r=await fetcher(u.href,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(9000)});
 if(r.status===429)throw Error('SPORTSCORE_RATE_LIMIT');
 return boundedJson(r,1500000);
}
// Bounded client-local final cache only. No raw payloads, analysis or official database writes.
export function restoreSportScoreFinal(m,o,now=Date.now()){
 if(o?.status!=='final'||!validStamp(o.observedAt)||Date.parse(o.observedAt)>now+120000||now-Date.parse(o.observedAt)>14*24*HOUR)return null;
 const r={competition_slug:o.competition,home_slug:o.homeSlug,away_slug:o.awaySlug,time:o.startAt,url:'/football/match/cached/'+o.providerId+'/',status:'finished',home_score:o.homeScore,away_score:o.awayScore};
 return parseRow(m,r,Date.parse(o.observedAt));
}

// Validate the narrow derived record received from the isolated display service.
// No arbitrary fields, timestamps, provider routes, or settlement flags survive.
export function validateSportScoreRecord(m,o,now=Date.now()){
 if(!o||o.id!==m?.id||!validStamp(o.observedAt)||Date.parse(o.observedAt)>now+120000)return null;
 const status=({scheduled:['upcoming','Not started'],live:['live',o.progress?.phase==='half'?'Half time':o.progress?.phase==='first'?'1st half':o.progress?.phase==='second'?'2nd half':''],final:['finished','Finished'],postponed:['unknown','Postponed'],cancelled:['unknown','Cancelled'],suspended:['unknown','Interrupted'],abandoned:['unknown','Abandoned']})[o.status];
 if(!status||!validStamp(o.startAt))return null;
 const p=o.progress;
 const minute=p?.phase==='half'?'HT':p?.minute==null?null:String(p.minute)+(p.added?'+'+p.added:'');
 const r={competition_slug:o.competition,home_slug:o.homeSlug,away_slug:o.awaySlug,time:o.startAt,url:'/football/match/normalized/'+o.providerId+'/',status:status[0],status_text:status[1],live_minute:minute,home_score:o.homeScore,away_score:o.awayScore};
 const proof=['stable-provider','dual-source'].includes(o.scheduleProof)?o.scheduleProof:null;
 if(o.scheduleProof!=null&&!proof)return null;
 const v=parseRow(m,r,Date.parse(o.observedAt),{allowScored:true,loose:!!proof});
 if(!v||v.date!==o.date||v.time!==o.time||v.status!==o.status||v.homeScore!==o.homeScore||v.awayScore!==o.awayScore||JSON.stringify(v.progress)!==JSON.stringify(o.progress))return null;
 return proof?Object.freeze({...v,scheduleProof:proof}):v;
}

// Independently compare all recent eligible games, including existing OpenFootball / official finals.
// Loose evidence is never published until stable provider identity + repeated observation,
// or a separate exact OpenFootball kickoff, establishes the new schedule.
export function sportScoreEvidence(m,packet,now=Date.now()){
 if(!eligibleSportScoreBase(m)||packet?.sport!=='football'||packet.team?.slug!==bindings.get(m.homeId).slug||!Array.isArray(packet.matches)||packet.matches.length>100)return null;
 const sampledAt=validStamp(packet.updated)&&Date.parse(packet.updated)<=now+120000?Math.min(now,Date.parse(packet.updated)):now;
 const found=packet.matches.map(r=>parseRow(m,r,sampledAt,{allowScored:true,loose:true})).filter(Boolean);
 if(found.length!==1)return null;
 const candidate=found[0];
 const exact=!!packet.matches.map(r=>parseRow(m,r,sampledAt,{allowScored:true})).find(o=>o?.providerId===candidate.providerId);
 return {candidate,exact};
}
