import {footballSnapshotVisual} from './football-snapshot.mjs';
import {nbaTeams} from './nba-teams.mjs';
import {leagueScope} from './contract.mjs';
import {directoryTeamVisual,sourceCanDisplayTeam} from './team-identity.mjs';
import {approvedTeamLogos} from './team-logo-registry.mjs';
const nbaById=new Map(nbaTeams.map(t=>['nba-team-'+t.abbreviation,t]));
const token=/^[A-Za-z0-9_-]{1,100}$/;
const localImage=/^\/team-logos\/[a-z0-9_-]+\/(?:[a-z0-9_-]+)\.(?:png|webp)$/;
const key=(sport,league,id)=>JSON.stringify([sport,league,id]);
const validRow=r=>r&&Object.hasOwn(leagueScope,r.sport)&&leagueScope[r.sport].includes(r.league)&&typeof r.teamId==='string'&&token.test(r.teamId)&&typeof r.teamName==='string'&&r.teamName.trim()===r.teamName&&r.teamName.length>0&&r.teamName.length<=120&&typeof r.path==='string'&&localImage.test(r.path)&&typeof r.sourceUrl==='string'&&/^https:\/\/[^\s]+$/.test(r.sourceUrl)&&typeof r.permissionRef==='string'&&r.permissionRef.trim().length>0&&r.usage==='web-display';
export function buildLogoIndex(rows){
 if(!Array.isArray(rows))throw Error('LOGO_MANIFEST');
 const map=new Map();for(const row of rows){
  if(!validRow(row))throw Error('LOGO_ENTRY');
  const k=key(row.sport,row.league,row.teamId);if(map.has(k))throw Error('LOGO_DUPLICATE');
  if(row.sport==='basketball'&&nbaById.get(row.teamId)?.zhTW!==row.teamName)throw Error('LOGO_IDENTITY');
  map.set(k,Object.freeze({...row}));
 }return map;
}
const index=buildLogoIndex(approvedTeamLogos);
const shortName=name=>Array.from(String(name??'').trim()).slice(-2).join('')||'—';
export function teamVisual(match,side,logos=index){
 if(!['home','away'].includes(side))throw Error('TEAM_SIDE');
 const name=match?.[side],id=match?.[side+'Id'],sport=match?.sport,league=match?.league;
 // Never let fictional rows inherit real marks, even with a reused/forged team ID.
 if(match?.demo!==false||match?.source==='demo')return {kind:'demo',text:shortName(name),src:null};
 if(match.source==='openfootball'){const v=footballSnapshotVisual(match,side);return v??{kind:'pending',text:shortName(name),src:null};}
 if(!sourceCanDisplayTeam(match.source,sport,league))return {kind:'pending',text:shortName(name),src:null};
 const nba=sport==='basketball'&&league==='NBA'?nbaById.get(id):null;
 if(sport==='basketball'&&(!nba||nba.zhTW!==name||match.source!=='bdl-nba'))return {kind:'pending',text:shortName(name),src:null};
 const row=logos.get(key(sport,league,id));
 const text=nba?.abbreviation??shortName(name);
 if(!row||!validRow(row)||row.teamName!==name){
  const src=nba&&logos===index?directoryTeamVisual(id).src:null;
  return src?{kind:'direct',text,src}:{kind:'pending',text,src:null};
 }
 return {kind:'official',text,src:row.path};
}
export const nbaTeamDirectory=Object.freeze(nbaTeams.map(t=>Object.freeze({...t,teamId:'nba-team-'+t.abbreviation})));
