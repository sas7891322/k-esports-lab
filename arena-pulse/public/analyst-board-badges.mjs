// Homepage annotations are derived only from the same verified public records
// used by match details. Never infer picks from a score, team name, or draft.
import {groupMatchAnalyses,groupMatchAuthors} from './analyst-match-groups.mjs';
export function boardAnalysisIndex(rows){
 const map=new Map();
 for(const group of groupMatchAnalyses(rows)){
  if(!['NBA','football'].includes(group.sport))continue;
  const authors=groupMatchAuthors(group);
  if(!authors.length)continue;
  map.set(group.sport+'|'+group.match.id+'|'+group.date,{
   authors:authors.length,
   directions:authors.reduce((count,a)=>count+a.pickCount,0),
   articles:group.articleCount
  });
 }
 return map;
}
export function boardAnalysisForRow(index,row){
 if(row?.exact!==true||!row.id||!row.date)return null;
 const sport=row.sport==='basketball'&&row.league==='NBA'?'NBA':row.sport==='football'?'football':null;
 return sport?index.get(sport+'|'+row.id+'|'+row.date)??null:null;
}
export function boardAnalysisBadge(stats,partial=false){
 if(!stats||!Number.isSafeInteger(stats.authors)||stats.authors<1||!Number.isSafeInteger(stats.directions)||stats.directions<0||!Number.isSafeInteger(stats.articles)||stats.articles<stats.authors)return '';
 const detail=(partial?'至少 ':'')+stats.authors+' 位分析師 · '+(stats.directions?stats.directions+' 個推薦方向':stats.articles+' 篇分析');
 return '<div class="sb-analysis-badge"><span><strong>已有分析</strong><small>'+detail+'</small></span><b>查看分析 ›</b></div>';
}
