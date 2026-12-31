// Reader and author presentation rules: same sport / Taipei date / canonical match ID.
export const sportLabels=Object.freeze({NBA:'NBA',football:'足球',MLB:'MLB',CPBL:'CPBL',LoL:'英雄聯盟'});
export const marketNames=Object.freeze({winner:'獨贏／不讓分',spread:'讓分／受讓',total:'全場大小分',team_total:'單隊大小分',margin:'球隊淨勝分',football:'全場勝／和／負',series_winner:'系列賽勝負',map_spread:'局數讓分',total_maps:'總局數大小',exact_score:'系列賽正確比分',map_winner:'單局勝負',text:'文字分析'});
export const sportOrder=Object.keys(sportLabels);
export function matchDay(t){
 if(t===null||t===undefined||t==='')return '';const date=new Date(t);return Number.isFinite(date.getTime())?new Date(date.getTime()+8*3600000).toISOString().slice(0,10):'';
}
export function authorDates(matches,sport){return [...new Set(matches.filter(m=>m.sport===sport).map(m=>m.startAt?matchDay(m.startAt):m.date).filter(Boolean))].sort();}
export function groupMatchAnalyses(rows,{sport='all',date='',match='',market='all',state='all'}={}){
 const groups=new Map();
 for(const r of rows){
  if(!r.visible||!r.publishedAt||r.performanceExcluded||!r.match?.id||!sportOrder.includes(r.sport))continue;
  const day=matchDay(r.match.startAt);
  if(!day||(sport!=='all'&&(sport==='baseball'?!['MLB','CPBL'].includes(r.sport):r.sport!==sport))||(date&&day!==date)||(match&&r.match.id!==match))continue;
  const dirs=r.directions.length?r.directions:[{market:'text',label:'文字分析',state:null}];
  const chosen=dirs.filter(d=>(market==='all'||d.market===market)&&(state==='all'||(state==='pending'?['pending','review','unverified'].includes(d.state):d.state===state)));
  if(!chosen.length)continue;
  const key=r.sport+'|'+r.match.id;
  if(!groups.has(key))groups.set(key,{sport:r.sport,date:day,match:r.match,markets:new Map(),articles:new Set(),finalScore:null});
  const g=groups.get(key);g.articles.add(r.key);if(r.finalScore)g.finalScore=r.finalScore;
  for(const d of chosen){if(!g.markets.has(d.market))g.markets.set(d.market,[]);g.markets.get(d.market).push({row:r,direction:d});}
 }
 return [...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||sportOrder.indexOf(a.sport)-sportOrder.indexOf(b.sport)||a.match.startAt.localeCompare(b.match.startAt)||a.match.id.localeCompare(b.match.id)).map(g=>({...g,articleCount:g.articles.size,markets:Object.keys(marketNames).filter(m=>g.markets.has(m)).map(m=>({market:m,entries:g.markets.get(m).sort((a,b)=>b.row.publishedAt.localeCompare(a.row.publishedAt)||a.row.key.localeCompare(b.row.key))}))}));
}
// No model-generated content: optional fields contain only the selected event/direction.
export function optionalArticleText({title='',summary='',body='',match,labels=[]}){
 const selected=labels.join('；');
 return {title:title.trim()||(match.sport==='LoL'?match.home+' vs '+match.away:match.away+' vs '+match.home).slice(0,100),summary:summary.trim()||(selected||body.trim()||'賽事分析').slice(0,300),body:body.trim()||selected||'賽事分析'};
}
export function analysisHref({sport='all',date='',match=''}={}){
 const q=new URLSearchParams();if(sport!=='all')q.set('sport',sport);if(date)q.set('date',date);if(match)q.set('match',match);return '/analysts.html'+(q.size?'?'+q:'');
}
// One card per stable author, not one card per market or display name.
export function groupMatchAuthors(group){
 const authors=new Map();
 for(const {market,entries} of group.markets)for(const {row,direction} of entries){
  const id=row.analystId??'editorial-desk';
  if(!authors.has(id))authors.set(id,{id,articles:new Map(),pickCount:0,latest:row.publishedAt});
  const a=authors.get(id);if(!a.articles.has(row.key))a.articles.set(row.key,{row,picks:[]});
  a.articles.get(row.key).picks.push({market,direction});if(market!=='text')a.pickCount++;
  if(row.publishedAt>a.latest)a.latest=row.publishedAt;
 }
 return [...authors.values()].sort((a,b)=>b.latest.localeCompare(a.latest)||a.id.localeCompare(b.id)).map(a=>({...a,articles:[...a.articles.values()]}));
}
