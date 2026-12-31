import {classicYears,classicStages,classicStats,readClassicIndex,readClassicYear} from './mlb-classic-core.mjs';
import {attachArchiveDateLink} from './date-search-nav.mjs';
import {archiveQueryDate} from './date-search-core.mjs';
import {retroTeam} from './mlb-retrosheet-core.mjs';
import {RETRO_STAGES,combineRetro,filterRetroPacks} from './mlb-retrosheet-supplement-core.mjs';
import {olderYears,assertOlderIndex,assertOlderYear,olderArchiveStats,historicalClub} from './mlb-retrosheet-years-core.mjs';
import {baseballTeamDirectory} from './baseball-direct-logo-sources.mjs';
import {directoryTeamVisual} from './team-identity.mjs';
const $=id=>document.getElementById(id),season=$('season'),kind=$('kind'),month=$('month'),day=$('day'),team=$('team'),games=$('games'),more=$('more');
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=String(text);if(cls)n.className=cls;return n};
let recent=null,index=null,classicIndex=null,classicNames=null,limit=30,viewId=0,ready=false,summaryTotal=0;const cache=new Map();
for(let n=1;n<=12;n++){const o=el('option',n+' 月');o.value=String(n).padStart(2,'0');month.append(o)}
for(const t of baseballTeamDirectory.filter(t=>t.league==='MLB')){const o=el('option',t.zhTW);o.value=t.abbreviation;team.append(o)}
function side(code,label,year){
 const classic=year<2010,t=retroTeam(code),club=classic?{name:classicNames?.[code]??code,historic:true}:historicalClub(code,year),v=club.historic?{kind:'text'}:directoryTeamVisual(t.teamId),b=el('div',undefined,'nba-side'),mark=el('span',undefined,'team-mark baseball-logo '+v.kind);mark.setAttribute('aria-hidden','true');mark.append(el('span',classic?code.split('-')[0]:club.historic?(code==='ATH'?'OAK':code==='MIA'?'FLO':code):code));
 if(v.src){const img=el('img');img.src=v.src;img.alt='';img.loading='lazy';img.referrerPolicy='no-referrer';img.addEventListener('load',()=>img.classList.add('logo-ready'),{once:true});img.addEventListener('error',()=>img.remove(),{once:true});mark.append(img)}
 b.append(mark,el('span',club.name,'nba-team-name'),el('small',label,'nba-side-label'));return b;
}
function lines(row){
 const [, ,h,a,hs,as,hi,ai]=row,n=Math.max(hi.length,ai.length);
 if(!n)return el('p','來源未提供可核對的逐局得分。');
 const wrap=el('div',undefined,'performance-scroll'),t=el('table',undefined,'performance-table');
 const hd=el('thead'),hr=el('tr');for(const x of ['球隊',...Array.from({length:n},(_,i)=>i+1),'R'])hr.append(el('th',x));hd.append(hr);t.append(hd);
 const tb=el('tbody');for(const [code,inn,runs] of [[a,ai,as],[h,hi,hs]]){const tr=el('tr');tr.append(el('th',code));for(let i=0;i<n;i++)tr.append(el('td',inn[i]??'—'));tr.append(el('td',runs));tb.append(tr)}t.append(tb);wrap.append(t);return wrap
}
function card({row,kind:stage}){
 const [d,num,h,a,hs,as,,,complete]=row;
 const detail=el('details',undefined,'season-game'),summary=el('summary'),head=el('div',undefined,'season-head'),board=el('div',undefined,'football-scoreboard'),center=el('div',undefined,'nba-score-center'),line=el('div',undefined,'nba-score-line');
 head.append(el('span',d+'（當地）'+(num==='0'?'':' · 場次 '+num)),el('span',RETRO_STAGES[stage]??classicStages[stage]));
 line.append(el('strong',hs,'match-score'),el('span',':','nba-score-colon'),el('strong',as,'match-score'));
 center.append(line,el('span',hs===as?'來源平手比分':'全場得分','clock-label'));board.append(side(h,'主',Number(d.slice(0,4))),center,side(a,'客',Number(d.slice(0,4))));summary.append(head,board);detail.append(summary,el('p','Retrosheet · 來源未提供開賽時間'+(complete?' · 續賽完成日期 '+complete+'（當地）':'')),lines(row));return detail
}
async function loadScope(value){
 const year=Number(value);
 if(classicYears.includes(year)){const packet=await readClassicYear(year);return packet}
 if(!olderYears.includes(year))return recent;
 if(!index)throw Error('Historical year not available');
 if(!cache.has(year)){const pending=import('./mlb-retrosheet-year-'+year+'.mjs').then(({default:p})=>assertOlderYear(p,index,year));cache.set(year,pending);try{await pending}catch(e){cache.delete(year);throw e}}
 return cache.get(year)
}
async function render(){
 if(!ready)return;const ticket=++viewId,scope=season.value,filters={season:scope,kind:kind.value,month:month.value,date:day.value,team:team.value},pageLimit=limit;
 more.hidden=true;games.replaceChildren(el('p','讀取所選賽季…'));
 try{const loaded=await loadScope(scope);if(ticket!==viewId)return;const isClassic=!Array.isArray(loaded),packs=isClassic?loaded.packs:loaded,nextNames=isClassic?loaded.teams:null;
 if(nextNames!==classicNames){classicNames=nextNames;const selected=filters.team;team.replaceChildren(el('option','全部球隊'));team.firstChild.value='all';for(const [code,name] of (classicNames?Object.entries(classicNames):baseballTeamDirectory.filter(t=>t.league==='MLB').map(t=>[t.abbreviation,t.zhTW])).sort((a,b)=>a[1].localeCompare(b[1]))){const o=el('option',name+(classicNames?' · '+code:''));o.value=code;team.append(o)}team.value=[...team.options].some(o=>o.value===selected)?selected:'all';filters.team=team.value;}
 const {rows,scopeCount}=filterRetroPacks(packs,filters);
 $('coverage').textContent='本範圍 '+rows.length+' 場｜全季已收錄 '+scopeCount+' 場（所選賽季及類別）｜歷史合計 '+summaryTotal+' 場；按球場當地日期查閱';
 games.replaceChildren(...rows.slice(0,pageLimit).map(card));if(!rows.length)games.append(el('div','沒有符合篩選的已收錄賽果。','empty'));
 more.hidden=rows.length<=pageLimit;more.textContent='顯示更多賽事（'+Math.min(pageLimit,rows.length)+'／'+rows.length+'）';
 }catch{if(ticket!==viewId)return;$('coverage').textContent='此賽季資料未通過載入驗證；不顯示推測比分。';games.replaceChildren();}
}
for(const n of [season,kind,month,day,team])n.addEventListener('change',()=>{
 if(n===day&&day.value){month.value='all';const y=day.value.slice(0,4);if(![...season.options].find(o=>o.value===y&&!o.disabled))day.value='';else if(season.value!=='all'||Number(y)<2025)season.value=y}
 if(n===month||n===season)day.value='';if(n===season)team.value='all';limit=30;render()
});
$('reset').addEventListener('click',()=>{season.value='2026';kind.value='regular';month.value=team.value='all';day.value='';limit=30;render()});more.addEventListener('click',()=>{limit+=30;render()});
try{
 const {default:base}=await import('./mlb-retrosheet-2026.mjs');recent=combineRetro(base);
 let note='；2025 與季後賽尚未取得通過驗證的資料。';
 try{const {default:extra}=await import('./mlb-retrosheet-supplement-data.mjs');recent=combineRetro(base,extra);note='；2025–2026 資料已驗證。'}catch{for(const o of season.options)o.disabled=o.value!=='2026';for(const o of kind.options)o.disabled=o.value!=='regular';day.min='2026-01-01';}
 let older={total:0,excluded:0,missing:0};if(recent.length>1){
  try{const {default:i}=await import('./mlb-retrosheet-years-index.mjs');index=assertOlderIndex(i);older=olderArchiveStats(index);note='；2010–2026 資料已驗證，早期資料依賽季讀取。';for(const y of [...olderYears].reverse()){const o=el('option',y+' 賽季');o.value=String(y);season.append(o)}}catch{day.min='2025-01-01';note+=' 2010–2024 資料尚未取得。'}
 }
 let classic={count:0,excluded:0,missingLineScores:0,ties:0};
 try{classicIndex=await readClassicIndex();classic=classicStats(classicIndex);for(const y of [...classicYears].reverse()){const o=el('option',y+' 賽季');o.value=String(y);season.append(o)}day.min='1871-01-01';document.querySelector('main h1').textContent='MLB／早期大聯盟 1871–2026 歷史賽果';note+=' 1871–2009 '+classic.count+' 場（含 '+classic.ties+' 場來源平手比分）；較早隊名採原始隊碼及來源目錄，不代表所有年代的正式稱呼。';}catch{/* preserve existing recent archive */}
 summaryTotal=recent.reduce((n,p)=>n+p.rows.length,older.total+classic.count);const excluded=recent.reduce((n,p)=>n+p.excluded,older.excluded+classic.excluded),missing=recent.reduce((n,p)=>n+p.missingLineScores,older.missing+classic.missingLineScores);
 $('source').textContent='歷史資料已驗證 · '+excluded+' 場未收錄（無確認勝負／特殊處置） · '+missing+' 場無可核對逐局比分'+note;
 const all=[2026,2025,...[...olderYears].reverse(),...(classicIndex?[...classicYears].reverse():[])];$('stage-coverage').replaceChildren(...all.flatMap(y=>{const selected=y>=2025?recent.filter(v=>v.season===y).map(v=>({kind:v.kind,count:v.rows.length})):(y<2010?classicIndex?.years[y]:index?.years[y])??[];if(!selected.length)return [];const d=el('p',y+'：'+selected.map(v=>(RETRO_STAGES[v.kind]??classicStages[v.kind])+' '+v.count+' 場').join(' · '),'season-source');return [d]}));const requested=archiveQueryDate(location.search,day.min||'2010-01-01',day.max||'2026-12-31');if(requested&&[...season.options].some(o=>o.value===requested.slice(0,4)&&!o.disabled)){season.value=requested.slice(0,4);kind.value='all';month.value='all';day.value=requested;}ready=true;render();
}catch{$('source').textContent='尚未取得通過驗證的歷史資料；不顯示推測比分。'}
attachArchiveDateLink(day);

