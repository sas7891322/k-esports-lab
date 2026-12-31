// Same-tab demo-only handoff. No approval or publication is performed here.
import {baseballRoute,baseballLeagues} from './baseball-core.mjs';
import {boardDate,boardFilters} from './nba-view-core.mjs';
import {taipeiDate} from './contract.mjs';
import {exportBaseballReview} from './baseball-import-core.mjs';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,parseBaseballHistory,serializeBaseballHistory,previewBaseballPending} from './baseball-history-core.mjs';
export const BASEBALL_HANDOFF_KEY='arena-pulse-baseball-demo-handoff-v1';
const kind='arena-pulse-baseball-demo-handoff',limit=4*1024*1024;
const fail=code=>{throw Error(code)};
export const readLocalBaseballHistory=storage=>{const s=storage.getItem(BASEBALL_HISTORY_KEY);return s===null?emptyBaseballHistory():parseBaseballHistory(s)};
export function verifyBaseballHandoffBaseline(history,base,candidate){
 const pending=exportBaseballReview(base,candidate,true);previewBaseballPending(history,pending);return serializeBaseballHistory(history);
}
export function stageBaseballHandoff(session,history,base,candidate,expectedHistory,confirmed){
 if(confirmed!==true)fail('REVIEW_REQUIRED');
 if(expectedHistory!==serializeBaseballHistory(history))fail('HANDOFF_STALE');
 const pending=exportBaseballReview(base,candidate,confirmed);
 previewBaseballPending(history,pending);
 const raw=JSON.stringify({kind,version:1,history:serializeBaseballHistory(history),pending});
 if(new TextEncoder().encode(raw).length>limit)fail('HANDOFF_SIZE');
 const prior=session.getItem(BASEBALL_HANDOFF_KEY);
 if(prior!==null&&prior!==raw)fail('HANDOFF_EXISTS');
 session.setItem(BASEBALL_HANDOFF_KEY,raw);
 if(session.getItem(BASEBALL_HANDOFF_KEY)!==raw)fail('HANDOFF_STORAGE');
 return raw;
}
export function inspectBaseballHandoff(session,history){
 const raw=session.getItem(BASEBALL_HANDOFF_KEY);
 if(raw===null)fail('HANDOFF_EMPTY');
 if(new TextEncoder().encode(raw).length>limit)fail('HANDOFF_SIZE');
 let item;try{item=JSON.parse(raw)}catch{fail('HANDOFF_INVALID')}
 if(!item||Object.keys(item).length!==4||item.kind!==kind||item.version!==1||typeof item.history!=='string'||typeof item.pending!=='string')fail('HANDOFF_INVALID');
 if(item.history!==serializeBaseballHistory(history))fail('HANDOFF_STALE');
 return {raw,pending:item.pending,preview:previewBaseballPending(history,item.pending)};
}
export function discardBaseballHandoff(session,expected){
 if(typeof expected!=='string'||session.getItem(BASEBALL_HANDOFF_KEY)!==expected)fail('HANDOFF_CHANGED');
 session.removeItem(BASEBALL_HANDOFF_KEY);
 if(session.getItem(BASEBALL_HANDOFF_KEY)!==null)fail('HANDOFF_STORAGE');
}
export function baseballAdminContext(search,defaultDate=taipeiDate()){
 const q=new URLSearchParams(search),status=q.get('status'),league=q.get('league'),tab=q.get('tab');
 return {date:boardDate(q.get('date'))??defaultDate,status:boardFilters.includes(status)?status:'all',league:baseballLeagues.includes(league)?league:'all',tab:['schedule','analysis','performance'].includes(tab)?tab:'schedule'};
}
export function baseballAdminHref(page,date,status,league,tab='schedule'){
 if(!['review','history'].includes(page))fail('INVALID_ADMIN_PAGE');
 baseballRoute(date,status,league,tab);
 return '/baseball-'+page+'.html?'+new URLSearchParams({date,status,league,tab});
}
export function baseballAdminReturn(search,defaultDate){
 const {date,status,league,tab}=baseballAdminContext(search,defaultDate);
 return '/'+baseballRoute(date,status,league,tab);
}
export function baseballAdminSibling(page,search,defaultDate){
 const {date,status,league,tab}=baseballAdminContext(search,defaultDate);
 return baseballAdminHref(page,date,status,league,tab);
}
