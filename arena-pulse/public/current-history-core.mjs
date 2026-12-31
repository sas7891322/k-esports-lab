// Public verified observations from already existing feed/archives. No provider calls.
// Source-calendar and Taiwan-date records remain separate; series never become map counts.
import {baseballTeam} from './baseball-source.mjs';
const scored=(a,b,max)=>[a,b].every(x=>Number.isSafeInteger(x)&&x>=0&&x<=max);
const named=x=>typeof x==='string'&&x.trim().length>0&&x.length<=160;
const uniq=rows=>{const counts=new Map();for(const r of rows)counts.set(r.id,(counts.get(r.id)??0)+1);return rows.filter(r=>counts.get(r.id)===1)};
export function mlbSavedRows(packet,date){
 return uniq((packet?.games??[]).filter(g=>g.date===date&&g.status==='final'&&g.type!=='spring_training'&&scored(g.homeScore,g.awayScore,999)&&baseballTeam(g.homeId)&&baseballTeam(g.awayId)).map(g=>({id:g.id,league:g.type==='postseason'?'季後賽':'例行賽',left:baseballTeam(g.homeId).zhTW,right:baseballTeam(g.awayId).zhTW,score:[g.homeScore,g.awayScore],basis:'taipei',time:g.time,detail:'已保存全場比分'+(g.revision?' · 來源異動待核對':'')})));
}
const footballFinal=g=>g?.status==='final'&&scored(g.homeScore,g.awayScore,30)&&named(g.home)&&named(g.away);
export function footballCurrentRows(fixtures,workerRows,date){
 const sourceFinals=fixtures.filter(g=>footballFinal(g)&&(g.scoreChecked||g.displayRevision));
 const sourceById=new Set(sourceFinals.map(g=>g.id));
 const source=sourceFinals.filter(g=>g.sourceDate===date).map(g=>({id:g.id,league:g.league,left:g.home,right:g.away,score:[g.homeScore,g.awayScore],basis:'source',detail:'OpenFootball 來源完賽 · 聯賽當地日期'}));
 const backup=workerRows.filter(g=>footballFinal(g)&&g.date===date&&!sourceById.has(g.id)&&(g.sportscore?.status==='final'||g.openliga?.status==='final')).map(g=>({id:g.id,league:g.league,left:g.home,right:g.away,score:[g.homeScore,g.awayScore],basis:'taipei',time:g.time,detail:(g.openliga?'OpenLigaDB':'SportScore')+' 保存比分'+(g.footballIntegrity?.scoreState==='conflict'?' · 異動待核對':' · 非官方獨立確認')}));
 return uniq([...source,...backup]);
}
export function lolSavedSeriesRows(series,date){
 return uniq(series.filter(g=>g.status==='final'&&named(g.a)&&named(g.b)&&g.a!==g.b&&scored(g.aScore,g.bScore,4)&&g.aScore!==g.bScore&&(!g.bestOf||[1,3,5,7].includes(g.bestOf)&&Math.max(g.aScore,g.bScore)===Math.floor(g.bestOf/2)+1&&g.aScore+g.bScore<=g.bestOf)).flatMap(g=>{
  const local=g.date??g.secondaryFinalEvidence?.localDate??null,basis=local?'taipei':'source';
  if((local??g.sourceDate)!==date)return [];
  return [{id:g.id,league:g.league,left:g.a,right:g.b,score:[g.aScore,g.bScore],basis,time:local?g.time:null,detail:(g.bestOf?'BO'+g.bestOf+' · ':'')+'系列賽最終勝局'+(g.secondaryFinalConflict?' · 來源異動待核對':'')}];
 }));
}
