// UI-only presentation states; no network, writes or invented game results.
import {RAPID_ENABLED,RAPID_STALE_MS} from './nba-rapid-feed.mjs';
import {validateDate} from './contract.mjs';
import {footballSnapshotState} from './football-snapshot.mjs';
import {resultFacts} from './nba-settlement.mjs';
export const boardFilters=Object.freeze(['all','scheduled','live','final','pending']);
export const MIN_NBA_BOARD_DATE='1946-09-01';
const nbaRoute=r=>r==='home'||r==='basketball'||r.startsWith('match/bdl-nba:');
export function boardDate(value,nba=false){
 try{const d=validateDate(value);return d>=(nba?MIN_NBA_BOARD_DATE:'2000-01-01')&&d<='2099-12-31'?d:null}catch{return null}
}
export function boardRoute(sport,date,status='all'){
 if(!['home','basketball','baseball','football','lol'].includes(sport)||!boardDate(date,nbaRoute(sport))||!boardFilters.includes(status))throw Error('INVALID_BOARD_ROUTE');
 return '#'+sport+'?date='+date+'&status='+status;
}
export function routeState(hash,defaultDate){
 const [route,query='']=String(hash||'#home').replace(/^#/,'').split('?',2),p=new URLSearchParams(query);
 return {route:route||'home',date:boardDate(p.get('date'),nbaRoute(route))??defaultDate,status:boardFilters.includes(p.get('status'))?p.get('status'):'all',explicit:p.has('date')||p.has('status')};
}
export function presentationState(m,now=Date.now()){
 if(m.source==='openfootball')return footballSnapshotState(m,now);
 if(m.autoDisplay&&m.status==='final')return {kind:'final',label:'來源完賽 · 待核對'};
 if(m.demo)return {kind:['scheduled','live','final'].includes(m.status)?m.status:'pending',label:null};
 if(m.status==='scheduled')return now>=Date.parse(m.startAt)?{kind:'pending',label:'待更新（同步時未開賽）'}:{kind:'scheduled',label:'未開賽'};
 if(m.status==='live'){
  const age=now-Date.parse(m.updatedAt);
  return age<0||age>=(RAPID_ENABLED?RAPID_STALE_MS:15*60*1000)?{kind:'pending',label:'待更新（同步時進行中）'}:{kind:'live',label:'同步時進行中'};
 }
 if(m.status==='final'){
  try{if(resultFacts(m))return {kind:'final',label:'已完賽'}}catch{}
  return {kind:'pending',label:'完賽比分待核對'};
 }
 return {kind:'pending',label:({postponed:'延期',cancelled:'取消',delayed:'延遲',suspended:'暫停',abandoned:'中止',unknown:'狀態未確認'})[m.status]??'狀態未確認'};
}
// A display-only clock for real NBA live snapshots. Never estimate remaining time.
export function nbaClockPresentation(m,now=Date.now()){
 if(m.sport!=='basketball'||m.league!=='NBA'||m.demo!==false||m.status!=='live')return null;
 const stale=presentationState(m,now).kind!=='live',stage=String(m.stage??'');
 if(stage==='中場休息')return {period:'中場休息',clock:null,kind:stale?'stale':'break',halftime:true};
 const match=/^(第 [1-4] 節|延長賽 [1-9][0-9]?)(?: · ([0-9]{1,2}:[0-5][0-9](?:\.[0-9]{1,2})?|時間未提供))?$/.exec(stage);
 const period=match?.[1]??'節次待確認',raw=match?.[2],valid=raw&&raw!=='時間未提供';
 const parts=valid?raw.split(':').map(Number):[];
 const clock=valid&&parts[0]*60+parts[1]<=(period.startsWith('延長賽')?300:720)?raw:null;
 return {period,clock,kind:stale?'stale':clock!==null?'live':'missing',halftime:false};
}
export function boardSummary(matches,now=Date.now()){
 const counts={all:matches.length,scheduled:0,live:0,final:0,pending:0};
 for(const m of matches)counts[presentationState(m,now).kind]++;
 return counts;
}
export function filterBoard(matches,status,now=Date.now()){
 if(!boardFilters.includes(status))throw Error('INVALID_BOARD_FILTER');
 return status==='all'?matches:matches.filter(m=>presentationState(m,now).kind===status);
}
export function emptyBoardMessage(dataState,total,filter){
 if(dataState.kind==='invalid')return {title:'NBA 資料待核對',description:'快照驗證未通過，暫停顯示；保留其他專區。'};
 if(dataState.kind==='unavailable')return {title:'此日期尚無 NBA 同步資料',description:'尚未同步不代表沒有比賽，請查看其他已同步日期。'};
 if(total===0)return {title:'已同步：當日 0 場',description:'依目前來源快照，當日無賽事；後續仍可能變更。'};
 if(filter!=='all')return {title:'目前沒有符合條件的賽事',description:'請切換狀態或查看全部。'};
 return {title:'目前沒有可顯示賽事',description:'請切換日期或查看來源狀態。'};
}
