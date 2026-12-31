// The public profile is a read-only projection of the existing verified archive.
// Author identity is the stable public ID, never the display nickname.
import {performance,scopeAvailable,scopePublic} from './analyst-directory-core.mjs?v=public-profile-1';
import {qaAuthor} from './analyst-direct-settlement.mjs';
export const publicPerson=p=>!!p&&!qaAuthor(p.id);
export function profileOverview(model,scope,now){
 const person=model.people.find(p=>p.id===scope.analystId&&publicPerson(p));
 const available=!!person&&scopeAvailable(model,scope.sport??'all');
 if(!available)return {available:false,stats:null,recent:[],hiddenArticles:null};
 const rows=scopePublic(model.performanceRows??model.rows,scope,now).filter(r=>r.performanceExcluded!==true);
 const stats=performance(model.performanceRows??model.rows,scope,now);
 // Use archived market/outcome only. Hidden article titles, text and picks are
 // never recovered; compact rows deliberately contain no such content.
 const recent=rows.flatMap(r=>r.directions.flatMap((d,i)=>['hit','miss','push'].includes(d.state)?[{key:r.key+'|'+i,date:r.match.date,startAt:r.match.startAt,sport:r.sport,market:d.market,state:d.state}]:[]))
  .sort((a,b)=>b.startAt.localeCompare(a.startAt)||a.key.localeCompare(b.key)).slice(0,10);
 return {available:true,stats,recent,hiddenArticles:rows.filter(r=>r.hidden===true).length};
}
