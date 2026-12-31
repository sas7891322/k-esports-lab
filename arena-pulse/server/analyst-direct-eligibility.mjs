import {validateRequest} from '../public/analyst-management-core.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {matchesReady,projectCenter} from '../public/analyst-center-core.mjs';
import {projectDirectory} from '../public/analyst-directory-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
import {prepareDraft} from '../public/article-core.mjs';
import {prepareFootballDraft} from '../public/football-analysis-core.mjs';
const iso=t=>{const d=new Date(t);return (typeof t==='string'||t instanceof Date)&&Number.isFinite(d.getTime())?d.toISOString():null;};
const matchView=m=>({id:m.id,league:m.league,home:m.home,away:m.away,date:m.date,startAt:iso(m.startAt),status:m.status});
export function directEligibility(raw,now,data=loadCenterData(),registry=analystDirectory){
 try{
  const req=validateRequest(raw,now),p=req.payload;if(req.operation!=='article'||p.preparationOnly||p.matchStartAt<=now)return null;
  const projection=projectCenter(data,now),model=projectDirectory(registry,projection,now),g=p.sport==='NBA'?data.nba:data.football;
  if(!model.valid||!model.people.some(a=>a.id===p.analystId&&a.sports.includes(p.sport))||projection.errors.includes(p.sport)||!g)return null;
  const m=matchesReady(p.sport,g,now).find(x=>x.id===p.draft.matchId);
  if(!m||iso(m.startAt)!==p.matchStartAt||g.articles.some(a=>a.id===p.draft.id)||model.rows.some(a=>a.sport===p.sport&&a.match.id===m.id&&a.analystId===p.analystId))return null;
  if(p.sport==='NBA')prepareDraft(p.draft,g.events,now);else prepareFootballDraft(p.draft,g.events,now);
  return {request:req,match:matchView(m)};
 }catch{return null;}
}
