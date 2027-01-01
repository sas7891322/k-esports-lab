import {extendedSports,preparationCatalog} from '../public/analyst-unified-preparation.mjs';
import {publicationAuthor,reject} from './analyst-member-core.mjs';
import {loadCenterData,readPreparationFeed} from '../public/analyst-center-data.mjs';
import {matchesReady,projectCenter,unreviewedNbaMatches} from '../public/analyst-center-core.mjs';
import {projectDirectory,performance,scopeAvailable} from '../public/analyst-directory-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
export async function publicationCatalog({member,store,now,data=loadCenterData(),registry=analystDirectory,includeFeed=false,feedReader=readPreparationFeed,directRows=[],directPerformanceRows,paidPerformanceRows,directComplete=true}){
 const authorId=await publicationAuthor(member,store);
 if(!authorId)reject('ANALYST_ONLY',403);
 const projection=projectCenter(data,now),directory=projectDirectory(registry,{...projection,directRows,directPerformanceRows,paidPerformanceRows,directComplete},now);
 const person=directory.people.find(p=>p.id===authorId);
 const sports=(person?.sports??[]).filter(s=>['NBA','football',...extendedSports].includes(s));
 const matches=[];
 const add=(sport,m,preparationOnly)=>matches.push({sport,id:m.id,home:m.home,away:m.away,league:m.league,startAt:new Date(m.startAt).toISOString(),preparationOnly});
 for(const sport of sports){
  if(extendedSports.includes(sport)||!scopeAvailable({...directory,directComplete:true},sport))continue;
  const group=sport==='NBA'?data.nba:data.football;
  for(const m of matchesReady(sport,group,now))if(!(directory.performanceRows??directory.rows).some(a=>a.sport===sport&&a.match.id===m.id&&a.analystId===authorId))add(sport,m,false);
 }
 let feedState=data.publicationScheduleState??'not-requested';
 if(includeFeed&&sports.includes('NBA')&&scopeAvailable({...directory,directComplete:true},'NBA')){
  try{const feed=await feedReader();for(const m of unreviewedNbaMatches(feed,data.nba.events,now))add('NBA',m,true);feedState='checked';}
  catch{feedState='unavailable';}
 }
 const extended=data.preparationCatalog??preparationCatalog(now);
 for(const m of extended.matches)if(sports.includes(m.sport))matches.push(m);
 const stats=scopeAvailable(directory,'all')?performance(directory.performanceRows??directory.rows,{analystId:authorId},now):null;
 const perSport=new Map();const ordered=matches.sort((a,b)=>(a.startAt??a.date).localeCompare(b.startAt??b.date)).filter(m=>{const count=perSport.get(m.sport)??0;perSport.set(m.sport,count+1);return count<300;});
 return {authorId,authorName:person?.name??authorId,sports,stats,feedState,readiness:Object.fromEntries(Object.entries(extended.readiness).filter(([s])=>sports.includes(s))),matches:ordered};
}
