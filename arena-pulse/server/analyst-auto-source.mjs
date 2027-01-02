import {extendedSettlementPreview} from './analyst-extended-settlement-candidate.mjs';
// Independently verified settlement: only cross-confirmed NBA finals from the existing
// validated BDL feed and the NBA's own scoreboard/season schedule. No display writes.
import {fetchFeed,boundedJson} from '../public/nba-feed-core.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {analystDeploymentAllowed} from './analyst-deployment-scope.mjs';
import {readSourceStability} from './analyst-source-stability.mjs';
export const OFFICIAL_NBA_SCHEDULE='https://cdn.nba.com/static/json/staticData/scheduleLeagueV2_1.json';
export const OFFICIAL_NBA_SCOREBOARD='https://cdn.nba.com/static/json/liveData/scoreboard/todaysScoreboard_00.json';
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))?new Date(x).toISOString():null;
const team=x=>'nba-team-'+x;
const score=x=>Number.isSafeInteger(x)&&x>=0&&x<=500;
function seasonGames(official){
 const dates=official?.leagueSchedule?.gameDates;
 if(!Array.isArray(dates)||dates.length>400||dates.some(d=>!Array.isArray(d.games)))throw Error('NBA_SCHEDULE_INVALID');
 const games=dates.flatMap(d=>d.games);
 if(games.length>2500)throw Error('NBA_SCHEDULE_INVALID');
 return games;
}
function dailyGames(official){
 const games=official?.scoreboard?.games;
 if(!Array.isArray(games)||games.length>30)throw Error('NBA_SCOREBOARD_INVALID');
 return games.map(g=>({...g,gameDateTimeUTC:g.gameTimeUTC}));
}
export function crosscheckedNba(data,feed,official,now,scoreboard){
 const groups=[];
 if(official)groups.push(seasonGames(official));
 if(scoreboard)groups.push(dailyGames(scoreboard));
 if(!groups.length||!data.nba||!Array.isArray(feed?.snapshots))throw Error('NBA_SOURCE_INVALID');
 const events=new Map(data.nba.events.map(e=>[e.id,e]));
 let confirmed=0,held=0;
 for(const s of feed.snapshots)for(const e of s.events){
  if(e.status!=='final')continue;
  if(e.updatedAt<=e.startAt||e.updatedAt>now){held++;continue;}
  const matches=groups.map(games=>games.filter(g=>team(g.homeTeam?.teamTricode)===e.homeId&&team(g.awayTeam?.teamTricode)===e.awayId&&iso(g.gameDateTimeUTC)===e.startAt));
  const finals=matches.flat().filter(g=>g.gameStatus===3),old=events.get(e.id);
  // A lagging non-final surface is not proof. Conflicting final scores or ambiguous identities are never accepted.
  if(matches.some(g=>g.length>1)||!finals.length||finals.some(g=>!score(g.homeTeam.score)||!score(g.awayTeam.score)||g.homeTeam.score!==e.homeScore||g.awayTeam.score!==e.awayScore)||e.homeScore===e.awayScore||old&&(old.homeId!==e.homeId||old.awayId!==e.awayId||old.startAt!==e.startAt||old.status==='final'&&(old.homeScore!==e.homeScore||old.awayScore!==e.awayScore))){held++;continue;}
  if(!old||old.status!=='final')events.set(e.id,e);
  confirmed++;
 }
 return {data:{...data,nba:{...data.nba,events:[...events.values()]}},confirmed,held};
}
// Do not equate redundant copies of BALLDONTLIE with independent leagues.
// Two-path fallback is restricted to the explicitly approved preview and KEL production scopes.
export function validatedNbaConsensus(data,archive,rapid,official,scoreboard,now,{allowSameProviderConsensus=false}={}){
 const feeds=[archive,rapid].filter(Boolean),groups=[];
 if(official)groups.push(seasonGames(official));if(scoreboard)groups.push(dailyGames(scoreboard));
 if(!data.nba||!feeds.length)return {data,confirmed:0,held:0,officialConfirmed:0,redundantConfirmed:0};
 const events=new Map(data.nba.events.map(e=>[e.id,e]));
 const perFeed=feeds.map(p=>new Map(p.snapshots.flatMap(s=>s.events).map(e=>[e.id,e])));
 const ids=new Set(perFeed.flatMap(m=>[...m.keys()]));let confirmed=0,held=0,officialConfirmed=0,redundantConfirmed=0;
 const eq=(a,b)=>a.homeId===b.homeId&&a.awayId===b.awayId&&a.startAt===b.startAt&&a.homeScore===b.homeScore&&a.awayScore===b.awayScore;
 const exact=(a,b)=>a.homeId===b.homeId&&a.awayId===b.awayId&&a.startAt===b.startAt;
 for(const id of ids){
  const rows=perFeed.map(m=>m.get(id)).filter(Boolean),final=rows.filter(e=>e.status==='final');
  if(!final.length)continue;
  const e=final.reduce((a,b)=>a.updatedAt>b.updatedAt?a:b),old=events.get(id);
  if(e.updatedAt<=e.startAt||e.updatedAt>now||!score(e.homeScore)||!score(e.awayScore)||e.homeScore===e.awayScore||rows.some(r=>!exact(r,e)||r.status==='final'&&!eq(r,e)||r.status!=='final'&&r.updatedAt>e.updatedAt)||old&&(!exact(old,e)||old.status==='final'&&!eq(old,e))){held++;continue;}
  const matches=groups.map(games=>games.filter(g=>team(g.homeTeam?.teamTricode)===e.homeId&&team(g.awayTeam?.teamTricode)===e.awayId&&iso(g.gameDateTimeUTC)===e.startAt));
  const officialFinal=matches.flat().filter(g=>g.gameStatus===3);
  if(matches.some(g=>g.length>1)||officialFinal.some(g=>!score(g.homeTeam.score)||!score(g.awayTeam.score)||g.homeTeam.score!==e.homeScore||g.awayTeam.score!==e.awayScore)){held++;continue;}
  // Both separately validated feeds must contain FINAL, not one live score
  // mirrored to two URLs. An available official non-final is a veto.
  const officialOK=officialFinal.length>0, redundantOK=allowSameProviderConsensus&&archive&&rapid&&rows.length===2&&final.length===2&&matches.flat().length===0;
  if(!officialOK&&!redundantOK){held++;continue;}
  if(!old||old.status!=='final')events.set(id,{...e,...(!officialOK?{verifiedTwoPathConsensus:true}:{})});
  confirmed++;if(officialOK)officialConfirmed++;else redundantConfirmed++;
 }
 return {data:{...data,nba:{...data.nba,events:[...events.values()]}},confirmed,held,officialConfirmed,redundantConfirmed};
}
export const approvedNbaFallback=env=>env.AP_NBA_SAME_PROVIDER_CONSENSUS!=='false'&&(env.VERCEL_ENV==='preview'&&env.VERCEL_GIT_COMMIT_REF==='analyst-center-development'&&env.VERCEL_GIT_REPO_SLUG!=='k-esports-lab'||env.VERCEL_ENV==='production'&&analystDeploymentAllowed(env));
export async function automaticSource({now,data=loadCenterData(),fetcher=fetch,env=process.env,readStability=readSourceStability,extendedPublications=[]}={}){
 const get=(url,max)=>fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)}).then(r=>boundedJson(r,max));
 const [f,s,d,st]=await Promise.allSettled([fetchFeed({fetcher,now:Date.parse(now)}),Promise.resolve().then(()=>get(OFFICIAL_NBA_SCHEDULE,12*1024*1024)).then(v=>{seasonGames(v);return v}),Promise.resolve().then(()=>get(OFFICIAL_NBA_SCOREBOARD,2*1024*1024)).then(v=>{dailyGames(v);return v}),readStability({now,data,fetcher,footballKey:env.AP_FOOTBALL_DATA_TOKEN,allowSportScoreConsensus:env.AP_FOOTBALL_SPORTSCORE_CONSENSUS==='true'&&analystDeploymentAllowed(env)})]);
 const checks={feed:f.status==='fulfilled'?'available':'unavailable',officialSchedule:s.status==='fulfilled'?'available':'unavailable',officialScoreboard:d.status==='fulfilled'?'available':'unavailable',...(st.status==='fulfilled'?st.value.checks:{otherSports:'unavailable'})};
 const v=st.status==='fulfilled'?st.value:{data,rapid:null,confirmed:0,held:0};
 let result={data:v.data,confirmed:0,held:0,officialConfirmed:0,redundantConfirmed:0};
 try{result=validatedNbaConsensus(v.data,f.status==='fulfilled'?f.value:null,v.rapid,s.status==='fulfilled'?s.value:null,d.status==='fulfilled'?d.value:null,now,{allowSameProviderConsensus:approvedNbaFallback(env)});}catch{console.warn('analyst settlement NBA consistency failed');}
 // A missing provider never hides the archived reviewed data, or blocks unrelated sports.
 const source=result.officialConfirmed?'crosschecked':result.redundantConfirmed?'bdl-two-paths':v.confirmed?'football-crosschecked':'reviewed-archive-only';
 let extendedPreview=[];
 try{extendedPreview=extendedSettlementPreview(extendedPublications,v.extendedEvidence,now);}catch{console.warn('extended settlement candidate validation failed');}
 const summary={...checks,extendedCandidateCount:extendedPreview.filter(x=>x.state==='candidate').length,extendedHeldCount:extendedPreview.filter(x=>x.state==='review').length,nbaEligibleFinals:result.confirmed,nbaHeld:result.held,nbaOfficial:result.officialConfirmed,nbaRedundant:result.redundantConfirmed,footballEligibleFinals:v.confirmed};
 console.info('analyst result source health',summary);
 return {...result,confirmed:result.confirmed+v.confirmed,held:result.held+v.held,source,checks:summary};
}
