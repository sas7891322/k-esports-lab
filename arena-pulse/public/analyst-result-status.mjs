// Display-only source observations. Never change a publication, the ledger,
// a direction outcome or the performance denominator.
const isoMs=value=>typeof value==='string'&&Number.isFinite(Date.parse(value))?Date.parse(value):NaN;
const checkedScore=n=>Number.isSafeInteger(n)&&n>=0&&n<=500;
export function resultStatus(row,direction,observation,now=Date.now()){
 const state=direction?.state,reason=row?.settlement?.reason;
 if(['hit','miss','push'].includes(state))return {label:{hit:'命中',miss:'未中',push:'走盤'}[state],className:state};
 if(state==='unverified')return {label:'待發布證明',className:'review'};
 if(reason==='AWAITING_LEDGER'||reason==='CORRECTION_AWAITING_LEDGER')return {label:'待保存結算',className:'review'};
 const m=row?.match,o=observation,start=isoMs(m?.startAt),at=isoMs(o?.sportscore?.observedAt??o?.openliga?.observedAt??o?.updatedAt??o?.observedAt);
 const same=o&&o.demo===false&&m&&o.id===m.id&&o.league===m.league&&o.home===m.home&&o.away===m.away&&o.date===m.date&&isoMs(o.startAt)===start;
 if(same&&o.status==='final'&&start<now&&at>=start&&at<=now&&checkedScore(o.homeScore)&&checkedScore(o.awayScore)&&!(row.sport==='NBA'&&o.homeScore===o.awayScore))return {label:'完賽・待核對',className:'review'};
 if(state==='review')return {label:'待覆核',className:'review'};
 if(same&&o.status==='live'&&at>=start&&at<=now&&now-at<=120000)return {label:'進行中',className:'pending'};
 if(Number.isFinite(start)&&start>now)return {label:'未開賽',className:'pending'};
 return {label:'待確認賽果',className:'pending'};
}
// Existing public snapshots only. Do not call any upstream provider/API key,
// or the settlement write endpoint. At most one NBA and two football cached reads.
export async function readResultObservations(rows,{now=Date.now(),nbaRead,footballRead}={}){
 const pending=rows.filter(r=>!r.performanceExcluded&&r.directions.some(d=>['pending','review'].includes(d.state))&&isoMs(r.match?.startAt)<=now);
 const out=new Map();
 if(!pending.length)return out;
 const sports=new Set(pending.map(r=>r.sport));
 const tasks=[];
 if(sports.has('NBA'))tasks.push((async()=>{
  try{
   const read=nbaRead??(await import('./nba-rapid-feed.mjs')).readBoardFeed;
   const r=await read({now});
   const events=[...(r.packet?.snapshots??[]),...(r.fallbackPacket?.snapshots??[])].flatMap(s=>s.events);
   // An explicitly conflicting observation is not eligible for a final hint.
   for(const {match} of pending.filter(r=>r.sport==='NBA')){
    const a=events.filter(e=>e.id===match.id).sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
    if(!a.length||a.some(e=>e.home!==match.home||e.away!==match.away||e.startAt!==match.startAt)||a.some(e=>e.status==='final'&&a[0].status==='final'&&(e.homeScore!==a[0].homeScore||e.awayScore!==a[0].awayScore)))continue;
    out.set(match.id,a[0]);
   }
  }catch{}
 })());
 if(sports.has('football'))tasks.push((async()=>{
  try{
   const mod=await import('./football-worker-feed.mjs'),read=footballRead??mod.readFootballBoard;
   const today=new Date(now+8*3600000).toISOString().slice(0,10);
   const dates=new Set(pending.filter(r=>r.sport==='football').map(r=>r.match.date));
   const scopes=[...(dates.has(today)?[today]:[]),...([...dates].some(d=>d<today)?['recent']:[])];
   const packets=await Promise.allSettled(scopes.map(scope=>read(scope,fetch,now)));
   const rec=new Map(),second=new Map(),holds=new Map(),liga=new Map();
   for(const x of packets)if(x.status==='fulfilled'){
    const p=x.value;for(const v of p.records)rec.set(v.id,v);for(const v of p.secondary??[])second.set(v.id,v);for(const v of p.holds??[])holds.set(v.id,v);for(const v of p.openliga??[])liga.set(v.id,v);
   }
   for(const e of mod.footballBoardGames(rec,{from:'2026-08-01',to:'2027-07-01'},second,holds,liga))if(!holds.has(e.id)&&dates.has(e.date))out.set(e.id,e);
  }catch{}
 })());
 await Promise.allSettled(tasks);
 return out;
}
