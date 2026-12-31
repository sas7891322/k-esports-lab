// Beta 33: cooperative per-sport browser write guard. Not a server transaction.
export function assertHistoryUnchanged(storage,key,expected){
 let actual;try{actual=storage.getItem(key)}catch{throw Error('STORAGE_ERROR')}
 if(actual!==expected)throw Error('STORAGE_CHANGED');
}
export function withHistoryWriteLock(key,action,onError,locks=globalThis.isSecureContext===true?globalThis.navigator?.locks:undefined){
 // Older browsers retain the optimistic exact-string check; no cross-tab atomicity claim.
 if(!locks||typeof locks.request!=='function')return action();
 try{return Promise.resolve(locks.request('arena-pulse-write:'+key,{mode:'exclusive',ifAvailable:true},lock=>{
  if(!lock)throw Error('STORAGE_BUSY');return action();
 })).catch(onError)}catch(e){onError(e)}
}
export function pendingHandoffStatus(storage,key,history,inspect){
 try{
  if(storage.getItem(key)===null)return {state:'empty',text:'此分頁沒有待審核交接。'};
  inspect(storage,history);
  return {state:'ready',text:'此分頁有待審核交接，尚未核准。'};
 }catch(e){
  if(e.message==='HANDOFF_STALE')return {state:'stale',text:'待審核交接已過期；請清除後重新製作。'};
  if(e.message==='HANDOFF_LEGACY')return {state:'stale',text:'舊版待審核交接須清除後重新製作。'};
  return {state:'invalid',text:'交接暫存無法核對；請勿保存，先檢查或清除。'};
 }
}
