import {dedupeEvents,validateDate} from './contract.mjs';
export function validateSnapshot(value){
 if(value===null)return null;
 if(value?.schemaVersion!==1||value.source!=='bdl-nba'||!Array.isArray(value.events)||!Number.isFinite(Date.parse(value.syncedAt))||typeof value.syncedAt!=='string'||!value.syncedAt.endsWith('Z'))throw new Error('invalid snapshot');
 const date=validateDate(value.date),events=dedupeEvents(value.events);
 if(events.some(e=>e.demo||e.source!=='bdl-nba'||e.sport!=='basketball'||e.league!=='NBA'||e.date!==date||e.updatedAt>value.syncedAt))throw new Error('invalid event in snapshot');
 return Object.freeze({schemaVersion:1,source:'bdl-nba',date,syncedAt:value.syncedAt,events:Object.freeze(events)});
}
export function describeSnapshot(snapshot,date,now=Date.now()){
 if(!snapshot||snapshot.date!==date)return {kind:'unavailable',label:'NBA 真實資料尚未同步',syncedAt:null};
 const age=now-Date.parse(snapshot.syncedAt);
 const stale=age<0||age>=15*60*1000;
 return {kind:stale?'stale':'snapshot',label:snapshot.events.length===0?'NBA 已同步：當日 0 場（非即時）':snapshot.events.every(e=>e.status==='final')?'NBA 已完賽快照（非即時）':snapshot.events.every(e=>e.status==='scheduled')?(stale?'NBA 賽程快照（待更新，非即時）':'NBA 賽程快照（非即時）'):stale?'NBA 狀態快照（待更新，非即時）':'NBA 最近同步快照（非即時）',syncedAt:snapshot.syncedAt};
}
