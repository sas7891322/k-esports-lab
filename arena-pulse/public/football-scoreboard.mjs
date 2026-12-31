import {footballScoreCheckLabel} from './football-integrity.mjs';
// Shared football display status; does not extrapolate clock or invent scores.
export function footballCenterStatus(m,now=Date.now()){
 if(m.sportscore){
  const o=m.sportscore;
  if(o.status==='live'){
   const stale=now-Date.parse(o.observedAt)>150000,p=o.progress;
   return {value:p?.phase==='half'?'中場休息':p?.minute==null?'時間未提供':String(p.minute)+(p.added?'+'+p.added:'')+'′',label:p?.phase==='first'?'上半場':p?.phase==='second'?'下半場':p?.phase==='half'?'':'節次未提供',kind:stale?'stale':p?.phase==='half'?'break':p?.minute==null?'missing':'live',stale};
  }
  if(o.status==='final')return {value:'全場完賽',label:footballScoreCheckLabel(m.footballIntegrity?.scoreState)||'來源比分 · 待核對',kind:'break'};
  if(o.status!=='scheduled')return {value:({postponed:'延期',cancelled:'取消',suspended:'暫停',abandoned:'中止'})[o.status]??'狀態未確認',label:'來源狀態 · 待核對',kind:'missing'};
 }
 if(m.homeScore!=null&&m.awayScore!=null)return {value:m.scoreChecked||m.displayRevision||m.openliga?'全場完賽':'來源全場比分',label:footballScoreCheckLabel(m.footballIntegrity?.scoreState)||(m.scoreChecked?'官方比分抽查':'非即時 · 待核對'),kind:'break'};
 return {value:m.time??'時間未提供',label:m.time?(m.sportscore?'開球（台灣）':m.kickoffChecked?'開球（台灣）':'開球（台灣推算）'):'開球時間待確認',kind:m.time?'break':'missing'};
}
