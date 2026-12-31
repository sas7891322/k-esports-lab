import {lolTeamDirectory} from './lol-direct-logo-sources.mjs';
export const lolSourceLeagues=Object.freeze(['LCK','LPL','LEC','LCS','CBLOL','LCP','PCS','VCS','LJL','Worlds','MSI','First Stand','EWC','德瑪西亞盃','KeSPA Cup']);
const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const aliases={'geng':'GEN','gengesports':'GEN','dpluskia':'DK','bilibiligaming':'BLG'};
export function lolSourceTeam(name,league){
 const key=normalize(name), international=!['LCK','LPL','LEC','LCS','CBLOL','LCP','PCS','VCS','LJL'].includes(league);
 const teams=lolTeamDirectory.filter(t=>international||t.region===league);
 const alias=aliases[key];
 const matches=teams.filter(t=>normalize(t.name)===key||(alias&&t.abbreviation===alias));
 return matches.length===1?matches[0]:null;
}
export function sourceGames(snapshot,{period='today',league='all',day='',today}){
 if(!snapshot||!Array.isArray(snapshot.games)||!/^\d{4}-\d{2}-\d{2}$/.test(today))return [];
 const recent=new Date(today+'T00:00:00Z');recent.setUTCDate(recent.getUTCDate()-13);
 const from=recent.toISOString().slice(0,10);
 const games=period==='saved'||day?[...snapshot.games,...(snapshot.archivedGames||[])]:snapshot.games;
 return games.filter(g=>(league==='all'||g.league===league)&&(day?g.date===day:(period==='archive'||period==='saved')?true:period==='recent'?g.date>=from&&g.date<=today:period==='today'?g.date===today:false));
}
// One independent series result, explicitly not an automated feed.
export const confirmedSeries=Object.freeze([{id:'worlds-2026-final',date:'2026-11-15',league:'Worlds',a:'Bilibili Gaming',b:'Gen.G',aScore:3,bScore:1,format:'BO5',source:'https://dotesports.com/league-of-legends/news/blg-win-worlds-championship-2026',scheduleSource:'https://liquipedia.net/leagueoflegends/Match%3AID_Wrd26KnOut_R03-M001'}]);
export function sourceSeries({period,league,day,today}){
 return sourceGames({games:confirmedSeries},{period,league,day,today});
}
