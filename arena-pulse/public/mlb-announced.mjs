// Limited editorial facts manually cross-checked on 2026-12-28: MLB and CBS
// public opening-week schedules, and the AP report of the season opening pairings.
// Not an API, bulk feed, license grant, or confirmed game results.
import {baseballDate,baseballLocalTime,baseballTeam} from './baseball-source.mjs';
import {baseballTeamDirectory} from './baseball-direct-logo-sources.mjs';
export const MLB_ANNOUNCED_SOURCE='MLB 開幕週賽程公告（公開賽程交叉核對，非即時）';
export const MLB_ANNOUNCEMENT_CHECKED='2026-12-28T09:05:33Z';
const byCode=new Map(baseballTeamDirectory.filter(g=>g.league==='MLB').map(g=>[g.abbreviation,g.teamId]));
// Dates and HH:mm are Eastern daylight time as explicitly stated by the public sources.
const facts=[
 ['2027-03-24','20:10','SEA','BOS'],
 ['2027-03-25','13:10','DET','CWS'],
 ['2027-03-25','13:35','NYY','TOR'],
 ['2027-03-25','14:10','MIL','LAA'],
 ['2027-03-25','16:05','SF','COL'],
 ['2027-03-25','16:05','WSH','PHI'],
 ['2027-03-25','16:10','SD','AZ'],
 ['2027-03-25','16:10','CIN','STL'],
 ['2027-03-25','16:10','TB','BAL'],
 ['2027-03-25','16:10','HOU','TEX'],
 ['2027-03-25','16:10','KC','MIN'],
 ['2027-03-25','16:10','MIA','NYM'],
 ['2027-03-25','16:12','PIT','ATH'],
 ['2027-03-25',null,'CHC','CLE'],
 ['2027-03-25',null,'LAD','ATL'],
 // March 26–28 ET: both MLB and CBS list the same matchups and times.
 ['2027-03-26','18:40','PIT','ATH'],
 ['2027-03-26','18:40','TB','BAL'],
 ['2027-03-26','19:10','HOU','TEX'],
 ['2027-03-26','21:40','SD','AZ'],
 ['2027-03-26','21:40','SEA','BOS'],
 ['2027-03-26',null,'LAD','ATL'],
 ['2027-03-27','13:10','DET','CWS'],
 ['2027-03-27','13:35','PIT','ATH'],
 ['2027-03-27','13:35','NYY','TOR'],
 ['2027-03-27','14:10','KC','MIN'],
 ['2027-03-27','16:05','WSH','PHI'],
 ['2027-03-27','16:10','CIN','STL'],
 ['2027-03-27','16:10','TB','BAL'],
 ['2027-03-27','16:10','MIA','NYM'],
 ['2027-03-27','19:10','MIL','LAA'],
 ['2027-03-27','20:10','HOU','TEX'],
 ['2027-03-27','20:40','SD','AZ'],
 ['2027-03-27','21:05','SF','COL'],
 ['2027-03-27','21:40','SEA','BOS'],
 ['2027-03-27',null,'CHC','CLE'],
 ['2027-03-27',null,'LAD','ATL'],
 ['2027-03-28','13:35','WSH','PHI'],
 ['2027-03-28','13:35','NYY','TOR'],
 ['2027-03-28','13:40','CIN','STL'],
 ['2027-03-28','13:40','DET','CWS'],
 ['2027-03-28','13:40','MIA','NYM'],
 ['2027-03-28','14:10','KC','MIN'],
 ['2027-03-28','14:10','MIL','LAA'],
 ['2027-03-28','16:05','SF','COL'],
 ['2027-03-28','16:10','SEA','BOS'],
 ['2027-03-28','19:20','SD','AZ'],
 ['2027-03-28',null,'CHC','CLE']
];
export function mlbAnnouncementLinks(g){
 const day=g.announcedDate;
 const links=[{label:'MLB 官方公開賽程',url:'https://www.mlb.com/schedule/'+day},{label:'CBS Sports 公開賽程',url:'https://www.cbssports.com/mlb/schedule/'+day.replaceAll('-','')+'/'}];
 if(day<='2027-03-25')links.push({label:'美聯社開幕公告報導',url:'https://www.nbcsports.com/mlb/news/mlb-to-have-earliest-opening-day-on-march-24-in-2027-if-there-is-a-season'});
 return links;
}
export const mlbAnnouncedFixtures=Object.freeze(facts.map(([announcedDate,announcedTime,home,away])=>{
 const homeId=byCode.get(home),awayId=byCode.get(away);
 if(!baseballTeam(homeId)||!baseballTeam(awayId)||homeId===awayId)throw Error('Invalid announced team identity');
 const startAt=announcedTime?new Date(announcedDate+'T'+announcedTime+':00-04:00').toISOString():null;
 return Object.freeze({id:'mlb-announced:'+announcedDate+':'+home+':'+away,league:'MLB',type:'regular',season:2027,homeId,awayId,announcedDate,announcedTime,
  startAt,date:startAt?baseballDate(startAt):null,time:startAt?baseballLocalTime(startAt):null,status:'scheduled',homeScore:null,awayScore:null,inning:null,half:null,
  homeInnings:Object.freeze([]),awayInnings:Object.freeze([]),source:MLB_ANNOUNCED_SOURCE,observedAt:announcedDate<='2027-03-25'?'2026-12-28T05:24:03Z':MLB_ANNOUNCEMENT_CHECKED,announcementOnly:true,revision:null});
}));
const eastern=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
const easternDate=t=>{if(!Number.isFinite(Date.parse(t)))return null;const p=Object.fromEntries(eastern.formatToParts(new Date(t)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const identity=(g,date)=>[g.season,g.homeId,g.awayId,date].join('|');
function remaining(actual){
 const known=new Set(actual.filter(g=>g?.league==='MLB'&&g.type==='regular'&&!g.announcementOnly&&g.startAt).map(g=>identity(g,easternDate(g.startAt))));
 return mlbAnnouncedFixtures.filter(g=>!known.has(identity(g,g.announcedDate)));
}
// Never assign a Taiwan date to a source-only Eastern date. Real accepted provider
// records supersede the exact matchup on the same Eastern date, including revised times.
export function withMlbAnnouncements(actual=[],now=Date.now()){
 return [...actual,...remaining(actual).filter(g=>g.startAt).map(g=>({...g,status:Date.parse(g.startAt)<=now?'unknown':'scheduled'}))];
}
export function mlbTimePending(actual=[],now=Date.now()){
 const today=easternDate(new Date(now).toISOString());
 return remaining(actual).filter(g=>!g.startAt).map(g=>({...g,status:g.announcedDate<today?'unknown':'scheduled'}));
}

