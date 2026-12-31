// Read-only cross-source verification. Never infer a live/current game from a completed result.
const norm=s=>{
 const n=String(s??'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 return ({gengesports:'geng',dplus:'dpluskia'})[n]||n;
};
const pair=(a,b)=>[norm(a),norm(b)].sort().join('|');
const next=day=>{
 const t=Date.parse(day+'T00:00:00Z');
 return Number.isFinite(t)?new Date(t+86400000).toISOString().slice(0,10):null;
};
function eligible(g,m){
 const date=g.date||g.sourceDate;
 return g.status==='final'&&g.league===m.league&&pair(g.a,g.b)===pair(m.a,m.b)
 &&(m.date===date||(!g.date&&m.date===next(date)));
}
export function verifySeriesMaps(series,games){
 const out=new Map();
 if(!Array.isArray(series)||!Array.isArray(games))return out;
 for(const g of series){
  if(g.status!=='final'||!Number.isInteger(g.aScore)||!Number.isInteger(g.bScore)||Math.min(g.aScore,g.bScore)<0||g.aScore===g.bScore)continue;
  const matched=games.filter(m=>eligible(g,m));
  const length=g.aScore+g.bScore;
  if(length<1||length>7||matched.length!==length||new Set(matched.map(m=>m.id)).size!==length||new Set(matched.map(m=>m.date)).size!==1)continue;
  if(matched.some(m=>series.filter(s=>eligible(s,m)).length!==1))continue;
  matched.sort((a,b)=>a.number-b.number);
  const maps=matched.map((m,i)=>{
   if(m.number!==i+1||!['a','b'].includes(m.winner))return null;
   const winner=norm(m[m.winner]);
   return winner===norm(g.a)?{number:m.number,winner:'a',id:m.id}:winner===norm(g.b)?{number:m.number,winner:'b',id:m.id}:null;
  });
  if(maps.some(m=>!m)||maps.filter(m=>m.winner==='a').length!==g.aScore||maps.filter(m=>m.winner==='b').length!==g.bScore)continue;
  out.set(g.id,{maps,mapDate:matched[0].date});
 }
 return out;
}

// Display order only: known series are grouped and use the series' stable team
// orientation. Unmatched maps remain individual source records (no inferred series).
export function orderedHistoryGames(games,series,verifiedMaps){
 const bySeries=new Map(series.map(g=>[g.id,g])),byMap=new Map();
 for(const [id,v] of verifiedMaps){
  const g=bySeries.get(id);if(!g)continue;
  for(const m of v.maps)byMap.set(m.id,{id,g,m});
 }
 return games.map(source=>{
  const verified=byMap.get(source.id);
  return verified?{...source,a:verified.g.a,b:verified.g.b,winner:verified.m.winner,seriesId:verified.id}:source;
 }).sort((a,b)=>b.date.localeCompare(a.date)||a.league.localeCompare(b.league)||
  (a.seriesId??a.id).localeCompare(b.seriesId??b.id)||a.number-b.number||a.id.localeCompare(b.id));
}
