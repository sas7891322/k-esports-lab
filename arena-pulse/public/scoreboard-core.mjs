import {officialReviewedResult} from './nba-official-review-data.mjs';
// Shared presentation only: source records retain their original statuses and identities.
import {boardDate,boardFilters,presentationState,nbaClockPresentation} from './nba-view-core.mjs';
import {taipeiDate,leagueScope} from './contract.mjs';
import {teamVisual} from './team-visual.mjs';
import {directoryTeamVisual} from './team-identity.mjs';
import {footballDisplayById,footballTimeLabel} from './football-snapshot.mjs';
import {footballCenterStatus} from './football-scoreboard.mjs';
import {baseballTeam,baseballStatusLabel} from './baseball-source.mjs';
import {mlbSourceAge} from './baseball-live-core.mjs';
import {lolSourceTeam,lolSourceLeagues,confirmedSeries} from './lol-schedule-core.mjs';
import {verifySeriesMaps} from './lol-series-map-core.mjs';
import {fixtureTimePresentation} from './lol-fixture-evidence.mjs';
import {seriesDisplayState,seriesStatusLabel,seriesProgress,seriesSnapshotStale,savedSeries,seriesBrowseDate} from './lol-series-core.mjs';
export const boardSports=['all','basketball','football','baseball','lol'];
export const sportNames={all:'全部賽事',basketball:'NBA 籃球',football:'足球',baseball:'棒球',lol:'英雄聯盟'};
export const leagueOptions={all:[],basketball:['NBA'],football:leagueScope.football,baseball:['MLB','CPBL'],lol:lolSourceLeagues};
export const dateShift=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
export function scoreboardState(hash,today=taipeiDate()){
 const p=new URLSearchParams(String(hash||'').split('?')[1]||''),sport=boardSports.includes(p.get('sport'))?p.get('sport'):'all';
 return {sport,date:boardDate(p.get('date'),true)??today,league:leagueOptions[sport].includes(p.get('league'))?p.get('league'):'all',status:boardFilters.includes(p.get('status'))?p.get('status'):'all'};
}
export function scoreboardHref(s){
 const sport=boardSports.includes(s.sport)?s.sport:'all',date=boardDate(s.date,true)??taipeiDate(),status=boardFilters.includes(s.status)?s.status:'all',league=leagueOptions[sport].includes(s.league)?s.league:'all';
 return '#home?'+new URLSearchParams({sport,date,league,status});
}
const side=(name,visual,label)=>({name,visual,label});
const score=x=>Number.isInteger(x)&&x>=0?x:null;
const scores=(a,b,scheduled)=>scheduled?[null,null]:[score(a),score(b)];
export function nbaBoardRow(m,now=Date.now()){
 if(m?.demo!==false||m.sport!=='basketball'||m.source!=='bdl-nba')return null;
 const st=presentationState(m,now),c=nbaClockPresentation(m,now);
 return {id:m.id,sport:m.sport,league:m.league,date:m.date,exact:!!m.startAt,time:m.time,kind:st.kind,lastLive:st.kind==='pending'&&m.status==='live',status:st.label,
 left:side(m.home,teamVisual(m,'home'),'主'),right:side(m.away,teamVisual(m,'away'),'客'),scores:scores(m.homeScore,m.awayScore,m.status==='scheduled'),
 clock:c?(c.halftime?'中場休息':c.clock??'時間未提供'):st.kind==='final'?'全場完賽':m.status==='scheduled'?m.time??'時間未提供':st.label,
 progress:c?[c.halftime?'':c.period,c.kind==='stale'?'上次取樣・待更新':''].filter(Boolean).join(' · '):st.kind==='final'?'最終比分':st.kind==='scheduled'?'開賽時間（台灣）':m.status==='scheduled'?'原訂開賽・待更新':'來源狀態',
 stamp:m.updatedAt,source:officialReviewedResult(m)?'NBA 官方賽果已核對':'BALLDONTLIE／NBA 同步資料',href:'/#match/'+encodeURI(m.id)+'?date='+m.date+'&origin=scoreboard'};
}
export function footballBoardRow(m,now=Date.now()){
 if(m?.demo!==false||m.source!=='openfootball')return null;
 const st=presentationState(m,now),c=footballCenterStatus(m,now),base=footballDisplayById(m.id)??m;
 return {id:m.id,sport:'football',league:m.league,date:m.date,exact:!!m.time,time:m.time,kind:st.kind,lastLive:st.kind==='pending'&&m.status==='live',status:st.label,
 left:side(m.home,teamVisual(base,'home'),'主'),right:side(m.away,teamVisual(base,'away'),'客'),scores:scores(m.homeScore,m.awayScore,m.status==='scheduled'),
 clock:c.value,progress:[c.label,c.stale?'上次取樣・待更新':'',m.footballIntegrity?.scoreState==='conflict'?'比分待核對':'',m.footballIntegrity?.scheduleState==='pending'?'賽程待核對':''].filter(Boolean).join(' · '),stamp:m.sportscore?.observedAt??m.openliga?.observedAt??m.observedDate,
 source:m.sportscore?'SportScore／OpenFootball':m.openliga?'OpenLigaDB／OpenFootball':'OpenFootball 快照',when:footballTimeLabel(m),href:'/#match/'+encodeURI(m.id)+'?date='+m.date+'&league='+encodeURIComponent(m.league)+'&origin=scoreboard'};
}
export function baseballBoardRow(g,now=Date.now()){
 const a=baseballTeam(g.homeId),b=baseballTeam(g.awayId);if(!a||!b)return null;
 if(g.announcementOnly){
  if(!g.date)return null;
  const mlb=g.league==='MLB',elapsed=mlb?Date.parse(g.startAt)<=now:g.date<taipeiDate(new Date(now)),kind=elapsed?'pending':'scheduled';
  return {id:g.id,sport:'baseball',league:g.league,date:g.date,exact:true,time:g.time,kind,status:elapsed?'公告時間已過・比分待同步':mlb?'開幕週公告・時間可能異動':'初版公告・時間待公布',
   left:side(a.zhTW,directoryTeamVisual(g.homeId),'主'),right:side(b.zhTW,directoryTeamVisual(g.awayId),'客'),scores:[null,null],
   clock:elapsed?'比分待同步':g.time??'時間待公布',progress:mlb?'開幕週公告（台灣時間，非即時）':'初版對戰公告（台灣日期）',stamp:g.observedAt,source:g.source,
   when:mlb?g.date+' '+g.time+'（台灣時間，公告賽程）':g.date+'（台灣日期，開賽時間未公布）',href:'/baseball-schedule.html?date='+g.date+'&league='+g.league+'&match='+encodeURIComponent(g.id)};
 }
 const stale=mlbSourceAge(g,now),elapsed=g.status==='scheduled'&&Date.parse(g.startAt)<=now;
 const kind=g.status==='final'?'final':g.status==='in_progress'&&!stale?'live':g.status==='scheduled'&&!elapsed?'scheduled':'pending';
 return {id:g.id,sport:'baseball',league:g.league,date:g.date,exact:true,time:g.time,kind,lastLive:kind==='pending'&&g.status==='in_progress',status:stale??(elapsed?'原訂時間已過・狀態待更新':baseballStatusLabel(g)),
 left:side(a.zhTW,directoryTeamVisual(g.homeId),'主'),right:side(b.zhTW,directoryTeamVisual(g.awayId),'客'),scores:scores(g.homeScore,g.awayScore,g.status==='scheduled'),
 clock:g.status==='in_progress'?(Number.isInteger(g.inning)?'第 '+g.inning+' 局':'局數未提供'):g.status==='scheduled'?g.time:baseballStatusLabel(g),
 progress:g.status==='in_progress'?[g.half==='top'?'上半局':g.half==='bottom'?'下半局':'上下半局未提供',stale?'待更新':'來源取樣'].join(' · '):g.status==='final'?(g.league==='CPBL'?'逐局加總・待核對':g.revision?'最終得分・修訂待核對':'最終得分・待核對'):elapsed?'原訂開賽・待更新':kind==='scheduled'?'開賽時間（台灣）':'來源狀態',
 stamp:g.observedAt,source:g.source,href:'/baseball-schedule.html?date='+g.date+'&league='+g.league+'&match='+encodeURIComponent(g.id)};
}
function lolSide(name,league){const t=lolSourceTeam(name,league);return side(t?.abbreviation??name,{src:t?.sourceUrl??null,text:t?.abbreviation??name.slice(0,4),kind:t?'direct':'pending'},'')}
export function lolBoardRow(g,packet,now=Date.now(),verifiedMaps=null){
 const st=seriesDisplayState(g,now),checked=g.id==='trix:900269'&&g.status==='final'&&g.a==='Gen.G Esports'&&g.b==='Bilibili Gaming'&&g.aScore===1&&g.bScore===3?confirmedSeries[0]:null;
 const browse=seriesBrowseDate(g,verifiedMaps);
 const date=checked?.date??browse.date??g.sourceDate;if(!date)return null;
 const timing=fixtureTimePresentation(g);
 const snapshot=st==='live',stale=snapshot&&seriesSnapshotStale(g.sourcePublishedAt??packet.sourceResultsModified??g.liveObservedAt??packet.checkedAt,now),kind=st==='final'?'final':st==='scheduled'?'scheduled':'pending';
 return {id:g.id,sport:'lol',league:g.league,date,exact:!!(checked||browse.date),time:g.time,when:browse.basis==='maps'&&!checked?'單局資料核對日期（台灣）｜開賽時間未提供':g.status==='scheduled'?timing.when:undefined,kind,lastLive:kind==='pending'&&snapshot,status:stale?'上次賽中快照・現況待更新':snapshot?'來源賽中快照・非即時':seriesStatusLabel(g,now),
 left:lolSide(g.a,g.league),right:lolSide(g.b,g.league),scores:scores(g.aScore,g.bScore,g.status==='scheduled'),
 clock:st==='scheduled'?(timing.slot>1?'接續開打':timing.label):st==='final'?'系列賽完賽':snapshot?'比分待即時來源':'狀態待更新',progress:checked?'BO5 · 最終勝局（交叉核對）':stale?'上次比分｜目前局數待更新':st==='scheduled'&&timing.slot>1?'BO1 · 第 '+timing.slot+' 場':Array.isArray(g.lastLiveScore)&&g.lastLiveScore.every(Number.isInteger)&&st!=='final'&&st!=='live'?'上次比分 '+g.lastLiveScore.join(' : ')+'（非目前比分）':seriesProgress(g,now),
 stamp:(g.finalViaSecondary?g.secondaryFinalEvidence?.observedAt:null)??g.secondaryObservedAt??g.sourcePublishedAt??(snapshot?packet.sourceResultsModified:null)??g.liveObservedAt??g.firstFinalObservedAt??packet.checkedAt,source:g.finalViaSecondary?'Esports Schedule／Liquipedia 補充完賽（非即時）':g.secondaryFinalEvidence?'Trixcity／Esports Schedule 賽果一致（同上游）':g.id.startsWith('ess:')?'Esports Schedule／Liquipedia 補充賽程（非即時）':'Trixcity／Liquipedia 來源快照（通常每日）',href:'/lol-schedule.html?'+new URLSearchParams({league:g.league,...(checked||browse.date?{date}:{mode:'saved'}),match:g.id})};
}
export function lolBoardRows(packet,now=Date.now(),games=[]){
 const map=new Map([...savedSeries(packet),...packet.matches].map(g=>[g.id,g]));
 const verified=verifySeriesMaps([...map.values()],games);
 return [...map.values()].map(g=>lolBoardRow(g,packet,now,verified)).filter(Boolean);
}
export function visibleRows(rows,s,{uncertain=false}={}){
 return rows.filter(r=>r&&r.date===s.date&&r.exact!==uncertain&&(s.sport==='all'||r.sport===s.sport)&&(s.league==='all'||r.league===s.league)&&(s.status==='all'||r.kind===s.status||s.status==='live'&&r.lastLive===true))
 .sort((a,b)=>(a.time??'99:99').localeCompare(b.time??'99:99')||a.id.localeCompare(b.id));
}

