// Personal reader feed: public article rows only. Follows use stable public IDs,
// never email, private account IDs, display names or historical/hidden bodies.
import {publicPerson} from './analyst-profile-core.mjs';
export function followedPeople(model,ids){
 if(!model?.valid||!Array.isArray(model.people)||!Array.isArray(ids))return [];
 const allowed=new Set(ids);
 return model.people.filter(p=>publicPerson(p)&&allowed.has(p.id));
}
export function followedPublicRows(model,ids,author='all'){
 const selected=new Set(followedPeople(model,ids).filter(p=>author==='all'||p.id===author).map(p=>p.id));
 if(!selected.size||!Array.isArray(model.rows))return [];
 return model.rows.filter(r=>r&&selected.has(r.analystId)&&r.visible===true&&typeof r.publishedAt==='string'&&r.publishedAt!==''&&r.hidden!==true&&r.historyOnly!==true&&r.performanceExcluded!==true);
}
export function latestFollowedGroups(groups){
 // Sort by newest publication within the displayed match, rather than match date.
 const latest=g=>g.markets.reduce((value,m)=>m.entries.reduce((v,e)=>e.row.publishedAt>v?e.row.publishedAt:v,value), '');
 return groups.map(g=>({g,at:latest(g)})).sort((a,b)=>b.at.localeCompare(a.at)||b.g.date.localeCompare(a.g.date)||a.g.sport.localeCompare(b.g.sport)||a.g.match.id.localeCompare(b.g.match.id)).map(x=>x.g);
}
