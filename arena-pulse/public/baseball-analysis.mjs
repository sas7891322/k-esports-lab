import {baseballReadiness,mlbArchiveAgreement,cpblArchiveAgreement} from './baseball-analysis-core.mjs';
import {readMlbMonth,readMlbFeed,readMlbDay} from './baseball-live-core.mjs';
import {cpblSourcePacket} from './baseball-cpbl-source-data.mjs';
import cpblHistory from './cpbl-history-data.mjs';
import cpblMaintained from './cpbl-history-maintained-data.mjs';
import {assertCpblHistory} from './cpbl-history-core.mjs';
import {combineCpblHistory} from './cpbl-history-maintenance.mjs';
const byId=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;};
const states={'kickoff-unconfirmed':'時間未確認','provider-id-unconfirmed':'待逐場資料','identity-conflict':'來源資料衝突','schedule-matched':'賽程已核實'};
const sourceStates={unavailable:'MLB 來源未取得，以下僅為公告。','checked-empty':'MLB 來源已查詢，尚未回傳逐場資料；不代表沒有賽事。',partial:'MLB 資料尚在掃描。',invalid:'MLB 來源格式或時間驗證未通過。',available:'MLB 已取得逐場資料，依球隊與開賽時間核對。'};
let league='MLB',readiness=baseballReadiness(),history=null,archiveCount=null,archiveMessage='尚未查詢 MLB 歷史檔案。';
try{history=combineCpblHistory(assertCpblHistory(cpblHistory),cpblMaintained);}catch{}
function metric(label,value,description){const n=el('div',undefined,'metric');n.append(el('h3',label),el('strong',value),el('p',description));return n;}
function render(){
 byId('source-state').textContent=sourceStates[readiness.sourceState];
 byId('summary').replaceChildren(...['MLB','CPBL'].map(l=>{const s=readiness.summary[l];return metric(l+' 公告場次',String(s.announced),'時間已確認 '+s.kickoffKnown+' · 逐場已核實 '+s.matched+' · 可發布 '+s.publishable);}));
 byId('schedule-note').textContent=league==='MLB'?'2027 年 3 月公告；有時間者顯示台灣開賽時間，未確認時間者保留原公告日期。':'2027 年官方公告節點；日期不是逐場開賽時間。';
 const rows=readiness.rows.filter(g=>g.league===league);
 byId('fixtures').replaceChildren(...rows.map(g=>{const row=el('div',undefined,'baseball-fixture'),copy=el('div');copy.append(el('p',g.date+' · '+(g.time||'時間待確認'),'muted'),el('h3',g.away+' vs '+g.home));row.append(copy,el('span',states[g.state]||'待核對','tag '+(g.state==='schedule-matched'?'hit':'review')));return row;}));
 if(!rows.length)byId('fixtures').append(el('p','目前沒有符合期間的公告。','muted'));
 const cpblCount=history?cpblArchiveAgreement(cpblSourcePacket,history,new Date().toISOString()).length:null;
 byId('archive-summary').replaceChildren(metric('MLB 檔案一致',archiveCount===null?'—':String(archiveCount),'最近有完賽資料的單日檔案'),metric('CPBL 已存歷史場次',history?String(history.rows.length):'—',cpblCount===null?'歷史資料未通過檢查':'同來源完整一致 '+cpblCount+' 場'));
 byId('archive-state').textContent=archiveMessage+' 以上皆未寫入績效。';
}
document.querySelectorAll('[data-league]').forEach(b=>b.addEventListener('click',()=>{league=b.dataset.league;document.querySelectorAll('[data-league]').forEach(t=>t.setAttribute('aria-pressed',String(t===b)));render();}));
async function refresh(){
 const button=byId('refresh');button.disabled=true;button.textContent='檢查中…';
 try{
  const [month,feed]=await Promise.allSettled([readMlbMonth('2027-03'),readMlbFeed()]);
  readiness=baseballReadiness({monthPacket:month.status==='fulfilled'?month.value:null});
  archiveCount=null;archiveMessage='MLB 即時來源或歷史檔案尚無完整可核對資料。';
  if(feed.status==='fulfilled'){
   const date=feed.value.games.filter(g=>g.status==='final').map(g=>g.date).sort().at(-1);
   if(date){try{const day=await readMlbDay(date);if(day){archiveCount=mlbArchiveAgreement(feed.value,day,new Date().toISOString()).length;archiveMessage='已核對 MLB '+date+' 的歷史檔案。';}}catch{}}
  }
  render();
 }finally{button.disabled=false;button.textContent='檢查來源';}
}
byId('refresh').addEventListener('click',refresh);
render();
