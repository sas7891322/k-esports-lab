// Read-only aggregation of existing public monthly snapshots. No provider credentials,
// upstream requests, new polling jobs, or synthetic fixtures.
import {mlbFutureMonths,readMlbMonth,assertMlbMonthPacket,MLB_MONTH_REFRESH_MS} from './baseball-live-core.mjs';
export function mlbSeasonMonths(now=Date.now()){
 const year=Number(mlbFutureMonths(now)[0]?.slice(0,4));
 if(!Number.isInteger(year))return [];
 return Array.from({length:10},(_,i)=>year+'-'+String(i+2).padStart(2,'0'));
}
export async function readMlbSeason(months,{reader=readMlbMonth,onMonth=()=>{}}={}){
 if(!Array.isArray(months)||months.length>10||new Set(months).size!==months.length||months.some(m=>!/^20\d\d-(0[2-9]|1[01])$/.test(m))||new Set(months.map(m=>m.slice(0,4))).size>1)throw Error('Invalid season months');
 const all=new Map();let cursor=0;
 async function lane(){
  while(cursor<months.length){
   const month=months[cursor++];let result;
   try{const p=await reader(month);result=p?{state:'loaded',packet:assertMlbMonthPacket(p,month)}:{state:'missing',packet:null}}
   catch{result={state:'error',packet:null}}
   all.set(month,result);onMonth(month,result);
  }
 }
 await Promise.all(Array.from({length:Math.min(3,months.length)},lane));
 return all;
}
// Keep a last-known valid packet when an older/missing/failed response is encountered.
export function retainMlbSeasonMonth(previous,next){
 if(!previous?.packet)return next;
 if(!next.packet||Date.parse(next.packet.observedAt)<Date.parse(previous.packet.observedAt))return {state:next.packet?'older':next.state,packet:previous.packet};
 return next;
}
export function mlbSeasonCoverage(months,results,rows,pending=[],now=Date.now()){
 return months.map(month=>{
  const result=results.get(month),p=result?.packet;
  const games=rows.filter(g=>g.league==='MLB'&&g.date?.startsWith(month)&&g.season===Number(month.slice(0,4)));
  const confirmed=games.filter(g=>!g.announcementOnly).length,announced=games.length-confirmed;
  const unknown=pending.filter(g=>g.announcedDate?.startsWith(month)).length;
  const stale=p&&now-Date.parse(p.coverage?.observedAt??p.observedAt)>=2*MLB_MONTH_REFRESH_MS;
  const status=!result?'尚未讀取':result.state==='loading'?'讀取中':result.state==='error'?'讀取失敗，保留紀錄':result.state==='older'?'來源版本較舊，保留紀錄':result.state==='missing'?(p?'未取得新版，保留紀錄':'尚無月份封包'):p.scanning?'分批匯入中':!p.coverage?.complete?'部分資料待補查':stale?'來源資料待更新':!p.games.length?'來源未回傳逐場賽程':'來源日期查詢完成';
  return {month,confirmed,announced,unknown,status,checked:result?.state==='loaded'&&!!p.coverage?.complete&&!p.scanning&&!stale};
 });
}
