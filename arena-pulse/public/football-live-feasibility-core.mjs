// Beta 48: offline only. Never grants provider access or modifies OpenFootball.
import {validateDate,taipeiDate} from './contract.mjs';
export const leagues=Object.freeze(['英超','西甲','德甲','義甲','法甲']);
export const providerLeagueIds=Object.freeze({39:'英超',140:'西甲',78:'德甲',135:'義甲',61:'法甲'});
export const research=Object.freeze([
 {id:'sportscore',name:'SportScore Widget API',coverage:'五大聯賽 96 隊來源識別已核對',quota:'約 10,000 次／IP／日；本站更低限流',freshness:'來源快取約 60 秒；本站獨立 Worker 每分鐘排程、分批限流',rights:'開發者條款明確允許符合條件網站，須可見連結；不可重售原始資料',decision:'免費介接：只對應既有賽事、保存來源完賽，不供結算；五大賽中分鐘尚待來源提供'},
 {id:'openfootball',name:'OpenFootball',coverage:'五大聯賽',quota:'公開檔案',freshness:'非即時',rights:'專案宣稱公有領域；第三方權利另核對',decision:'保留已審核快照'},
 {id:'football-data',name:'football-data.org',coverage:'五大聯賽',quota:'10 次／分鐘',freshness:'免費比分延遲',rights:'來源標示及終止後使用限制；商業使用待確認',decision:'延遲比分候選，未接入'},
 {id:'api-football',name:'API-Football',coverage:'五大聯賽文件支援；免費當季待確認',quota:'100 次／日',freshness:'文件稱 15 秒更新，實際延遲不保證',rights:'供應商不授予公開發布或商業權利',decision:'僅本地虛構格式測試'},
 {id:'bdl-football',name:'BALLDONTLIE',coverage:'五大聯賽新版 Matches',quota:'免費 5 次／分鐘',freshness:'新版比分端點需付費',rights:'合法取得資料可展示；第三方權利另核對',decision:'不試用、不呼叫付費端點'},
 {id:'sportmonks',name:'Sportmonks',coverage:'固定兩個非目標聯賽＋兩個輪替聯賽',quota:'180 次／小時（免費方案頁）',freshness:'免費涵蓋聯賽可取即時',rights:'商業發布權待確認',decision:'不符合五大聯賽固定覆蓋'},
 {id:'thesportsdb',name:'TheSportsDB',coverage:'完整免費五大賽中覆蓋未確認',quota:'公開 v1 免費',freshness:'兩分鐘比分為 Premium 功能',rights:'未確認',decision:'不接入'}
].map(Object.freeze));
const fail=()=>{throw Error('INVALID_FOOTBALL_CANDIDATE')};
const status=Object.freeze({NS:'scheduled',TBD:'unknown','1H':'first-half',HT:'halftime','2H':'second-half',FT:'final',PST:'postponed',CANC:'cancelled',ABD:'abandoned',SUSP:'suspended',INT:'interrupted',LIVE:'live-unknown',AWD:'unknown',WO:'unknown'});
const validId=v=>Number.isSafeInteger(v)&&v>0;
const num=(v,max)=>v===null||Number.isSafeInteger(v)&&v>=0&&v<=max;
const validStamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
// Accept only fabricated test data; no production/supplier input or fetch.
export function parseFootballFixtureSample(row,{fixture=false,observedAt}={}){
 if(fixture!==true||!row||!validStamp(observedAt))fail();
 const f=row.fixture,l=row.league,h=row.teams?.home,a=row.teams?.away;
 if(!f||!validId(f.id)||!validId(h?.id)||!validId(a?.id)||h.id===a.id||!Object.hasOwn(providerLeagueIds,l?.id)||l.season!==2026||!validStamp(f.date)||!Object.hasOwn(status,f.status?.short))fail();
 const s=status[f.status.short],date=taipeiDate(new Date(f.date));validateDate(date);
 let homeScore=row.goals?.home??null,awayScore=row.goals?.away??null;
 const minute=f.status.elapsed??null,extra=f.status.extra??null;
 if(!num(homeScore,30)||!num(awayScore,30)||!num(minute,130)||!num(extra,30))fail();
 if(s==='scheduled'){homeScore=null;awayScore=null}
 if(s==='final'&&(homeScore===null||awayScore===null))fail();
 const running=['first-half','second-half'].includes(s);
 return Object.freeze({kind:'synthetic',source:'api-football-fixture',id:'api-football:'+f.id,league:providerLeagueIds[l.id],season:'2026/27',homeProviderId:h.id,awayProviderId:a.id,startAt:new Date(f.date).toISOString(),date,status:s,homeScore,awayScore,minute:running?minute:null,extra:running&&minute!==null?extra:null,observedAt:new Date(observedAt).toISOString(),publishable:false,settlementAllowed:false});
}
// Explicit, local binding only. Never match names or approximate kickoff.
export function candidateBinding(candidate,bindings,events){
 if(candidate?.kind!=='synthetic'||candidate.publishable!==false||candidate.settlementAllowed!==false)return null;
 const resolve=id=>{const v=bindings.filter(x=>x.provider==='api-football-fixture'&&x.season===candidate.season&&x.league===candidate.league&&x.providerId===id&&x.reviewed===true);return v.length===1?v[0].teamId:null};
 const home=resolve(candidate.homeProviderId),away=resolve(candidate.awayProviderId);
 if(!home||!away||home===away)return null;
 const matches=events.filter(e=>e.league===candidate.league&&e.season===candidate.season&&e.homeId===home&&e.awayId===away&&e.kickoffChecked===true&&e.startAt&&Date.parse(e.startAt)===Date.parse(candidate.startAt));
 return matches.length===1?{matchId:matches[0].id,kind:'synthetic-binding',publishable:false,settlementAllowed:false}:null;
}
export function quotaModel({minutes,interval=60,reserve=10}){
 if(!Number.isSafeInteger(minutes)||minutes<0||minutes>1440||!Number.isSafeInteger(interval)||interval<60||interval>3600||!Number.isSafeInteger(reserve)||reserve<0||reserve>100)fail();
 const budget=100-reserve,requests=Math.ceil(minutes*60/interval);return {requests,budget,withinBudget:requests<=budget,maxMinutes:Math.floor(budget*interval/60),publishable:false};
}
export function compareCandidates(before,after){
 if(!before||!after||before.kind!=='synthetic'||after.kind!=='synthetic'||before.id!==after.id||before.league!==after.league||before.homeProviderId!==after.homeProviderId||before.awayProviderId!==after.awayProviderId||before.startAt!==after.startAt||Date.parse(after.observedAt)<=Date.parse(before.observedAt))return 'review-required';
 if(before.status==='final'&&(after.status!=='final'||before.homeScore!==after.homeScore||before.awayScore!==after.awayScore))return 'review-required';
 if(before.status==='second-half'&&['first-half','halftime','scheduled'].includes(after.status)||before.status==='first-half'&&after.status==='scheduled')return 'review-required';
 if(['homeScore','awayScore','minute'].some(k=>before[k]!==null&&after[k]!==null&&after[k]<before[k]))return 'review-required';
 return 'candidate-only';
}
