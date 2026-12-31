const DAY=/^\d{4}-\d{2}-\d{2}$/;
const utcDayOffset=(day,n)=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)};
export function seriesDisplayState(g,now=Date.now()){
 if(g.status==='scheduled'&&g.startUtc&&Date.parse(g.startUtc)<=now)return 'unknown';
 return g.status;
}
export function savedSeries(packet){
 const out=new Map();
 for(const g of [...(packet?.archivedFinals||[]),...(packet?.matches||[])])if(g.status==='final')out.set(g.id,g);
 return [...out.values()];
}
// Map date is a verified date of play, not a scheduled-start timestamp.
export function seriesBrowseDate(g,verifiedMaps){
 if(g.date)return {date:g.date,basis:'schedule'};
 const mapDate=g.status==='final'?verifiedMaps?.get(g.id)?.mapDate:null;
 if(mapDate&&DAY.test(mapDate))return {date:mapDate,basis:'maps'};
 const supplement=g.status==='final'?g.secondaryFinalEvidence?.localDate:null;
 if(supplement&&DAY.test(supplement))return {date:supplement,basis:'secondary-result'};
 return {date:null,basis:null};
}
export function seriesFilter(packet,{period='today',league='all',day='',today,now=Date.now(),verifiedMaps=null}){
 if(!Array.isArray(packet?.matches)||!DAY.test(today))return [];
 const recent=utcDayOffset(today,-13),future=utcDayOffset(today,30);
 const records=day||period==='saved'?[...new Map([...savedSeries(packet),...(period==='saved'?[]:packet.matches)].map(g=>[g.id,g])).values()]:packet.matches;
 return records.filter(g=>{
  if(league!=='all'&&g.league!==league)return false;
  // Unverified source dates stay in the archive. Verified map days may be browsed as dates of play.
  const date=seriesBrowseDate(g,verifiedMaps).date;
  if(day)return date===day;
  if(period==='archive'||period==='saved')return g.status==='final';
  if(!date)return false;
  if(period==='today')return date===today;
  if(period==='recent')return date>=recent&&date<=today;
  if(period==='future')return date>today&&date<=future&&seriesDisplayState(g,now)!=='final';
  if(period==='published')return date>=today&&seriesDisplayState(g,now)!=='final';
  return false;
 });
}
export function seriesStatusLabel(g,now=Date.now()){
 if(g.elapsedSupplement&&g.status==='unconfirmed'&&!g.secondaryFinalConflict)return '原訂時間已過｜比分待同步';
 if(g.secondaryFinalConflict)return '來源比分不一致｜保留原紀錄';
 if(g.status==='final'&&g.finalViaSecondary)return '第二來源標示完賽';
 return {scheduled:'已公布賽程',live:'來源標示進行中（可能延遲）',final:'來源標示完賽',unknown:'狀態待來源更新',unconfirmed:'來源未再提供｜待確認'}[seriesDisplayState(g,now)]||'狀態未提供';
}
export function seriesProgress(g,now=Date.now()){
 const state=seriesDisplayState(g,now),format=Number.isInteger(g.bestOf)?'BO'+g.bestOf:'賽制未提供';
 if(state==='scheduled')return format+' · 未開賽';
 if(state==='final')return format+' · 最終勝局';
 if(state==='live'){
  const valid=[g.aScore,g.bScore].every(n=>Number.isInteger(n)&&n>=0&&n<=4);
  const count=valid?g.aScore+g.bScore:null,limit=[1,3,5,7].includes(g.bestOf)?g.bestOf:null;
  const clinched=valid&&limit&&Math.max(g.aScore,g.bScore)>=Math.floor(limit/2)+1;
  if(Number.isInteger(g.currentGame)&&g.currentGame>=1&&g.currentGame<=(limit??7)&&!clinched&&(count===null||g.currentGame===count+1))return format+' · 第 '+g.currentGame+' 局（來源提供）';
  if(valid&&!clinched&&count< (limit??7))return format+' · 已完成 '+count+' 局 · 第 '+(count+1)+' 局待確認';
  return format+' · 目前局數未提供';
 }
 return format+' · 進度待更新';
}

// User accepts up to five minutes of freshness. This is a display-age guard,
// not an assertion that the provider delivers live data within five minutes.
export function seriesSnapshotStale(published,now=Date.now()){
 const t=Date.parse(published);return !Number.isFinite(t)||t>now+60000||now-t>5*60000;
}

