import {combineCpblHistory} from './cpbl-history-maintenance.mjs';
import {mlbSavedRows,footballCurrentRows,lolSavedSeriesRows} from './current-history-core.mjs';
import {readFootballClassicIndex,readFootballClassicSeason} from './football-classic-core.mjs';
import {readClassicYear,classicStages} from './mlb-classic-core.mjs';
import {readNbaClassicYear,nbaClassicYears,nbaClassicLabel,NBA_CLASSIC_ATTRIBUTION} from './nba-classic-core.mjs';
import {nbaDateRows} from './date-search-nba.mjs';
import {DATE_LABELS,DATE_BASIS,DATE_SOURCES,dateYear,nbaSeasonOn,historyScope,footballCandidateYears,archiveDateHref,matchingRows,validSearchDate} from './date-search-core.mjs';
import {taipeiDate} from './contract.mjs';
import {readSeasonSource,combineSeasonViews,activeSeason} from './nba-season-core.mjs';
import {assertOlderIndex,assertOlderYear,historicalClub} from './mlb-retrosheet-years-core.mjs';
import {combineRetro,RETRO_STAGES} from './mlb-retrosheet-supplement-core.mjs';
import {assertCpblHistory,cpblHistoryTeam,cpblHistoryKind} from './cpbl-history-core.mjs';
import {assertIndex as assertFootballIndex,assertSeason as assertFootballSeason,leagues as footballLeagues} from './football-archive-core.mjs';
import {assertLol2026Archive} from './lol-2026-archive-core.mjs';
import {assertLolYearsIndex,assertLolHistoricalYear} from './lol-archive-years-core.mjs';
const memo=new Map();
function cached(key,load){if(!memo.has(key)){const p=Promise.resolve().then(load);memo.set(key,p);p.catch(()=>{if(memo.get(key)===p)memo.delete(key)});while(memo.size>15)memo.delete(memo.keys().next().value)}return memo.get(key)}
const baseResult=(group,date,state,rows=[],note='')=>({group,date,state,rows,note,source:DATE_SOURCES[group],basis:DATE_BASIS[group],href:archiveDateHref(group,date)});
function result(group,date,row){return {...row,href:row.href??archiveDateHref(group,date,row.season),group,date}}
const oldMLB=async y=>cached('mlb:'+y,async()=>{const [{default:i},{default:p}]=await Promise.all([import('./mlb-retrosheet-years-index.mjs'),import('./mlb-retrosheet-year-'+y+'.mjs')]);return assertOlderYear(p,assertOlderIndex(i),y)});
const newMLB=()=>cached('mlb:recent',async()=>{const [{default:b},{default:s}]=await Promise.all([import('./mlb-retrosheet-2026.mjs'),import('./mlb-retrosheet-supplement-data.mjs')]);return combineRetro(b,s)});
const cpbl=()=>cached('cpbl',async()=>{const base=assertCpblHistory((await import('./cpbl-history-data.mjs')).default);try{return combineCpblHistory(base,(await import('./cpbl-history-maintained-data.mjs')).default)}catch{return {...base,years:['2025','2026'],updates:[]}}});
async function mlbDay(date){const {readMlbDay}=await import('./baseball-live-core.mjs');return readMlbDay(date)}
async function footballCurrent(date,{allowWorker=true}={}){const [{footballDisplayGames},m]=await Promise.all([import('./football-snapshot.mjs'),import('./football-worker-feed.mjs')]);let games=[],available=false;
 if(allowWorker&&m.validFootballDate(date))try{const p=await m.readFootballBoard(date),o=new Map(),s=new Map(),h=new Map(),l=new Map();m.acceptFootballBoard(p,o,s,h,l);games=m.footballBoardGames(o,{from:date,to:date},s,h,l);available=true}catch{}
 return {fixtures:footballDisplayGames,workerRows:games,available};
}
async function lolSeries(){const [{lolSeriesSnapshot},{withLolSecondary},{withLolFinalResults},{savedSeries}]=await Promise.all([import('./lol-series-data.mjs'),import('./lol-secondary-core.mjs'),import('./lol-secondary-results-core.mjs'),import('./lol-series-core.mjs')]);return savedSeries(withLolFinalResults(withLolSecondary(lolSeriesSnapshot)))}

