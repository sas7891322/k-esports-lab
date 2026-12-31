// Beta 18: route and local-only handoff helpers. No source approvals or public writes.
import {lolRegions} from './lol-core.mjs';
import {boardRoute,routeState} from './nba-view-core.mjs';
import {HISTORY_KEY,emptyHistory,parseHistory,replayHistory,serializeHistory,previewPending} from './lol-history-core.mjs';
import {candidateJSON,exportLolReview} from './lol-import-core.mjs';
export const LOL_HANDOFF_KEY='arena-pulse-lol-demo-handoff-v1';
export function lolRoute(date,status='all',region='all'){
 if(region!=='all'&&!lolRegions.includes(region))throw Error('INVALID_LOL_REGION');
 return boardRoute('lol',date,status)+(region==='all'?'':'&region='+encodeURIComponent(region));
}
export function lolRouteRegion(hash){
 const [route,query='']=String(hash).replace(/^#/,'').split('?',2);
 if(route!=='lol'&&!route.startsWith('match/')&&!['lol-analysis','lol-performance'].includes(route))return 'all';
 const v=new URLSearchParams(query).get('region');return lolRegions.includes(v)?v:'all';
}
export function lolReturnRoute(hash,date,defaultRegion='all'){
 const state=routeState(hash,date),r=lolRouteRegion(hash);
 return lolRoute(date,state.status,r==='all'?defaultRegion:r);
}
export function localHistory(storage){
 const raw=storage.getItem(HISTORY_KEY);
 return raw===null?emptyHistory():parseHistory(raw);
}
export function localBaseline(storage){return candidateJSON(replayHistory(localHistory(storage)).current)}
// Same-tab handoff binds the exact full ledger, not merely the latest snapshot.
const kind='arena-pulse-lol-demo-handoff',limit=4*1024*1024;
const size=s=>new TextEncoder().encode(s).length;
const fail=code=>{throw Error(code)};
export function verifyLolHandoffBaseline(history,baseline,candidate){
 const pending=exportLolReview(baseline,candidate,true);
 previewPending(history,pending);
 return serializeHistory(history);
}
export function stageLocalHandoff(storage,history,baseline,candidate,expectedHistory,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 const serialized=serializeHistory(history);
 if(expectedHistory!==serialized)fail('HANDOFF_STALE');
 const pending=exportLolReview(baseline,candidate,true);
 previewPending(history,pending);
 const raw=JSON.stringify({kind,version:1,history:serialized,pending});
 if(size(raw)>limit)fail('HANDOFF_SIZE');
 const prior=storage.getItem(LOL_HANDOFF_KEY);
 if(prior!==null&&prior!==raw)fail('HANDOFF_EXISTS');
 storage.setItem(LOL_HANDOFF_KEY,raw);
 if(storage.getItem(LOL_HANDOFF_KEY)!==raw)fail('HANDOFF_STORAGE');
 return raw;
}
export function inspectLocalHandoff(storage,history){
 const raw=storage.getItem(LOL_HANDOFF_KEY);if(raw===null)fail('NO_HANDOFF');
 if(size(raw)>limit)fail('HANDOFF_SIZE');
 let item;try{item=JSON.parse(raw)}catch{fail('HANDOFF_INVALID')}
 if(item?.kind==='arena-pulse-lol-pending-review')fail('HANDOFF_LEGACY');
 if(!item||typeof item!=='object'||Array.isArray(item)||Object.keys(item).length!==4||item.kind!==kind||item.version!==1||typeof item.history!=='string'||typeof item.pending!=='string')fail('HANDOFF_INVALID');
 if(item.history!==serializeHistory(history))fail('HANDOFF_STALE');
 return {raw,pending:item.pending,preview:previewPending(history,item.pending)};
}
export function discardLocalHandoff(storage,expected){
 if(typeof expected!=='string'||storage.getItem(LOL_HANDOFF_KEY)!==expected)fail('HANDOFF_CHANGED');
 storage.removeItem(LOL_HANDOFF_KEY);
 if(storage.getItem(LOL_HANDOFF_KEY)!==null)fail('HANDOFF_STORAGE');
}
