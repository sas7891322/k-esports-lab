// Read-only preview match panel; reuse public history, never touch the live score feed.
import {loadCenterData} from './analyst-center-data.mjs';
import {projectCenter,publicRecords} from './analyst-center-core.mjs';
import {projectDirectory} from './analyst-directory-core.mjs';
import {analystDirectory} from './analyst-directory-data.mjs';
import {analysisHref,groupMatchAnalyses,matchDay} from './analyst-match-groups.mjs';
import {renderAuthorCards} from './analyst-match-reader.mjs?v=rc-status-1';
let cache=null,cachedAt=0,loading=false;
// Preserve open cards when live scoreboard rerenders the same match.
let activeMatch=null;const expanded=new Set();
export function analysisSport(m){
 return m?.league==='NBA'?'NBA':m?.sport==='football'?'football':m?.league==='MLB'?'MLB':m?.league==='CPBL'?'CPBL':m?.sport==='lol'?'LoL':null;
}
export async function loadMatchAnalysisSnapshot({force=false}={}){
 if(cache&&(loading||!force&&Date.now()-cachedAt<60000))return cache;
 cachedAt=Date.now();loading=true;
 cache=(async()=>{
  const now=new Date().toISOString(),base=projectCenter(loadCenterData(),now);
  try{
   const res=await fetch('/api/analyst-members?action=direct-history',{credentials:'same-origin',cache:'no-store'}),p=await res.json();
   if(!res.ok||!p.available||!Array.isArray(p.rows)||!Array.isArray(p.performanceRows))throw Error('unavailable');
   const model=projectDirectory(analystDirectory,{...base,directRows:p.rows,directPerformanceRows:p.performanceRows,directComplete:!p.next,nicknames:p.nicknames},new Date().toISOString());
   if(!model.valid)throw Error('invalid');
   return {model,partial:!!p.next||!model.directComplete};
  }catch{
   return {model:projectDirectory(analystDirectory,{...base,directComplete:false},now),partial:true};
  }
 })().finally(()=>{loading=false;});
 return cache;
}
export function mountMatchAnalysis(root,m){
 const sport=analysisSport(m);if(!root||!sport||m.demo!==false||!m.id||!m.startAt||typeof document.createElement!=='function'||typeof root.append!=='function')return;
 if(activeMatch!==sport+'|'+m.id){activeMatch=sport+'|'+m.id;expanded.clear();}
 const heading=document.createElement('h2');heading.textContent='分析師賽事分析';
 const panel=document.createElement('section');panel.className='result-panel match-analysis-embed';panel.append(heading);
 const status=document.createElement('p');status.setAttribute('role','status');status.textContent='正在讀取已發布分析…';panel.append(status);
 const list=document.createElement('div');list.className='match-analysis-list';panel.append(list);
 const a=document.createElement('a');a.className='back';a.href=analysisHref({sport,date:matchDay(m.startAt),match:m.id});a.textContent='查看此場完整分析及歷史紀錄 ›';panel.append(a);const legacy=root.querySelector('.article-section');if(legacy)root.insertBefore(panel,legacy);else root.append(panel);
 if(!['NBA','football'].includes(sport)){status.textContent='此運動尚未開放正式分析發布。';return;}
 void loadMatchAnalysisSnapshot().then(({model,partial})=>{
  if(!panel.isConnected)return;
  const groups=groupMatchAnalyses(publicRecords(model.rows),{sport,match:m.id});
  status.textContent=groups.length?(partial?'近期公開分析；完整紀錄請開啟此場分析。':''):partial?'目前無可顯示的近期分析；完整紀錄可能尚未載入。':'目前尚無已發布分析。';
  status.hidden=!status.textContent;for(const group of groups)renderAuthorCards(list,group,{people:model.people,expanded,observations:new Map([[m.id,m]])});
  for(const card of list.querySelectorAll('details[data-author-id]'))card.addEventListener('toggle',()=>{if(!card.isConnected)return;if(card.open)expanded.add(card.dataset.authorId);else expanded.delete(card.dataset.authorId);});if(legacy&&(groups.length||!partial))legacy.hidden=true;
 }).catch(()=>{if(panel.isConnected)status.textContent='分析資料暫時無法讀取，請稍後重試。';});
}
