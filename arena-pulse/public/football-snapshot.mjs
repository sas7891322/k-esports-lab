// Beta 39: read-only display adapter for the pinned, manually reviewed OpenFootball revision.
// No provider authorization, write, live status inference, or settlement pathway.
import {reviewedPreviewEvents,previewMeta,officialReviewSummary} from './openfootball-preview-core.mjs';
import {taipeiDate} from './contract.mjs';
import {footballDisplayRevision} from './football-display-data.mjs';
import {checkFootballRevision} from './football-display-core.mjs';
import {footballDirectoryVisual} from './football-direct-logo-sources.mjs';
export {previewMeta as footballSnapshotMeta,officialReviewSummary as footballReviewSummary};
export const footballSnapshotGames=Object.freeze(reviewedPreviewEvents.map(r=>{
 const kickoffChecked=!!r.review?.kickoffChecked,scoreChecked=!!r.review?.scoreChecked;
 return Object.freeze({
 id:r.id,externalId:r.id,sport:'football',league:r.league,source:'openfootball',demo:false,provisional:true,settlementAllowed:false,
 date:r.displayDate,taipeiDate:r.date,time:r.time,startAt:r.date&&r.time?r.date+'T'+r.time+':00+08:00':null,
 sourceDate:r.sourceDate,sourceTime:r.sourceTime,observedDate:previewMeta.observedDate,season:previewMeta.season,
 home:r.home.zhTW,away:r.away.zhTW,homeId:r.home.teamId,awayId:r.away.teamId,
 homeScore:r.ft?.[0]??null,awayScore:r.ft?.[1]??null,
 halfTime:r.ht?Object.freeze({home:r.ht[0],away:r.ht[1]}):null,progress:null,stage:'第 '+r.round+' 輪',round:r.round,scoreUnit:'goals',
 status:scoreChecked?'final':kickoffChecked&&!r.ft?'scheduled':'unknown',
 sourceStatus:r.status,kickoffChecked,scoreChecked,review:r.review??null
 });
}));
const byId=new Map(footballSnapshotGames.map(m=>[m.id,m]));
export const footballSnapshotById=id=>byId.get(id);
let revision=null;try{revision=checkFootballRevision(footballDisplayRevision)}catch{/* Invalid generated update: keep the reviewed baseline. */}
const overrides=new Map((revision?.rows??[]).map(r=>[r[0],r]));
export const footballDisplayMeta=Object.freeze({observedDate:revision?taipeiDate(new Date(revision.observedAt)):previewMeta.observedDate,observedAt:revision?.observedAt??null,commit:revision?.commit??previewMeta.upstreamCommit,updatedRows:overrides.size,held:revision?.held.length??0});
export const footballDisplayGames=Object.freeze(footballSnapshotGames.map(m=>{
 return footballDisplayOverride(m,overrides.get(m.id));
}));
// An older generated display snapshot cannot replace an official result or alter its kickoff.
export function footballDisplayOverride(m,r){
 if(!r||m.scoreChecked)return m;
 if(m.kickoffChecked&&(r[5]!==m.date||r[6]!==m.time))return m;
 const date=m.review?m.date:r[5]??r[3],time=m.review?m.time:r[6],ft=r[9],ht=r[10];
 return Object.freeze({...m,date,taipeiDate:time?date:null,time,startAt:time?date+'T'+time+':00+08:00':null,sourceDate:r[3],sourceTime:r[4],observedDate:footballDisplayMeta.observedDate,sourceStatus:r[11],round:r[2],stage:'第 '+r[2]+' 輪',status:ft?'final':m.kickoffChecked?'scheduled':'unknown',homeScore:ft?.[0]??null,awayScore:ft?.[1]??null,halfTime:ht?Object.freeze({home:ht[0],away:ht[1]}):null,displayRevision:true,scoreChecked:false,settlementAllowed:false});
}
const displayById=new Map(footballDisplayGames.map(m=>[m.id,m]));
export const footballDisplayById=id=>displayById.get(id);
export const footballGamesForDate=date=>footballDisplayGames.filter(m=>m.date===date);
export function footballSnapshotState(m,now=Date.now()){
 const integrity=m.footballIntegrity;if(integrity?.scoreState==='conflict'&&m.homeScore!==null)return {kind:'final',label:'已完賽 · 比分來源不一致'};
 if(m.scoreChecked)return {kind:'final',label:'已完賽 · 官方比分已核對'};
 if(integrity?.scoreState==='agreed'&&m.homeScore!==null)return {kind:'final',label:'已完賽 · 雙來源一致'};
 if(integrity?.scheduleState==='pending'&&m.status!=='final'&&m.status!=='live'&&m.homeScore===null)return {kind:'pending',label:'賽程異動待核對'};
 if(m.openliga?.status==='final')return {kind:'final',label:'OpenLigaDB 完賽 · 待核對'};
 if(m.sportscore){
  const o=m.sportscore;
  if(o.status==='final')return {kind:'final',label:'SportScore 完賽 · 待核對'};
  if(o.status==='live')return now-Date.parse(o.observedAt)>150000?{kind:'pending',label:'比分待更新（上次賽中）'}:{kind:'live',label:'賽中 · 來源取樣'};
  if(o.status==='scheduled')return now<Date.parse(o.startAt)?{kind:'scheduled',label:'SportScore 未開賽'}:{kind:'pending',label:'賽果待更新'};
  return {kind:'pending',label:({postponed:'延期',cancelled:'取消',suspended:'暫停',abandoned:'中止'})[o.status]??'來源狀態待核對'};
 }
 if(m.displayRevision&&m.homeScore!==null)return {kind:'final',label:'來源完賽 · 待核對'};
 if(m.homeScore!==null)return {kind:'pending',label:'來源比分待核對'};
 if(m.kickoffChecked&&m.startAt&&now<Date.parse(m.startAt))return {kind:'scheduled',label:'未開賽 · 官方時間抽查'};
 if(m.sourceStatus==='result-missing'||m.startAt&&now>=Date.parse(m.startAt))return {kind:'pending',label:'賽果待更新'};
 if(!m.time)return {kind:'pending',label:'開球時間未定'};
 return {kind:'pending',label:'來源排程待核對'};
}
export function footballTimeLabel(m){
 return m.time?m.time+(m.kickoffChecked||m.sportscore||m.openliga?'（台灣）':'（台灣推算）'):'時間未提供（當地日期）';
}
// Only immutable rows from the vetted adapter may use its exact directory mapping.
export function footballSnapshotVisual(m,side){
 if((byId.get(m?.id)!==m&&displayById.get(m?.id)!==m)||!['home','away'].includes(side))return null;
 return footballDirectoryVisual(m[side+'Id']);
}
