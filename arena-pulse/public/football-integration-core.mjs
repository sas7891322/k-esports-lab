// Beta 26: same-tab demo handoff; full revision chain pinned before first confirmation.
import {exportFootballReview} from './football-import-core.mjs';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,parseFootballHistory,serializeFootballHistory,previewFootballPending} from './football-history-core.mjs';
export const FOOTBALL_HANDOFF_KEY='arena-pulse-football-demo-handoff-v1';
const kind='arena-pulse-football-demo-handoff',limit=4*1024*1024;
const fail=code=>{throw Error(code)};
const size=s=>new TextEncoder().encode(s).length;
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export const readLocalFootballHistory=storage=>{const s=storage.getItem(FOOTBALL_HISTORY_KEY);return s===null?emptyFootballHistory():parseFootballHistory(s)};
export function verifyFootballHandoffBaseline(history,base,candidate){
 const pending=exportFootballReview(base,candidate,true);
 previewFootballPending(history,pending);
 return serializeFootballHistory(history);
}
export function stageFootballHandoff(session,history,base,candidate,expectedHistory,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 const serialized=serializeFootballHistory(history);
 if(typeof expectedHistory!=='string'||expectedHistory!==serialized)fail('HANDOFF_STALE');
 const pending=exportFootballReview(base,candidate,true);
 previewFootballPending(history,pending);
 const raw=JSON.stringify({kind,version:1,history:serialized,pending});
 if(size(raw)>limit)fail('HANDOFF_SIZE');
 const previous=session.getItem(FOOTBALL_HANDOFF_KEY);
 if(previous!==null&&previous!==raw)fail('HANDOFF_EXISTS');
 session.setItem(FOOTBALL_HANDOFF_KEY,raw);
 if(session.getItem(FOOTBALL_HANDOFF_KEY)!==raw)fail('HANDOFF_STORAGE');
 return raw;
}
export function inspectFootballHandoff(session,history){
 const raw=session.getItem(FOOTBALL_HANDOFF_KEY);
 if(raw===null)fail('HANDOFF_EMPTY');
 if(size(raw)>limit)fail('HANDOFF_SIZE');
 let item;try{item=JSON.parse(raw)}catch{fail('HANDOFF_INVALID')}
 if(!exact(item,['kind','version','history','pending'])||item.kind!==kind||item.version!==1||typeof item.history!=='string'||typeof item.pending!=='string')fail('HANDOFF_INVALID');
 if(item.history!==serializeFootballHistory(history))fail('HANDOFF_STALE');
 return {raw,pending:item.pending,preview:previewFootballPending(history,item.pending)};
}
export function discardFootballHandoff(session,expected){
 if(typeof expected!=='string'||session.getItem(FOOTBALL_HANDOFF_KEY)!==expected)fail('HANDOFF_CHANGED');
 session.removeItem(FOOTBALL_HANDOFF_KEY);
 if(session.getItem(FOOTBALL_HANDOFF_KEY)!==null)fail('HANDOFF_STORAGE');
}