const footballIndex=()=>cached('football:index',async()=>assertFootballIndex((await import('./football-archive-index.mjs')).default));
const footballSeason=(y,i)=>cached('football:'+y,async()=>assertFootballSeason((await import('./football-archive-season-'+y+'.mjs')).default,i,y));
const lolYear=y=>cached('lol:'+y,async()=>{if(y===2026)return assertLol2026Archive((await import('./lol-2026-archive-data.mjs')).default);const [{default:i},{default:p}]=await Promise.all([import('./lol-archive-years-index.mjs'),import('./lol-archive-year-'+y+'.mjs')]);return assertLolHistoricalYear(p,assertLolYearsIndex(i),y)});
export async function readDateGroup(group,date,{nbaRead=readSeasonSource,nbaClassicRead=readNbaClassicYear,mlbDayRead=mlbDay,footballCurrentRead=footballCurrent,lolSeriesRead=lolSeries,currentFeed=true,today=taipeiDate()}={}){
 if(!Object.hasOwn(DATE_LABELS,group)||!validSearchDate(date))throw Error('Invalid date search scope');
 if(date>today)return baseResult(group,date,'future',[],'此區僅查已收錄歷史賽果。未來賽程請前往同日即時與賽程總覽。');
 if(!historyScope(group,date))return baseResult(group,date,'outside',[],'此日期超出目前歷史檔收錄範圍；不代表當日沒有賽事。');
 const y=dateYear(date);
 try{
  if(group==='nba'){
   const season=nbaSeasonOn(date),current=activeSeason(new Date(today+'T12:00:00+08:00'));
   if(nbaClassicYears.includes(season)){
    try{const old=await nbaClassicRead(season);if(old){
     const rows=old.rows.filter(r=>r[1]===date).map(r=>result(group,date,{id:'538:'+r[0],league:r[2]==='playoffs'?'季後賽':'例行賽',left:nbaClassicLabel(old,r[3]),right:nbaClassicLabel(old,r[4]),score:[r[5],r[6]],basis:'source',detail:r[7]==='neutral'?'中立場 · 來源日期':'全場 · 來源日期'}));
     return {...baseResult(group,date,'ready',rows,'1946–47 至 2014–15 歷史賽果；來源當地日期，未提供開賽時間，不換算台灣日期；隊碼與球團名稱沿用來源。'),source:NBA_CLASSIC_ATTRIBUTION,basis:'來源日期'};
    }}catch{/* independent existing season archive remains available */}
   }
   const safeRead=(...args)=>Promise.resolve().then(()=>nbaRead(...args)).catch(()=>({archive:null,source:'unavailable'}));
   const [f,u]=await Promise.all([safeRead(season),season===current?safeRead(season,{upcoming:true}):Promise.resolve(null)]);
   const p=combineSeasonViews(f?.archive??null,u?.archive??null);
   const rows=nbaDateRows(date,p).map(r=>result(group,date,r));
   if(!p&&!rows.length)return baseResult(group,date,f?.source==='missing'&&(!u||u.source==='missing')?'missing':'error',[],'該賽季尚無已驗證保存檔或目前無法讀取。既有 NBA 只保存已同步範圍，不再回補整季。');
   return baseResult(group,date,'ready',rows,p?'賽季檔與站內保存快照按來源 ID 去重，保留原完賽；未提供可靠時間者不納入台灣日期。':'賽季檔暫未取得，僅顯示站內已保存的有效完賽快照；不代表完整賽程。');
  }
  if(group==='mlb'){
   if(y>2026){const p=currentFeed?await mlbDayRead(date):null;
    const rows=mlbSavedRows(p,date).map(r=>result(group,date,r));
    return {...baseResult(group,date,p?'ready':'missing',rows,p?'既有免費同步服務保存的台灣日期完賽比分；未收錄不代表無賽事。':'此日尚無已驗證保存檔。'),source:'BALLDONTLIE MLB 保存檔',basis:'台灣日期'};
   }
   if(y<2010){const p=await readClassicYear(y);
    const rows=p.packs.flatMap(v=>matchingRows(v.rows,date,0).map(r=>result(group,date,{id:r.slice(0,4).join('|'),league:classicStages[v.kind],left:p.teams[r[2]],right:p.teams[r[3]],score:[r[4],r[5]],basis:'source',detail:(r[4]===r[5]?'來源平手比分':'全場比分')+' · 球場當地日期'+(r[1]!=='0'?' · 場次 '+r[1]:'')+(r[8]?' · 續賽 '+r[8]:'')})));
    return baseResult(group,date,'ready',rows,'1871–2009 原始歷史聯盟及季後賽資料；隊名採來源目錄，平手不判定勝負，日期不轉換。');
   }
   const packs=y<2025?await oldMLB(y):await newMLB();
   const rows=packs.filter(p=>p.season===y).flatMap(p=>matchingRows(p.rows,date,0).map(r=>result(group,date,{id:r.slice(0,4).join('|'),league:RETRO_STAGES[p.kind],left:historicalClub(r[2],y).name,right:historicalClub(r[3],y).name,score:[r[4],r[5]],basis:'source',detail:'全場 · 球場當地日期'+(r[1]!=='0'?' · 場次 '+r[1]:'')+(r[8]?' · 續賽完成 '+r[8]:'')})));
   return baseResult(group,date,'ready',rows,'2010–2026 已收錄例行賽及季後賽；來源日期未轉換，無開賽時間。');
  }
  if(group==='cpbl'){
   const p=await cpbl();const rows=matchingRows(p.rows,date,3).map(r=>result(group,date,{id:r[0]+':'+r[1],league:cpblHistoryKind(r[2]),left:cpblHistoryTeam(r[5]).zhTW,right:cpblHistoryTeam(r[6]).zhTW,score:[r[7],r[8]],basis:'taipei',time:r[4],detail:'歷史逐局得分加總'}));
   return baseResult(group,date,p.years.includes(String(y))?'ready':'missing',rows,'已收錄開放歷史資料；新授權發布才更新，不代表官方完整賽果或即時比分。');
  }
  if(group==='football'){
   if(date>='2026-07-01'){const p=await footballCurrentRead(date,{allowWorker:currentFeed});const rows=footballCurrentRows(p.fixtures,p.workerRows,date).map(r=>result(group,date,r));
    return {...baseResult(group,date,rows.length||p.available?'ready':'missing',rows,'當季已發布來源賽果；既有同步備援僅顯示明確完賽，來源日期與台灣日期分開，不重複計算同一賽事。'),source:'OpenFootball · CC0／既有足球同步檔',basis:'來源／當地日期與台灣日期分列'};
   }
   const historical=date<'2010-07-01',i=historical?await readFootballClassicIndex():await footballIndex(),ys=footballCandidateYears(date,i),packets=await Promise.all(ys.map(s=>historical?readFootballClassicSeason(s):footballSeason(s,i)));
   const rows=packets.flatMap(p=>matchingRows(p.rows,date,1).map(r=>result(group,date,{id:p.year+':'+r[0]+':'+r[2]+':'+r[3],league:footballLeagues[r[0]],left:r[2],right:r[3],score:[r[4],r[5]],basis:'source',season:p.year,detail:'全場 · 聯賽當地日期'+(r[6]?' · '+r[6]:'')})));
   const v=baseResult(group,date,'ready',rows,historical?'2000–01 至 2009–10：僅英超完整賽果；其他四大聯賽尚無此時段來源。日期為聯賽當地日期。':'2010–11 起；2014–15 起五大聯賽皆有來源。日期為當地日期，可能有缺漏。');
   if(ys.length===1)v.href=archiveDateHref(group,date,ys[0]);return v;
  }
  const series=y>=2026?await lolSeriesRead().catch(()=>[]):[],seriesRows=lolSavedSeriesRows(series,date).map(r=>result(group,date,{...r,href:'/lol-schedule.html?date='+date}));
  let p=null;if(y<=2026)try{p=await lolYear(y)}catch{if(!seriesRows.length)throw Error('Missing maps archive')}
  const rows=(p?matchingRows(p.rows,date,2):[]).map(r=>result(group,date,{id:r[0],league:r[1],left:r[4],right:r[5],score:r[6]==='a'?[1,0]:[0,1],basis:'taipei',detail:'第 '+r[3]+' 局 · 單局勝負'}));
  return {...baseResult(group,date,p||seriesRows.length?'ready':'missing',rows,'單局歷史與已保存系列賽分列，不混算；未收錄不代表無賽事。'),seriesRows,source:seriesRows.length?'ChainCC · CC BY 4.0／Trixcity、Esports Schedule（Liquipedia）· CC BY-SA 3.0':DATE_SOURCES.lol};
 }catch{return baseResult(group,date,'error',[],'資料尚未通過載入或來源驗證，暫不顯示推測賽果。')}
}

