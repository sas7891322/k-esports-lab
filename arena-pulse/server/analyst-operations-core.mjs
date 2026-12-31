// Read-only operational summary. Never initiate settlement, source refresh or payment.
import {assertMember,reject} from './analyst-member-core.mjs';
import {directHistoryPage} from './analyst-direct-history.mjs';
const empty=()=>({total:0,hidden:0,settled:0,awaitingLedger:0,review:0,startedPending:0,upcoming:0,excluded:0,lastRecordedAt:null});
export async function operationsReadiness({member,store,openGateway,now,data,registry,readHistory=directHistoryPage}){
 assertMember(member);
 if(member.role!=='admin'||await store.accountCapability()!==true)reject('ACCOUNT_MANAGER_REQUIRED',403);
 const base={scope:'NBA_FOOTBALL_FREE_PREVIEW',productionApproved:false,paymentEnabled:false,readerAccountsEnabled:false,workerHeartbeatVerified:false};
 try{
  const history=await readHistory({gateway:await openGateway(),now,data,registry});
  if(!history.available||!Array.isArray(history.performanceRows))return {...base,state:'unavailable',sports:null,asOf:now};
  if(history.next)return {...base,state:'partial',sports:null,asOf:history.asOf};
  const sports={NBA:empty(),football:empty()};
  for(const row of history.performanceRows){
   if(!Object.hasOwn(sports,row.sport))continue;
   const s=sports[row.sport];if(row.performanceExcluded){s.excluded++;continue;}
   s.total++;if(row.hidden)s.hidden++;
   if(row.recordedAt&&(!s.lastRecordedAt||row.recordedAt>s.lastRecordedAt))s.lastRecordedAt=row.recordedAt;
   const {state,reason}=row.settlement;
   if(state==='settled'&&row.ledgerSequence>0&&row.recordedAt)s.settled++;
   else if(['AWAITING_LEDGER','CORRECTION_AWAITING_LEDGER'].includes(reason))s.awaitingLedger++;
   else if(state==='review'||state==='settled')s.review++;
   else if(row.match.startAt>now)s.upcoming++;
   else s.startedPending++;
  }
  return {...base,state:'complete',sports,asOf:history.asOf};
 }catch{return {...base,state:'unavailable',sports:null,asOf:now};}
}
