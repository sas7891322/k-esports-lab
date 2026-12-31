// Beta 47 preview contract: never used by the published score archive or settlement.
import {taipeiDate,validateDate,eventStatuses} from './contract.mjs';
export const STALE_AFTER_MS=90000;
const reject=()=>{throw new Error('INVALID_PREVIEW_PACKET')};
const time=v=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(v)||!Number.isFinite(Date.parse(v))||new Date(v).toISOString()!==v)reject();return Date.parse(v)};
const number=(v,max)=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=max;
const team=v=>typeof v==='string'&&v.length>0&&v.length<=100&&v.trim()===v;
export function validatePreview(packet,{now=Date.now()}={}){
 if(!packet||packet.schema!=='nba-live-preview-v1'||!['fixture','provider-candidate'].includes(packet.kind)||!Array.isArray(packet.frames)||packet.frames.length<1||packet.frames.length>8)reject();
 const date=validateDate(packet.date);let previous=null;
 const frames=packet.frames.map(f=>{
  const stamp=time(f.observedAt),requestStamp=time(f.requestedAt);if(stamp<requestStamp||stamp-requestStamp>12000)reject();if(packet.kind==='provider-candidate'&&(stamp>now+5000||taipeiDate(new Date(stamp))!==date))reject();
  if(previous&&(requestStamp-previous.requestStamp<30000||stamp<=previous.stamp))reject();
  if(!Array.isArray(f.rows)||f.rows.length>100)reject();
  const ids=new Set(), rows=f.rows.map(r=>{
   if(!r||typeof r.id!=='string'||!/^bdl-nba:[1-9]\d{0,14}$/.test(r.id)||ids.has(r.id)||!team(r.home)||!team(r.away)||r.home===r.away||typeof r.homeId!=='string'||typeof r.awayId!=='string'||!/^\d{1,15}$/.test(r.homeId)||!/^\d{1,15}$/.test(r.awayId)||r.homeId===r.awayId||taipeiDate(new Date(time(r.startAt)))!==date||!eventStatuses.includes(r.status)||!number(r.homeScore,500)||!number(r.awayScore,500)||!number(r.period,20)||typeof r.halftime!=='boolean')reject();
   if(r.status==='scheduled'&&(r.homeScore!==null||r.awayScore!==null)||r.status==='final'&&(r.homeScore===null||r.awayScore===null)||r.halftime&&(r.status!=='live'||r.period!==2&&r.period!==null))reject();
   if(r.remaining!==null){if(r.status!=='live'||r.halftime||!r.period||typeof r.remaining!=='string'||!/^\d{1,2}:[0-5]\d(?:\.\d{1,2})?$/.test(r.remaining))reject();const [m,s]=r.remaining.split(':').map(Number);if(m*60+s>(r.period>4?300:720))reject()}
   ids.add(r.id);return {id:r.id,home:r.home,away:r.away,homeId:r.homeId,awayId:r.awayId,startAt:r.startAt,status:r.status,homeScore:r.homeScore,awayScore:r.awayScore,period:r.period,remaining:r.remaining,halftime:r.halftime};
  });
  if(previous){const old=new Map(previous.rows.map(r=>[r.id,r]));if(old.size!==rows.length)reject();for(const r of rows){const p=old.get(r.id);if(!p||p.homeId!==r.homeId||p.awayId!==r.awayId||p.startAt!==r.startAt||p.home!==r.home||p.away!==r.away)reject();if(p.status==='final'&&(r.status!=='final'||p.homeScore!==r.homeScore||p.awayScore!==r.awayScore)||p.status==='live'&&r.status==='scheduled')reject();if(p.status==='live'&&['live','final'].includes(r.status)){if([p.homeScore,p.awayScore,r.homeScore,r.awayScore].every(v=>v!==null)&&(r.homeScore<p.homeScore||r.awayScore<p.awayScore))reject();if(p.period!==null&&r.period!==null&&r.period<p.period)reject()}}}
  previous={stamp,requestStamp,rows};return {requestedAt:f.requestedAt,observedAt:f.observedAt,rows};
 });
 return {schema:packet.schema,kind:packet.kind,date,frames};
}
export function freshness(frame,now=Date.now()){
 const age=Math.max(0,now-Date.parse(frame.observedAt));return {age,stale:age>STALE_AFTER_MS};
}
export function describeLiveRow(r){
 const statuses={scheduled:'未開賽',final:'已完賽',postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'待確認'};
 if(r.status!=='live')return {label:statuses[r.status],clock:'—'};
 if(r.halftime)return {label:'中場休息',clock:'—'};
 const label=r.period>4?'延長賽 '+(r.period-4):r.period>0?'第 '+r.period+' 節':'進行中 · 節次待確認';
 return {label,clock:r.remaining??'時間未提供'};
}
export function demoPacket(now=Date.now()){
 // Synthetic names, score and timeline, never real NBA data.
 const startAt=new Date('2026-01-01T01:00:00Z').toISOString(),date='2026-01-01',base={id:'bdl-nba:999999',homeId:'991',awayId:'992',home:'示範主隊',away:'示範客隊',startAt,status:'live',homeScore:48,awayScore:47,period:2,remaining:'00:30',halftime:false};
 const changes=[{}, {homeScore:50,remaining:'00:02'}, {homeScore:50,remaining:null,halftime:true}, {homeScore:50,awayScore:47,period:3,remaining:'12:00'}, {homeScore:101,awayScore:101,period:5,remaining:'05:00'}, {homeScore:108,awayScore:104,period:5,status:'final',remaining:null}];
 return validatePreview({schema:'nba-live-preview-v1',kind:'fixture',date,frames:changes.map((c,i)=>({requestedAt:new Date(now-150000+i*30000).toISOString(),observedAt:new Date(now-150000+i*30000).toISOString(),rows:[{...base,...c}]}))},{now});
}
