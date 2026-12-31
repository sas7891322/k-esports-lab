// Narrow, manually verified factual subset of the 2027 CPBL provisional calendar,
// announced 2026-11-24 and independently reported by CNA, UDN and Liberty Times.
// Time and venue were not supplied. No scraping, score inference or official game IDs.
import {baseballTeam} from './baseball-source.mjs';
export const CPBL_ANNOUNCEMENT_SOURCE='CPBL 初版賽程（媒體引述聯盟公告）';
export const CPBL_ANNOUNCED_DATE='2026-11-24';
export const CPBL_ANNOUNCEMENT_LINKS=Object.freeze([
 Object.freeze({label:'中央社報導',url:'https://www.cna.com.tw/news/aspt/202611240248.aspx'}),
 Object.freeze({label:'自由體育報導',url:'https://sports.ltn.com.tw/news/paper/1779858'}),
 Object.freeze({label:'聯合新聞網報導',url:'https://udn.com/news/story/7001/9899209'}),
 Object.freeze({label:'CPBL 官方賽程',url:'https://www.cpbl.com.tw/schedule'})
]);
const observedAt='2026-12-28T04:56:59Z';
const sourceRows=[
 ['2027-03-27','AAA','ACN'],
 ['2027-03-28','AAA','AEO'],
 ['2027-03-28','ACN','AKP'],
 ['2027-03-28','ADD','AJL'],
 ['2027-03-30','AJL','AKP'],
 ['2027-03-30','AEO','ACN'],
 ['2027-03-30','ADD','AAA'],
 ['2027-04-05','AKP','ADD']
];
export const cpblAnnouncedFixtures=Object.freeze(sourceRows.map(([date,home,away])=>{
 const homeId='cpbl-team-'+home,awayId='cpbl-team-'+away;
 if(!baseballTeam(homeId)||!baseballTeam(awayId)||home===away)throw Error('Invalid CPBL announcement identity');
 return Object.freeze({id:'cpbl-announced:'+date+':'+home+':'+away,league:'CPBL',season:2027,type:'regular',date,homeId,awayId,
  time:null,startAt:null,venue:null,status:'scheduled',homeScore:null,awayScore:null,inning:null,half:null,homeInnings:Object.freeze([]),awayInnings:Object.freeze([]),
  source:CPBL_ANNOUNCEMENT_SOURCE,publishedDate:CPBL_ANNOUNCED_DATE,observedAt,announcementOnly:true,revision:null});
}));
const key=g=>[g.date,g.homeId,g.awayId].join('|');
// An actual data-feed row supersedes the published date-only entry for that exact
// home/away/date. No fuzzy matching, and an old announcement cannot become a final.
export function withCpblAnnouncements(actual=[],today){
 const known=new Set(actual.filter(g=>g?.league==='CPBL'&&!g.announcementOnly).map(key));
 return [...actual,...cpblAnnouncedFixtures.filter(g=>!known.has(key(g))).map(g=>g.date<today?{...g,status:'unknown'}:{...g})];
}
