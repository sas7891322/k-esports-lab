import {lolSeriesSnapshot} from './lol-series-data.mjs';
import archive from './lol-2026-archive-data.mjs';
import {readLolNative} from './lol-native-feed.mjs';
import {lolAnalysisReadiness,lolSeriesEvidence,prepareLolAnalysis} from './lol-analysis-readiness.mjs';
const el=id=>document.getElementById(id),node=(tag,value,cls)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value;if(cls)n.className=cls;return n;};
const marketNames={series_winner:'系列賽獨贏',map_spread:'局數讓分',total_maps:'總局數大小',exact_score:'正確局數比分',map_winner:'指定單局勝負'};
const opts=items=>items.map(([value,label])=>{const o=node('option',label);o.value=value;return o;});
const select=items=>{const e=node('select');e.append(...opts(items));return e;};
const label=(name,field)=>{const l=node('label',name);l.append(field);return l;};
const metric=(title,value,description)=>{const e=node('div',undefined,'metric');e.append(node('h3',title),node('strong',String(value)),node('p',description));return e;};
let packet=lolSeriesSnapshot,readiness=lolAnalysisReadiness(packet),evidence=lolSeriesEvidence(packet,archive),rules=[{market:'series_winner',side:'a'}];
function current(){return readiness.schedule.find(g=>g.id===el('match').value);}
function hideResult(){el('result').hidden=true;el('output').value='';}
function info(message,error=false){el('feedback').textContent=message;el('feedback').classList.toggle('error',error);}
function display(){
 const region=el('league').value||'all',choice=el('match').value;
 el('league').replaceChildren(...opts([['all','全部已收錄賽區'],...readiness.summary.leagues.map(l=>[l,l])]));
 el('league').value=readiness.summary.leagues.includes(region)?region:'all';
 const rows=readiness.schedule.filter(g=>el('league').value==='all'||g.league===el('league').value);
 el('match').replaceChildren(...opts([['','請選擇比賽'],...rows.map(g=>[g.id,g.date+' '+g.time+' · '+g.a+' vs '+g.b+' · BO'+g.bestOf])]));
 el('match').value=rows.some(g=>g.id===choice)?choice:'';
 el('match').disabled=!rows.length;
 el('source-state').textContent=readiness.sourceState==='checked'?'已查詢目前來源，逐場核對完全相同的賽程。來源發布時間：'+(readiness.publishedAt?new Date(readiness.publishedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'未提供'):'以下包含已保存賽程；尚未完成當前來源核對。';
 el('summary').replaceChildren(metric('已收錄賽程',readiness.summary.saved,'有原始賽程 ID、時間及 BO 格式'),metric('當前來源確認',readiness.summary.confirmed,'可正式發布 0 場'));
 el('history').replaceChildren(metric('已收錄單局賽果',evidence.mapCount,'2026 年 ChainCC 歷史檔案'),metric('系列賽交叉一致',evidence.matched.length,'完整原賽程及時間核對 '+evidence.qualified.length+' 場'));
 updateMatch(false);
}
function updateMatch(reset=true){
 const g=current();
 if(reset){rules=[{market:'series_winner',side:'a'}];hideResult();info('');}
 el('match-status').textContent=g?g.a+' vs '+g.b+'｜BO'+g.bestOf+'｜'+(g.evidence==='current-source'?'當前來源已核對':'保存賽程，發布前仍須重新核對'):'請先選擇比賽。';
 el('prepare').disabled=!g;el('add-rule').disabled=!g||rules.length>=6;
 drawRules();
}
function drawRules(){
 const g=current(),bo=g?.bestOf??3;
 const sides=[['a',g?.a??'隊伍 A'],['b',g?.b??'隊伍 B']];
 function number(value,min,max,step,change){const n=node('input');n.type='number';n.min=String(min);n.max=String(max);n.step=String(step);n.value=String(value);n.addEventListener('input',()=>{change(n.value===''?NaN:Number(n.value));hideResult();});return n;}
 function pick(items,value,change){const s=select(items);s.value=String(value);s.addEventListener('change',()=>{change(s.value);hideResult();});return s;}
 const defaultRule=m=>m==='series_winner'?{market:m,side:'a'}:m==='map_spread'?{market:m,side:'a',line:-0.5}:m==='total_maps'?{market:m,direction:'over',line:Math.min(bo,2.5)}:m==='exact_score'?{market:m,aScore:(bo+1)/2,bScore:0}:{market:m,map:1,side:'a'};
 el('rules').replaceChildren(...rules.map((r,i)=>{
  const row=node('div',undefined,'lol-rule'),top=node('div',undefined,'lol-rule-head'),remove=node('button','移除','button secondary');remove.type='button';remove.disabled=rules.length<2;remove.addEventListener('click',()=>{rules.splice(i,1);hideResult();updateMatch(false);});
  top.append(node('strong','方向 '+(i+1)),remove);row.append(top,label('分析類型',pick(Object.entries(marketNames),r.market,m=>{rules[i]=defaultRule(m);drawRules();})));
  const fields=node('div',undefined,'lol-rule-fields');
  if(['series_winner','map_spread','map_winner'].includes(r.market))fields.append(label('方向',pick(sides,r.side,v=>r.side=v)));
  if(r.market==='map_spread')fields.append(label('讓分（正負局數）',number(r.line,-bo,bo,.5,v=>r.line=v)));
  if(r.market==='total_maps'){fields.append(label('大小',pick([['over','大'],['under','小']],r.direction,v=>r.direction=v)),label('總局數',number(r.line,1,bo,.5,v=>r.line=v)));}
  if(r.market==='exact_score')fields.append(label(sides[0][1]+' 勝局',number(r.aScore,0,(bo+1)/2,1,v=>r.aScore=v)),label(sides[1][1]+' 勝局',number(r.bScore,0,(bo+1)/2,1,v=>r.bScore=v)));
  if(r.market==='map_winner')fields.append(label('局次',number(r.map,1,bo,1,v=>r.map=v)));
  row.append(fields);return row;
 }));
}
const ruleText=(r,d)=>{const side=r.side==='a'?d.teamA:d.teamB;switch(r.market){case 'series_winner':return side+' 獨贏';case 'map_spread':return side+' '+(r.line>=0?'+':'')+r.line+' 局';case 'total_maps':return '總局數'+(r.direction==='over'?'大 ':'小 ')+r.line;case 'exact_score':return d.teamA+' '+r.aScore+' : '+r.bScore+' '+d.teamB;case 'map_winner':return '第 '+r.map+' 局 '+side+' 勝';}};
el('league').addEventListener('change',()=>{hideResult();info('');display();updateMatch(true);});
el('match').addEventListener('change',()=>updateMatch(true));
el('add-rule').addEventListener('click',()=>{if(rules.length<6){rules.push({market:'total_maps',direction:'over',line:Math.min(current()?.bestOf??3,2.5)});hideResult();updateMatch(false);}});
for(const id of ['title','body'])el(id).addEventListener('input',hideResult);
el('prepare').addEventListener('click',()=>{
 const g=current();if(!g){info('請先選擇賽事。',true);return;}
 try{
  const d=prepareLolAnalysis({matchId:g.id,title:el('title').value.trim(),body:el('body').value.trim(),rules},readiness,new Date().toISOString());
  const text=[d.title,d.league+'｜'+g.date+' '+g.time+'（台灣）｜BO'+d.bestOf,d.teamA+' vs '+d.teamB,'',d.body,'',...d.directions.map(r=>'方向：'+ruleText(r,d))].join('\n');
  el('output').value=text;el('result').hidden=false;info('已產生未發布草稿。'+(d.sourceEvidence==='saved-schedule'?'發布前仍需重新核對賽程。':'來源已核對，正式發布仍未開放。'));
 }catch{hideResult();info('請檢查賽事、標題、內容與分析方向；不可重複方向、使用不合賽制比分或包含私人資料。',true);}
});
el('copy').addEventListener('click',async()=>{try{await navigator.clipboard.writeText(el('output').value);info('已複製未發布草稿。');}catch{el('output').focus();el('output').select();info('請長按或使用複製快捷鍵。');}});
el('refresh').addEventListener('click',async()=>{
 const b=el('refresh');b.disabled=true;b.textContent='檢查中…';hideResult();
 try{packet=await readLolNative(packet);readiness=lolAnalysisReadiness(packet);evidence=lolSeriesEvidence(packet,archive);display();info(readiness.sourceState==='checked'?'已完成來源查詢。':'來源未能核對，保留已保存資料。');}
 catch{readiness=lolAnalysisReadiness({...packet,nativeAvailable:{upcoming:false,results:false}});display();info('來源暫無回應，保留已保存資料。',true);}
 finally{b.disabled=false;b.textContent='檢查來源';}
});
display();
