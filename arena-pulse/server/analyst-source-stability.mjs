// Read-only checks of already authorized, public feeds. No request to paid endpoints,
// no provider key in replies, no changes to the current scoreboard workers.
import {fetchRapidFeed} from '../public/nba-rapid-feed.mjs';
import {readFootballBoard} from '../public/football-worker-feed.mjs';
import {validateSportScoreRecord} from '../public/football-sportscore.mjs';
import {readMlbFeed,readMlbDay} from '../public/baseball-live-core.mjs';
import {assertCpblPacket} from '../public/baseball-cpbl-source.mjs';
import {cpblSourcePacket} from '../public/baseball-cpbl-source-data.mjs';
import {assertCpblHistory} from '../public/cpbl-history-core.mjs';
import {combineCpblHistory} from '../public/cpbl-history-maintenance.mjs';
import cpblHistory from '../public/cpbl-history-data.mjs';
import cpblMaintained from '../public/cpbl-history-maintained-data.mjs';
import {cpblReleaseSnapshot} from '../public/cpbl-release-data.mjs';
import lolArchive from '../public/lol-2026-archive-data.mjs';
import {lolAnalysisReadiness,lolSeriesEvidence} from '../public/lol-analysis-readiness.mjs';
import {baseballSourcePacket} from '../public/baseball-source-data.mjs';
import {assertBaseballPacket} from '../public/baseball-source.mjs';
import {readLolNative} from '../public/lol-native-feed.mjs';
import {lolSeriesSnapshot} from '../public/lol-series-data.mjs';
import {taipeiDate} from '../public/contract.mjs';
import {boundedJson} from '../public/nba-feed-core.mjs';
import {footballTeamDirectory} from '../public/football-direct-logo-sources.mjs';
import {mlbArchiveAgreement,cpblArchiveAgreement,baseballReadiness} from '../public/baseball-analysis-core.mjs';
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const score=(v,max=99)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const same=(a,b)=>a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
const age=(now,x)=>Number.isFinite(Date.parse(x))?Math.max(0,now-Date.parse(x)):null;
const latest=(arr,field)=>arr.map(v=>iso(v[field])).filter(Boolean).sort().at(-1)??null;
export const CPBL_LATEST_RELEASE='https://api.github.com/repos/rebas-tw/rebas.tw-open-data/releases/latest';
export async function readCpblRelease(fetcher,now){
 const res=await fetcher(CPBL_LATEST_RELEASE,{method:'GET',redirect:'error',cache:'default',signal:AbortSignal.timeout(8000),headers:{Accept:'application/vnd.github+json'}});
 const r=await boundedJson(res,300000);
 if(!/^v\d+\.\d+\.\d+-20\d\d$/.test(r?.tag_name??'')||r.draft!==false||r.prerelease!==false||r.html_url!=='https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+r.tag_name||!iso(r.published_at)||iso(r.published_at)>now||!Array.isArray(r.assets))throw Error('CPBL_RELEASE_INVALID');
 const candidate=iso(r.published_at)>=iso(cpblReleaseSnapshot.publishedAt)&&r.assets.some(a=>a.name==='CPBL-'+r.tag_name.slice(-4)+'-OpenData.zip'&&typeof a.digest==='string'&&/^sha256:[a-f0-9]{64}$/.test(a.digest));
 if(!candidate)throw Error('CPBL_RELEASE_INVALID');
 // The persisted watch packet covers the release-tag season only. Other seasons
 // may be attached to the same release and are not revisions of these files.
 const seasonAsset=new RegExp('^CPBL-'+r.tag_name.slice(-4)+'-(?:(?:Challenge|TaiwanSeries)-)?OpenData\\.zip$');
 const facts=r.assets.filter(a=>seasonAsset.test(a?.name??'')).map(a=>({name:a.name,size:a.size,id:a.id,updatedAt:a.updated_at,digest:a.digest})).sort((a,b)=>a.name.localeCompare(b.name));
 if(!facts.length||new Set(facts.map(a=>a.name)).size!==facts.length||new Set(facts.map(a=>a.id)).size!==facts.length||facts.some(a=>!Number.isSafeInteger(a.size)||a.size<=0||a.size>50_000_000||!Number.isSafeInteger(a.id)||a.id<=0||!iso(a.updatedAt)||iso(a.updatedAt)>now||!/^sha256:[a-f0-9]{64}$/.test(a.digest??'')))throw Error('CPBL_RELEASE_INVALID');
 const saved=[...(cpblReleaseSnapshot.assetFacts??[])].sort((a,b)=>a.name.localeCompare(b.name));
 const unchanged=JSON.stringify(facts)===JSON.stringify(saved);
 return {tag:r.tag_name,publishedAt:r.published_at,state:r.tag_name===cpblReleaseSnapshot.tag?(unchanged?'same-tag':'same-tag-revision'):'candidate-release'};
}
export function mlbRedundantFinals(primary,archive,now){return mlbArchiveAgreement(primary,archive,now);}
export function qualifiedLolSeries(packet,archive,now){
 const verified=new Set(lolSeriesEvidence(packet,archive,now).qualified.map(g=>g.id));
 return [...(packet?.archivedFinals??[]),...(packet?.matches??[])].filter(g=>verified.has(g.id));
}
export const FOOTBALL_DATA_URL='https://api.football-data.org/v4/matches';
const codes={'英超':'PL','德甲':'BL1','西甲':'PD','義甲':'SA','法甲':'FL1'};
const teamById=new Map(footballTeamDirectory.map(t=>[t.teamId,t]));
// Exact code with exact reviewed kickoff and competition/matchday. Aliases are explicit, never fuzzy.
// Unmapped teams are held instead of risking an incorrect match.
const fdAliases={'英超':{BRI:'BHA'},'德甲':{BAY:'FCB',RBL:'RBL',LEV:'B04',MAI:'M05',UNI:'FCU',BMG:'BMG',KOL:'KOE',BRE:'SVW',S04:'S04',ELV:'SVE',PAD:'SCP'},'西甲':{ATM:'ATM',OSA:'OSA',CEL:'CEL',ALA:'ALA',ESP:'ESP',BET:'BET',RAC:'RAC',DEP:'DEP'},'義甲':{ACM:'MIL',INT:'INT',ROM:'ROM'},'法甲':{MAR:'OM',LYO:'OL',MON:'ASM',LIL:'LOSC',LOR:'FCL',LEN:'RCL',STR:'RCS',AUX:'AJA',ANG:'SCO',LEH:'HAC'}};
function fdCode(sport,t){if(typeof t!=='string'||!/^([A-Z0-9]{2,5})$/.test(t))return null;return fdAliases[sport]?.[t]??t;}
export function footballDataFinals(packet,events,now){
 if(!Array.isArray(packet?.matches)||packet.matches.length>1000)throw Error('FOOTBALL_DATA_SCHEMA');
 const out=[],seen=new Set(),mapped=new Set();
 for(const r of packet.matches){
  if(!Number.isSafeInteger(r?.id)||seen.has(r.id))throw Error('FOOTBALL_DATA_ID');
  seen.add(r.id);
  if(r.status!=='FINISHED'||r.score?.duration!=='REGULAR'||!score(r.score.fullTime?.home)||!score(r.score.fullTime?.away)||!iso(r.utcDate)||!iso(r.lastUpdated))continue;
  const at=iso(r.utcDate),observed=iso(r.lastUpdated);
  if(observed<=at||observed>now)continue;
  const match=events.filter(m=>m.kickoffChecked===true&&codes[m.league]===r.competition?.code&&m.round===r.matchday&&iso(m.startAt)===at&&teamById.get(m.homeId)?.abbreviation===fdCode(m.league,r.homeTeam?.tla)&&teamById.get(m.awayId)?.abbreviation===fdCode(m.league,r.awayTeam?.tla));
  if(match.length!==1)continue;
  const m=match[0];
  if(mapped.has(m.id))throw Error('FOOTBALL_DATA_AMBIGUOUS');mapped.add(m.id);
  out.push({id:m.id,league:m.league,homeId:m.homeId,awayId:m.awayId,startAt:at,homeScore:r.score.fullTime.home,awayScore:r.score.fullTime.away,observedAt:observed,provider:'football-data'});
 }
 return out;
}
export async function readFootballData({key,now,events,fetcher=fetch}){
 if(typeof key!=='string'||!key.trim())return null;
 const to=new Date(Date.parse(now)+86400000).toISOString().slice(0,10),from=new Date(Date.parse(now)-14*86400000).toISOString().slice(0,10);
 const url=new URL(FOOTBALL_DATA_URL);url.searchParams.set('dateFrom',from);url.searchParams.set('dateTo',to);url.searchParams.set('competitions','PL,BL1,PD,SA,FL1');url.searchParams.set('status','FINISHED');
 const res=await fetcher(url.toString(),{method:'GET',headers:{'X-Auth-Token':key},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
 return footballDataFinals(await boundedJson(res,2*1024*1024),events,now);
}
export function automaticFootball(data,packets,fd,now,{allowSportScoreConsensus=false}={}){
 if(!Array.isArray(data?.football?.events))return {data,confirmed:0,held:0};
 const byId=new Map(data.football.events.map(e=>[e.id,e]));
 const evidence=new Map(),blocked=new Set(),suspect=new Map(),nonFinal=new Map();
 function add(r,provider){
  const m=byId.get(r?.id);
  if(!m||!m.kickoffChecked||m.sport!=='football'||m.demo!==false||!m.startAt||m.league!==r.league||m.homeId!==r.homeId||m.awayId!==r.awayId)return;
  if(iso(m.startAt)!==iso(r.startAt)||!iso(r.observedAt)||iso(r.observedAt)<=iso(m.startAt)||iso(r.observedAt)>now){blocked.add(m.id);return;}
  if(!score(r.homeScore)||!score(r.awayScore))return;
  if(!evidence.has(m.id))evidence.set(m.id,new Map());
  const e=evidence.get(m.id),old=e.get(provider);
  if(old&&!same(old,r)){blocked.add(m.id);return;}
  if(!old||r.observedAt>old.observedAt)e.set(provider,r);
 }
 for(const p of packets){
  // SportScore remains display-only unless explicitly authorized for derived analytics.
  // Even then, an exact final can contribute only ONE vote alongside another provider.
  for(const h of p.holds??[])blocked.add(h.id);
  for(const r of p.records??[]){
   if(r.status==='final'){
    const old=suspect.get(r.id);if(old&&(!same(old,r)||iso(old.startAt)!==iso(r.startAt)))blocked.add(r.id);suspect.set(r.id,r);
    const m=byId.get(r.id);
    if(allowSportScoreConsensus&&m?.kickoffChecked===true&&m.startAt&&iso(m.startAt)===iso(r.startAt)){
     const checked=validateSportScoreRecord(m,r,Date.parse(now));
     if(checked&&checked.status==='final'&&iso(checked.observedAt)>iso(m.startAt)&&iso(checked.observedAt)<=now)add({...checked,league:m.league,homeId:m.homeId,awayId:m.awayId},'sportscore');
    }
   }
   else if(['live','postponed','cancelled','suspended','abandoned'].includes(r.status)&&iso(r.observedAt)&&iso(r.observedAt)<=now){const old=nonFinal.get(r.id);if(!old||iso(old.observedAt)<iso(r.observedAt))nonFinal.set(r.id,r);}
  }
  for(const r of p.secondary??[])if(score(r.homeScore)&&score(r.awayScore))add(r,'openfootball');
  for(const r of p.openliga??[])if(r.status==='final'){if(r.revision)blocked.add(r.id);else add(r,'openligadb');}
 }
 for(const r of fd??[])add(r,'football-data');
 let confirmed=0,held=0;
 for(const [id,votes] of evidence){
  const m=byId.get(id),rows=[...votes.values()],first=rows[0],primary=suspect.get(id),pending=nonFinal.get(id);
  const conflictingStatus=pending&&iso(pending.observedAt)>=latest(rows,'observedAt');
  if(m.status==='final'&&m.scoreChecked===true)continue; // never mutate reviewed baseline
  // The public open-source checks must agree with each other; a displayed conflict
  // also prevents new results from entering the immutable performance ledger.
  if(blocked.has(id)||conflictingStatus||rows.length<2||rows.some(r=>!same(first,r))||primary&&(!same(first,primary)||iso(primary.startAt)!==iso(m.startAt))||score(m.homeScore)&&score(m.awayScore)&&!same(first,m)){held++;continue;}
  const sources=[...votes.keys()].sort();
  byId.set(id,{...m,status:'final',homeScore:first.homeScore,awayScore:first.awayScore,verifiedFeed:{sources,observedAt:latest(rows,'observedAt')}});confirmed++;
 }
 return {data:{...data,football:{...data.football,events:[...byId.values()]}},confirmed,held};
}
const success=x=>x.status==='fulfilled';
export async function readSourceStability({now,data,fetcher=fetch,footballKey=null,allowSportScoreConsensus=false}){
 const n=Date.parse(now),today=taipeiDate(new Date(n));
 const tasks=[
  fetchRapidFeed({fetcher,now:n,allowStale:true}),readFootballBoard('recent',fetcher,n),readFootballBoard(today,fetcher,n),
  readMlbFeed(fetcher),readLolNative(lolSeriesSnapshot,{fetcher,now:n}),readFootballData({key:footballKey,now,events:data.football?.events??[],fetcher})
 ];
 const [rapid,recent,current,mlb,lol,fd,release]=await Promise.allSettled([...tasks,readCpblRelease(fetcher,now)]);
 let cpbl=null,cpblFull=null,mlbArchive=null;
 try{cpbl=assertCpblPacket(cpblSourcePacket);}catch{}
 try{cpblFull=combineCpblHistory(assertCpblHistory(cpblHistory),cpblMaintained);}catch{}
 try{mlbArchive=assertBaseballPacket(baseballSourcePacket);}catch{}
 const m=success(mlb)?mlb.value:null,l=success(lol)?lol.value:null;
 const packets=[recent,current].filter(success).map(x=>x.value);
 // Do NOT sample every day of the season: the feed's most recent final day is the
 // only extra lookup in a scheduled pass, and is a read of our existing archive.
 const latestDay=(m?.games??mlbArchive?.games??[]).filter(g=>g.status==='final').map(g=>g.date).sort().at(-1);
 let mlbDay=null;try{if(latestDay)mlbDay=await readMlbDay(latestDay,fetcher);}catch{}
 const mlbVerified=mlbRedundantFinals(m??mlbArchive,mlbDay,now);
 const cpblVerified=cpbl&&cpblFull?cpblArchiveAgreement(cpbl,cpblFull,now):[];
 const baseball=baseballReadiness({now});
 let lolEvidence={matched:[],qualified:[],mapCount:0},lolSchedule={summary:{saved:0,confirmed:0,leagues:[]}};try{lolEvidence=lolSeriesEvidence(l??lolSeriesSnapshot,lolArchive,now);lolSchedule=lolAnalysisReadiness(l??lolSeriesSnapshot,now);}catch{}
 const p=automaticFootball(data,packets,success(fd)?fd.value:null,now,{allowSportScoreConsensus});
 return {data:p.data,rapid:success(rapid)?rapid.value:null,confirmed:p.confirmed,held:p.held,
  // Server-only candidate evidence; never included in the public scores response or stored in the ledger.
  extendedEvidence:{baseball:{MLB:mlbVerified,CPBL:cpblVerified},lolPacket:l??lolSeriesSnapshot,lolArchive},
  checks:{
   nbaRapid:{available:success(rapid),observedAt:success(rapid)?rapid.value.observedAt:null,ageMs:success(rapid)?age(n,rapid.value.observedAt):null},
   football:{recent:success(recent),today:success(current),sportScoreConsensus:allowSportScoreConsensus,footballData:!footballKey?'unconfigured':success(fd)?'available':'unavailable',openfootballFinals:packets.flatMap(p=>p.secondary??[]).filter(r=>score(r.homeScore)&&score(r.awayScore)).length,openligaFinals:packets.flatMap(p=>p.openliga??[]).filter(r=>r.status==='final').length,eligibleFinals:p.confirmed,held:p.held},
   mlb:{available:!!m,observedAt:m?.observedAt??mlbArchive?.observedAt??null,finals:(m?.games??mlbArchive?.games??[]).filter(g=>g.status==='final'&&!g.revision).length,matchedArchiveFinals:mlbVerified.length,announced:baseball.summary.MLB.announced,kickoffKnown:baseball.summary.MLB.kickoffKnown,publicationReady:0,settlement:'publication-not-enabled'},
   cpbl:{available:!!cpbl&&!!cpblFull,release:cpbl?.release??null,observedAt:cpbl?.observedAt??null,finals:cpblFull?.rows?.length??0,matchedArchiveFinals:cpblVerified.length,announced:baseball.summary.CPBL.announced,kickoffKnown:baseball.summary.CPBL.kickoffKnown,publicationReady:0,latestRelease:success(release)?release.value.tag:null,releaseStatus:success(release)?release.value.state:'unavailable',settlement:'historical-release-only'},
   lol:{available:!!l?.nativeAvailable?.results,observedAt:l?.nativePublication?.results??lolSeriesSnapshot.sourceResultsModified,finals:[...(l??lolSeriesSnapshot).matches,...((l??lolSeriesSnapshot).archivedFinals??[])].filter(g=>g.status==='final').length,independentMapConfirmed:lolEvidence.qualified.length,mapAgreement:lolEvidence.matched.length,archivedMaps:lolEvidence.mapCount,scheduled:lolSchedule.summary.saved,sourceCheckedSchedule:lolSchedule.summary.confirmed,scheduleLeagues:lolSchedule.summary.leagues,publicationReady:0,settlement:'publication-not-enabled'}
  }};
}
