// Reuse the verified, checked-in scoreboard snapshots as a last-resort date source.
// This is not a historical API scan, and does not change the review/settlement ledger.
import {nbaHistory} from './nba-archive-data.mjs';
import {nbaAutoHistory} from './nba-auto-data.mjs';
import {displayHistory} from './nba-auto-core.mjs';
import {archiveDate,archiveTime,teamLabel} from './nba-season-core.mjs';
const saved=()=>{try{return displayHistory(nbaHistory,nbaAutoHistory).flatMap(s=>s.events)}catch{return []}};
const final=e=>e?.status==='final'&&Number.isInteger(e.homeScore)&&Number.isInteger(e.awayScore)&&e.homeScore>=0&&e.awayScore>=0&&e.homeScore!==e.awayScore;
const key=e=>String(e.externalId??e.id).replace(/^bdl-nba:/,'');
const localHref=e=>'/#home?'+new URLSearchParams({sport:'basketball',date:e.date,league:'NBA',status:'final'});
export function nbaDateRows(date,archive,{local=saved()}={}){
 const retained=new Map(local.filter(e=>e.source==='bdl-nba'&&e.demo!==true&&/^bdl-nba:[1-9]\d*$/.test(e.id)&&final(e)).map(e=>[key(e),e]));
 const conflictIds=new Set((archive?.conflicts??[]).map(e=>String(e.id))),rows=new Map();
 for(const r of archive?.games??[]){
  if(!final(r))continue;
  const id=String(r.id),prior=retained.get(id),d=archiveDate(r);
  if(prior){
   const home=teamLabel(r.home).name,away=teamLabel(r.away).name;
   if(prior.date!==d||prior.home!==home||prior.away!==away||prior.homeScore!==r.homeScore||prior.awayScore!==r.awayScore)conflictIds.add(id);
   continue; // same provider ID, retained final wins even if date moved
  }
  if(d!==date)continue;
  rows.set(id,{id,league:r.stage,left:teamLabel(r.home).name,right:teamLabel(r.away).name,score:[r.homeScore,r.awayScore],basis:r.startAt?'taipei':'source',time:archiveTime(r),detail:'來源完賽'+(conflictIds.has(id)?' · 來源更新衝突待核對':' · 待官方核對')});
 }
 for(const [id,e] of retained){
  if(e.date!==date)continue;
  rows.set(id,{id,league:'NBA',left:e.home,right:e.away,score:[e.homeScore,e.awayScore],basis:e.startAt?'taipei':'source',time:e.time??null,detail:'站內已保存完賽快照'+(conflictIds.has(id)?' · 來源更新衝突待核對':' · 待官方核對'),href:localHref(e)});
 }
 return [...rows.values()].sort((a,b)=>(a.time??'99:99').localeCompare(b.time??'99:99')||a.id.localeCompare(b.id));
}
