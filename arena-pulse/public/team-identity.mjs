// Beta 35: canonical identity directory, offline review candidates and exact provider bindings.
// This never enables a provider, fetches data, or treats a logo URL as authorization.
import {nbaTeams} from './nba-teams.mjs';
import {nbaDirectLogoEnabled,nbaDirectLogoUrl} from './nba-direct-logo-sources.mjs';
import {baseballTeamDirectory,baseballDirectoryVisual} from './baseball-direct-logo-sources.mjs';
import {footballTeamDirectory,footballDirectoryVisual,footballLogoSeason} from './football-direct-logo-sources.mjs';
import {lolTeamDirectory,lolDirectoryVisual} from './lol-direct-logo-sources.mjs';
import {leagueScope} from './contract.mjs';
import {assertSourceAllowed} from './sources.mjs';
const record=(sport,league,teamId,name,english,abbreviation,season,visual,other={})=>Object.freeze({sport,league,teamId,name,english,abbreviation,season,visual:Object.freeze(visual),...other});
export const teamIdentities=Object.freeze([
 ...nbaTeams.map(t=>record('basketball','NBA','nba-team-'+t.abbreviation,t.zhTW,t.english,t.abbreviation,'2026/27',{kind:nbaDirectLogoEnabled?'direct':'pending',text:t.abbreviation,src:nbaDirectLogoEnabled?nbaDirectLogoUrl(t.abbreviation):null})),
 ...baseballTeamDirectory.map(t=>record('baseball',t.league,t.teamId,t.zhTW,t.english,t.abbreviation,'2026',baseballDirectoryVisual(t.teamId))),
 ...footballTeamDirectory.map(t=>record('football',t.league,t.teamId,t.zhTW,t.english,t.abbreviation,footballLogoSeason,footballDirectoryVisual(t.teamId))),
 ...lolTeamDirectory.map(t=>record('lol',t.region,t.teamId,t.name,t.name,t.abbreviation,'2026',lolDirectoryVisual(t.teamId),{homeRegion2027:t.homeRegion2027,qualification2027:t.qualification2027}))
]);
const byId=new Map(teamIdentities.map(t=>[t.teamId,t]));
const scoped=(t,sport,league,season)=>{
 if(!t||t.sport!==sport||t.season!==season)return false;
 if(t.league===league)return true;
 // International 2026 uses the same identity, not a second image or a fixed roster.
 // Regional directory cross-listing is not proof of season/league membership.
 return sport==='lol'&&league==='國際賽';
};
export function teamIdentity(teamId){return byId.get(teamId)??null;}
export function directoryTeamVisual(teamId){return teamIdentity(teamId)?.visual??{kind:'pending',text:'—',src:null};}
// Full exact canonical names only, after case and whitespace normalization; no substring, fuzzy,
// abbreviation-only or ambiguous same-name selection. Results always require manual review.
const norm=name=>typeof name==='string'?name.trim().normalize('NFC').toLowerCase().replace(/\s+/g,' '):'';
export function teamIdentityCandidates({sport,league,season,name}={}){
 const n=norm(name);
 if(!n)return [];
 return teamIdentities.filter(t=>scoped(t,sport,league,season)&&(norm(t.name)===n||norm(t.english)===n)).map(t=>Object.freeze({teamId:t.teamId,name:t.name,english:t.english,status:'review-required'}));
}
const providerScope=Object.freeze({'bdl-nba':['basketball','NBA'],'bdl-mlb':['baseball','MLB'],retrosheet:['baseball','MLB'],cpbl:['baseball','CPBL'],'football-data':['football',...leagueScope.football],openfootball:['football',...leagueScope.football],'api-football':['football',...leagueScope.football],grid:['lol',...leagueScope.lol],pandascore:['lol',...leagueScope.lol],oracle:['lol',...leagueScope.lol]});
const safeId=/^[A-Za-z0-9_-]{1,100}$/;
const key=(source,sport,league,season,providerTeamId)=>JSON.stringify([source,sport,league,season,providerTeamId]);
function validBinding(b){
 const scope=Object.hasOwn(providerScope,b?.source)?providerScope[b.source]:null;
 return !!scope&&scope[0]===b.sport&&scope.slice(1).includes(b.league)&&typeof b.providerTeamId==='string'&&safeId.test(b.providerTeamId)&&typeof b.providerName==='string'&&b.providerName.trim()===b.providerName&&b.providerName.length>0&&b.providerName.length<=120&&scoped(teamIdentity(b.teamId),b.sport,b.league,b.season)&&typeof b.reviewRef==='string'&&b.reviewRef.trim().length>0&&b.reviewRef.length<=160&&b.status==='reviewed';
}
export function buildReviewedTeamBindings(rows=[]){
 if(!Array.isArray(rows))throw Error('TEAM_BINDING_MANIFEST');
 const map=new Map(),reverse=new Set();
 for(const b of rows){
  if(!validBinding(b))throw Error('TEAM_BINDING_INVALID');
  const k=key(b.source,b.sport,b.league,b.season,b.providerTeamId),r=key(b.source,b.sport,b.league,b.season,b.teamId);
  if(map.has(k)||reverse.has(r))throw Error('TEAM_BINDING_DUPLICATE');
  // Copy only the reviewed fields. Never accept image URLs from provider payloads.
  const {source,sport,league,season,providerTeamId,providerName,teamId,reviewRef,status}=b;
  map.set(k,Object.freeze({source,sport,league,season,providerTeamId,providerName,teamId,reviewRef,status}));reverse.add(r);
 }
 return map;
}
// No new source is activated. Existing NBA IDs are already canonical in its validated snapshot.
export const reviewedTeamBindings=buildReviewedTeamBindings([]);
export function resolveReviewedTeamBinding(input,bindings=reviewedTeamBindings){
 if(!input||input.demo!==false||input.source==='demo')return null;
 const b=bindings.get(key(input.source,input.sport,input.league,input.season,input.providerTeamId));
 if(!b||!validBinding(b)||b.source!==input.source||b.sport!==input.sport||b.league!==input.league||b.season!==input.season||b.providerTeamId!==input.providerTeamId||b.providerName!==input.providerName)return null;
 return teamIdentity(b.teamId);
}
// Display requires explicitly permitted source as well as exact reviewed identity.
export function sourceCanDisplayTeam(source,sport,league){
 if(source!=='bdl-nba'||sport!=='basketball'||league!=='NBA')return false;
 try{assertSourceAllowed(source,'offline-test');return true}catch{return false}
}
export function reviewedTeamVisual(input,bindings=reviewedTeamBindings){
 if(!sourceCanDisplayTeam(input?.source,input?.sport,input?.league))return null;
 return resolveReviewedTeamBinding(input,bindings)?.visual??null;
}
