// Platform-neutral OpenFootball manifest and exact season parser.
import {validateDate} from '../public/contract.mjs';
import {convertLocal} from '../public/openfootball-time.mjs';
import {footballTeamDirectory as directory} from '../public/football-direct-logo-sources.mjs';
export const upstreamCommit='d2e7f3a19cc33c927bc094a6206e6251475cfa20';
const day='2026-12-26';
export const observedDate=day;
// Exact source names manually paired against the 2026/27 league directory. No fuzzy/substring matching.
const manifest=[
 ['英超','en','English Premier League 2026/27','Europe/London',380,'60e281f0fcc51cfca1a901353666a688cf62a8ba',[
 ['ARS','Arsenal FC'],['AVL','Aston Villa FC'],['BOU','AFC Bournemouth'],['BRE','Brentford FC'],['BHA','Brighton & Hove Albion FC'],['CHE','Chelsea FC'],['COV','Coventry City FC'],['CRY','Crystal Palace FC'],['EVE','Everton FC'],['FUL','Fulham FC'],['HUL','Hull City AFC'],['IPS','Ipswich Town FC'],['LEE','Leeds United FC'],['LIV','Liverpool FC'],['MCI','Manchester City FC'],['MUN','Manchester United FC'],['NEW','Newcastle United FC'],['NFO','Nottingham Forest FC'],['SUN','Sunderland AFC'],['TOT','Tottenham Hotspur FC']]],
 ['西甲','es','Spain Primera División 2026/27','Europe/Madrid',380,'daf0d8a5ff04578b06ca32927bfcb6609e50797c',[
 ['ATH','Athletic Club'],['ATM','Club Atlético de Madrid'],['OSA','CA Osasuna'],['CEL','RC Celta de Vigo'],['ALA','Deportivo Alavés'],['ELC','Elche CF'],['BAR','FC Barcelona'],['GET','Getafe CF'],['LEV','Levante UD'],['MAL','Málaga CF'],['RAC','Real Racing Club de Santander'],['RAY','Rayo Vallecano de Madrid'],['DEP','RC Deportivo La Coruña'],['ESP','RCD Espanyol de Barcelona'],['BET','Real Betis Balompié'],['RMA','Real Madrid CF'],['RSO','Real Sociedad de Fútbol'],['SEV','Sevilla FC'],['VAL','Valencia CF'],['VIL','Villarreal CF']]],
 ['德甲','de','Deutsche Bundesliga 2026/27','Europe/Berlin',306,'c8696353819299a131f8041513f8c50ee28522a2',[
 ['FCB','FC Bayern München'],['BVB','Borussia Dortmund'],['RBL','RB Leipzig'],['VFB','VfB Stuttgart'],['TSG','TSG 1899 Hoffenheim'],['B04','Bayer 04 Leverkusen'],['SCF','SC Freiburg'],['SGE','Eintracht Frankfurt'],['FCA','FC Augsburg'],['M05','1. FSV Mainz 05'],['FCU','1. FC Union Berlin'],['BMG','Borussia Mönchengladbach'],['HSV','Hamburger SV'],['KOE','1. FC Köln'],['SVW','SV Werder Bremen'],['S04','FC Schalke 04'],['SVE','SV 07 Elversberg'],['SCP','SC Paderborn 07']]],
 ['義甲','it','Italian Serie A 2026/27','Europe/Rome',380,'6b8e10596db7df51f98cd81bb4ea03304e784a1f',[
 ['ATA','Atalanta BC'],['BOL','Bologna FC 1909'],['CAG','Cagliari Calcio'],['COM','Como 1907'],['FIO','ACF Fiorentina'],['FRO','Frosinone Calcio'],['GEN','Genoa CFC'],['INT','FC Internazionale Milano'],['JUV','Juventus FC'],['LAZ','SS Lazio'],['LEC','US Lecce'],['MIL','AC Milan'],['MON','AC Monza'],['NAP','SSC Napoli'],['PAR','Parma Calcio 1913'],['ROM','AS Roma'],['SAS','US Sassuolo Calcio'],['TOR','Torino FC'],['UDI','Udinese Calcio'],['VEN','Venezia FC']]],
 ['法甲','fr','French Ligue 1 2026/27','Europe/Paris',306,'ac75f05d04f914b95d2e70d7e267fd43c32e5d4f',[
 ['PSG','Paris Saint-Germain FC'],['OM','Olympique de Marseille'],['PFC','Paris FC'],['OL','Olympique Lyonnais'],['ASM','AS Monaco FC'],['REN','Stade Rennais FC 1901'],['LOSC','Lille OSC'],['FCL','FC Lorient'],['BRE','Stade Brestois 29'],['RCL','Racing Club de Lens'],['NIC','OGC Nice'],['TFC','Toulouse FC'],['LMF','Le Mans FC'],['EST','ES Troyes AC'],['RCS','RC Strasbourg Alsace'],['AJA','AJ Auxerre'],['SCO','Angers SCO'],['HAC','Le Havre AC']]]
];
const validScore=v=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=99);
export function scorePair(v){
 if(v===undefined)return [null,null];
 if(Array.isArray(v)){if(!validScore(v))throw Error('BAD_SCORE');return [v,null]}
 if(!v||typeof v!=='object'||Object.keys(v).some(k=>!['ft','ht'].includes(k))||!validScore(v.ft)||('ht'in v&&!validScore(v.ht)))throw Error('BAD_SCORE');
 if(v.ht&&v.ht.some((n,i)=>n>v.ft[i]))throw Error('BAD_HALF_SCORE');
 return [v.ft,v.ht??null];
}
export const baselineManifest=Object.freeze({commit:upstreamCommit,observedDate:day,licenseHash:'670154e3538863b2d9891fd5483160fbdfc89164',hashes:Object.freeze(Object.fromEntries(manifest.map(r=>[r[1],r[5]])))});
export function validateRevisionManifest(revision){
 if(!revision||typeof revision.commit!=='string'||! /^[0-9a-f]{40}$/.test(revision.commit)||revision.licenseHash!==baselineManifest.licenseHash||!revision.hashes||Object.keys(revision.hashes).length!==5||Object.keys(baselineManifest.hashes).some(k=>typeof revision.hashes[k]!=='string'||! /^[0-9a-f]{40}$/.test(revision.hashes[k])))throw Error('INVALID_REVISION_MANIFEST');
 validateDate(revision.observedDate);if(revision.observedDate<day)throw Error('STALE_REVISION');
 return revision;
}
export function buildOpenFootballRows(read,revision=baselineManifest){
 validateRevisionManifest(revision);const observation=revision.observedDate;
 const rows=[],summaries=[],allIds=new Set();
 for(const [league,code,title,zone,expected,_oldHash,aliases] of manifest){
  const hash=revision.hashes[code];
  const raw=read(code);if(raw.name!==title||!Array.isArray(raw.matches)||raw.matches.length!==expected)throw Error('SOURCE_SCOPE_OR_COUNT '+code);
  const clubs=directory.filter(t=>t.league===league),byName=new Map(aliases.map(([abbr,name])=>[name,clubs.find(t=>t.abbreviation===abbr)]));
  if(byName.size!==clubs.length||[...byName.values()].some(x=>!x)||new Set([...byName.values()].map(x=>x.teamId)).size!==clubs.length)throw Error('BINDING_MISMATCH');
  const used=new Set(),dupes=new Set(),s={league,code,teams:clubs.length,total:0,timeKnown:0,dateOnly:0,scoreKnown:0,overdueNoScore:0,hash,zone};
  for(const r of raw.matches){
   if(!r||Object.keys(r).some(k=>!['round','date','time','team1','team2','score'].includes(k))||!/^Matchday \d{1,2}$/.test(r.round))throw Error('BAD_ROW');
   const round=Number(r.round.split(' ')[1]),home=byName.get(r.team1),away=byName.get(r.team2);
   if(round<1||round>(clubs.length-1)*2||!home||!away||home===away)throw Error('UNKNOWN_TEAM_OR_ROUND');
   validateDate(r.date);if(r.date<'2026-08-01'||r.date>'2027-06-30')throw Error('OUTSIDE_SEASON');
   const pair=home.teamId+'|'+away.teamId;if(dupes.has(pair))throw Error('DUPLICATE_PAIR');dupes.add(pair);
   used.add(home.teamId);used.add(away.teamId);
   const time=convertLocal(r.date,r.time,zone),[ft,ht]=scorePair(r.score);
   if(ft&&r.date>observation)throw Error('FUTURE_RESULT');
   const id='of-2026-27-'+code+'-'+home.abbreviation+'-'+away.abbreviation;
   if(allIds.has(id))throw Error('DUPLICATE_ID');allIds.add(id);
   const status=ft?'source-result':r.date<observation?'result-missing':'time-unverified';
   s.total++;if(time)s.timeKnown++;else s.dateOnly++;if(ft)s.scoreKnown++;else if(r.date<observation)s.overdueNoScore++;
   // Compact, typed row; no trusted official status or publication flags.
   rows.push([id,league,round,r.date,r.time??null,time?.taipeiDate??null,time?.taipeiTime??null,home.teamId,away.teamId,ft,ht,status]);
  }
  if(used.size!==clubs.length||dupes.size!==clubs.length*(clubs.length-1))throw Error('INCOMPLETE_SEASON');
  summaries.push(s);
 }
 return {source:'openfootball',season:'2026/27',upstreamCommit:revision.commit,observedDate:observation,provisional:true,settlementAllowed:false,summaries,rows};
}
