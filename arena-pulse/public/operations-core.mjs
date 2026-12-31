// Beta 30 — read-only, allowlisted fictional audit and backup dry run.
import {HISTORY_KEY,emptyHistory,parseHistory,replayHistory} from './lol-history-core.mjs';
import {BASEBALL_HISTORY_KEY,emptyBaseballHistory,parseBaseballHistory,replayBaseballHistory} from './baseball-history-core.mjs';
import {FOOTBALL_HISTORY_KEY,emptyFootballHistory,parseFootballHistory,replayFootballHistory} from './football-history-core.mjs';
import {MEMBER_REVIEW_KEY,emptyMemberLedger,parseMemberLedger,replayMemberState} from './member-management-core.mjs';
import {readDemoScenario,demoCan} from './member-core.mjs';
const freeze=Object.freeze, fail=code=>{throw Error(code)}, exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
export const BACKUP_LIMIT=8*1024*1024;
export const backupScopes=freeze(['lol','baseball','football','members']);
const specs=freeze({
 lol:freeze({key:HISTORY_KEY,store:'local',empty:emptyHistory,parse:parseHistory,replay:replayHistory,chain:'revisions'}),
 baseball:freeze({key:BASEBALL_HISTORY_KEY,store:'local',empty:emptyBaseballHistory,parse:parseBaseballHistory,replay:replayBaseballHistory,chain:'revisions'}),
 football:freeze({key:FOOTBALL_HISTORY_KEY,store:'local',empty:emptyFootballHistory,parse:parseFootballHistory,replay:replayFootballHistory,chain:'revisions'}),
 members:freeze({key:MEMBER_REVIEW_KEY,store:'session',empty:emptyMemberLedger,parse:parseMemberLedger,replay:replayMemberState,chain:'events'})
});
const size=s=>new TextEncoder().encode(s).length;
const iso=x=>typeof x==='string'&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString()===x;
const assertRole=session=>{const p=readDemoScenario(session);if(!p.ok||!demoCan(p.id,'system.inspect'))fail('DENIED')};
// Match the existing sport restore routines' exact serialized prefix guard.
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const summary=(id,data)=>{
 const spec=specs[id],x=data??spec.empty(),r=spec.replay(x),chain=x[spec.chain];
 if(id==='members')return {count:r.rows.length,revisions:chain.length,events:chain.map(e=>({sequence:e.sequence,type:e.type,at:null})),pending:r.records.filter(x=>x.status==='pending').length,approved:r.records.filter(x=>x.status==='approved').length};
 return {count:r.current.length,revisions:chain.length,events:chain.map(e=>({sequence:e.version,type:e.type,at:e.at})),pending:null,approved:null};
};
export function inspectOperations(local,session){
 assertRole(session);
 return backupScopes.map(id=>{const spec=specs[id];try{
  const raw=(spec.store==='local'?local:session).getItem(spec.key),data=raw===null?null:spec.parse(raw);
  return {id,status:raw===null?'missing':'valid',raw,data,...summary(id,data)};
 }catch{return {id,status:'invalid',raw:null,data:null,count:null,revisions:null,events:[],pending:null,approved:null}}});
}
export function makeBackup(local,session,confirmed,at=new Date().toISOString()){
 if(confirmed!==true)fail('CONFIRM_REQUIRED');if(!iso(at))fail('INVALID_TIME');
 const rows=inspectOperations(local,session);if(rows.some(x=>x.status==='invalid'))fail('INVALID_LOCAL');
 const verify=inspectOperations(local,session);if(rows.some((x,i)=>verify[i].status!==x.status||verify[i].raw!==x.raw))fail('STALE_LOCAL');
 const envelope={kind:'arena-pulse-demo-backup',version:1,createdAt:at,components:Object.fromEntries(rows.map(x=>[x.id,x.data]))};
 const raw=JSON.stringify(envelope);if(size(raw)>BACKUP_LIMIT)fail('BACKUP_SIZE');return raw;
}
export function parseOperationsBackup(raw){
 if(typeof raw!=='string'||size(raw)>BACKUP_LIMIT)fail('BACKUP_SIZE');
 let x;try{x=JSON.parse(raw)}catch{fail('INVALID_BACKUP')}
 if(!exact(x,['kind','version','createdAt','components'])||x.kind!=='arena-pulse-demo-backup'||x.version!==1||!iso(x.createdAt)||!exact(x.components,backupScopes))fail('INVALID_BACKUP');
 for(const id of backupScopes){const data=x.components[id];if(data!==null)specs[id].parse(JSON.stringify(data))}
 return x;
}
function compare(id,current,backup){
 if(current.status==='invalid')return 'blocked';
 if(backup===null)return current.status==='missing'?'same':'missingBackup';
 const spec=specs[id],a=current.data??spec.empty(),b=backup;
 if(current.status==='missing')return 'extend';
 if(eq(a,b))return 'same';
 const ac=a[spec.chain],bc=b[spec.chain];
 const baseA={...a,[spec.chain]:[]},baseB={...b,[spec.chain]:[]};
 // LoL V0 may be empty and receive an explicitly reviewed initial baseline.
 if(!eq(baseA,baseB)&&!(id==='lol'&&!ac.length&&!a.initial.length))return 'divergent';
 if(ac.length>bc.length)return eq(ac.slice(0,bc.length),bc)?'older':'divergent';
 return eq(ac,bc.slice(0,ac.length))?'extend':'divergent';
}
export function previewOperationsRestore(local,session,raw){
 assertRole(session);
 const b=parseOperationsBackup(raw),rows=inspectOperations(local,session);
 return {createdAt:b.createdAt,components:rows.map(r=>{
  const x=b.components[r.id],s=summary(r.id,x);
  return {id:r.id,currentStatus:r.status,currentRevisions:r.revisions,backupPresent:x!==null,backupRevisions:s.revisions,backupCount:s.count,result:compare(r.id,r,x)};
 })};
}
// This returns a validated raw sport backup for the existing separate workspace only.
// Member ledger restore has no executable workflow in Beta 30.
export function extractSportBackup(local,session,raw,id,confirmed){
 if(confirmed!==true)fail('CONFIRM_REQUIRED');
 if(!['lol','baseball','football'].includes(id))fail('INVALID_SCOPE');
 const b=parseOperationsBackup(raw),plan=previewOperationsRestore(local,session,raw),r=plan.components.find(x=>x.id===id);
 if(!r.backupPresent||!['extend','same'].includes(r.result))fail('RESTORE_BLOCKED');
 return JSON.stringify(b.components[id]);
}
