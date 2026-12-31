// Offline in-memory reference cache. A production persistence adapter is not instantiated.
import {dedupeEvents,validateDate} from '../public/contract.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
export function createCache({clock=()=>Date.now(),ttlMs=120000,retryMs=60000,maxEntries=128}={}){
 if(!Number.isFinite(ttlMs)||ttlMs<=0||!Number.isFinite(retryMs)||retryMs<=0||!Number.isSafeInteger(maxEntries)||maxEntries<1)throw new TypeError('invalid cache config');
 const entries=new Map(),inflight=new Map();
 function keyFor(source,date,mode){assertSourceAllowed(source,mode);validateDate(date);return mode+'|'+source+'|'+date}
 function state(entry,now){if(!entry)return {state:'unavailable',events:[],lastSuccess:null,error:null};
  return {state:entry.lastSuccess===null?'unavailable':now-entry.lastSuccess>=ttlMs||entry.error?'stale':'fresh',events:entry.events.slice(),lastSuccess:entry.lastSuccess===null?null:new Date(entry.lastSuccess).toISOString(),error:entry.error};}
 function read({source,date,mode='demo'}){return state(entries.get(keyFor(source,date,mode)),clock())}
 function put(key,entry){entries.delete(key);entries.set(key,entry);while(entries.size>maxEntries)entries.delete(entries.keys().next().value)}
 async function refresh({source,date,mode='demo',load}){
  const key=keyFor(source,date,mode),now=clock(),old=entries.get(key);
  if(inflight.has(key))return inflight.get(key);
  if(old?.retryAfter>now||(!old?.error&&old?.lastSuccess!==null&&old?.lastSuccess!==undefined&&now-old.lastSuccess<ttlMs))return state(old,now);
  const task=Promise.resolve().then(async()=>{
   try{
    const raw=await load();
    if(!Array.isArray(raw))throw new TypeError('invalid batch');
    const events=dedupeEvents(raw);
    if(events.some(e=>e.source!==source||e.date!==date||!e.demo))throw new TypeError('batch outside scope or non-demo');
    // A successful batch is a complete snapshot of this source/date; reject older/conflicting revisions.
    const previous=new Map((old?.events??[]).map(e=>[e.id,e]));
    for(const e of events){const p=previous.get(e.id);if(p&&(e.updatedAt<p.updatedAt||(e.updatedAt===p.updatedAt&&JSON.stringify(e)!==JSON.stringify(p))))throw new Error('obsolete or conflicting revision');}
    const next={events,lastSuccess:clock(),retryAfter:0,error:null};put(key,next);return state(next,clock());
   }catch{
    // No raw provider errors (may contain credentials). Preserve prior snapshot; never fabricate new scores.
    const next={events:old?.events??[],lastSuccess:old?.lastSuccess??null,retryAfter:clock()+retryMs,error:'SYNC_FAILED'};put(key,next);return state(next,clock());
   }
  });
  inflight.set(key,task);try{return await task}finally{inflight.delete(key)}
 }
 return {read,refresh};
}
