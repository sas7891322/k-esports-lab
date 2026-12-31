import {readDemoScenario,demoCan} from './member-core.mjs';
import {inspectOperations,makeBackup,previewOperationsRestore,extractSportBackup,BACKUP_LIMIT} from './operations-core.mjs';
import {nbaDaySummaries,nbaPerformance,listArticles} from './model.mjs';
const $=id=>document.getElementById(id),node=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const labels={lol:'英雄聯盟',baseball:'棒球',football:'足球',members:'會員權益'};
const types={apply:'候選核准',correct:'比分修正',rollback:'版本回退',propose:'權益申請',decide:'權益審核',execute:'權益執行'};
const states={valid:'已驗證',missing:'尚無本機紀錄',invalid:'無法核對'};
const outcomes={same:'相同／無需還原',extend:'可延伸（須另行審核）',older:'備份較舊，拒絕覆蓋',divergent:'版本分歧，拒絕覆蓋',blocked:'目前版本無法核對',missingBackup:'備份缺少此項，不覆蓋'};
const errors={DENIED:'此身份無權操作。',CONFIRM_REQUIRED:'請先確認。',INVALID_LOCAL:'至少一項本機紀錄無法核對，停止匯出。',STALE_LOCAL:'本機紀錄已變更，請重新核對。',INVALID_BACKUP:'備份格式或內容不合法。',BACKUP_SIZE:'備份超過 8 MiB 或格式錯誤。',RESTORE_BLOCKED:'此項備份不可抽取。',INVALID_SCOPE:'不支援該項還原。'};
let allowed=false,backupSafe=false,backupRaw=null,request=0;
const status=(s,error=false)=>{$('operations-status').textContent=s;$('operations-status').classList.toggle('error',error)};
const access=()=>{const r=readDemoScenario(sessionStorage);if(!allowed||!r.ok||!demoCan(r.id,'system.inspect'))throw Error('DENIED')};
const line=(label,value)=>{const d=node('div',undefined,'member-line');d.append(node('span',label),node('strong',String(value)));return d};
const link=(text,href)=>{const a=node('a',text,'back');a.href=href;return a};
const card=(title,body)=>{const d=node('article',undefined,'member-card');d.append(node('h3',title));if(body)d.append(node('p',body));return d};
const fmt=x=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'medium',timeStyle:'short'}).format(new Date(x));
function invalidate(){request++;backupRaw=null;$('restore-plan').replaceChildren();$('extract-tools').hidden=true;$('extract-confirm').checked=false;$('extract-download').disabled=true}
function clear(){backupSafe=false;invalidate();for(const k of ['operations-sports','operations-public','audit-streams'])$(k).replaceChildren();$('backup-confirm').checked=false;$('backup-download').disabled=true}
function refresh(){
 allowed=false;clear();$('operations-content').hidden=true;$('operations-denied').hidden=false;
 try{const r=readDemoScenario(sessionStorage);if(!r.ok||!demoCan(r.id,'system.inspect'))return;allowed=true;
 const rows=inspectOperations(localStorage,sessionStorage);backupSafe=!rows.some(r=>r.status==='invalid');
 $('operations-content').hidden=false;$('operations-denied').hidden=true;
 const ds=nbaDaySummaries(),p=nbaPerformance(),articles=listArticles();
 const n=card('籃球｜NBA','非即時已驗證快照；真實結算仍依人工審核。');n.append(link('賽程 ›','/#basketball'),link('分析 ›','/#analysis'),link('績效 ›','/#performance'));
 const sportCards=[n,...['baseball','football','lol'].map(id=>{const r=rows.find(x=>x.id===id),d=card(labels[id],states[r.status]+' · 真實來源尚未介接。');d.append(link('賽程 ›','/#'+id),link('分析 ›','/#'+id+'-analysis'),link('績效 ›','/#'+id+'-performance'));return d})];
 $('operations-sports').replaceChildren(...sportCards);
 $('operations-public').replaceChildren(...[['NBA 已同步日期',ds.length],['NBA 已驗證場次',ds.reduce((n,x)=>n+x.count,0)],['可見公開文章',articles.length],['NBA 已審核結算',p.error?'無法核對':p.settled]].map(([l,v])=>{const d=node('div',undefined,'member-metric');d.append(node('span',l),node('strong',String(v)));return d}));
 $('audit-streams').replaceChildren(...rows.map(r=>{const d=card(labels[r.id],states[r.status]);d.append(line('版本／操作數',r.revisions??'—'),line(r.id==='members'?'虛構會員':'目前虛構場次',r.count??'—'));if(r.id==='members')d.append(line('待審核',r.pending??'—'),line('核准未執行',r.approved??'—'));
 if(r.events.length){const det=node('details');det.append(node('summary','查看 '+r.events.length+' 筆操作類型'));for(const e of [...r.events].reverse())det.append(line('修訂 '+e.sequence+' · '+types[e.type],e.at?fmt(e.at)+'（台灣）':'本機序號'));d.append(det)}
 return d}));
 status(rows.some(r=>r.status==='invalid')?'有紀錄無法核對，已停用整合備份。':'已核對指定本機資料；未寫入任何紀錄。',rows.some(r=>r.status==='invalid'));
 }catch{allowed=false;clear();$('operations-content').hidden=true;$('operations-denied').hidden=false;status('本機資料無法核對；已停止。',true)}
}
function fail(e){status(errors[e.message]||'驗證失敗；未寫入任何資料。',true)}
function download(raw,name){const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function plan(raw){
 access();const p=previewOperationsRestore(localStorage,sessionStorage,raw);backupRaw=raw;
 $('restore-plan').replaceChildren(...p.components.map(r=>{const d=card(labels[r.id],outcomes[r.result]);d.append(line('目前版本／操作數',r.currentRevisions??'—'),line('備份版本／操作數',r.backupPresent?r.backupRevisions:'未包含'),line('備份筆數',r.backupPresent?r.backupCount:'—'));return d}));
 const eligible=p.components.filter(r=>r.id!=='members'&&r.backupPresent&&['same','extend'].includes(r.result));$('extract-scope').replaceChildren(...eligible.map(r=>{const o=node('option',labels[r.id]);o.value=r.id;return o}));$('extract-tools').hidden=!eligible.length;$('extract-confirm').checked=false;$('extract-download').disabled=true;
 status('備份通過格式與版本重演，已產生逐項還原預演；未寫入任何資料。');
}
$('refresh').addEventListener('click',refresh);
$('backup-confirm').addEventListener('change',()=>{$('backup-download').disabled=!allowed||!backupSafe||!$('backup-confirm').checked});
$('backup-download').addEventListener('click',()=>{try{access();const raw=makeBackup(localStorage,sessionStorage,$('backup-confirm').checked);download(raw,'arena-pulse-demo-backup.json');$('backup-confirm').checked=false;$('backup-download').disabled=true;status('已要求下載本機虛構版本備份。')}catch(e){fail(e)}});
$('backup-file').addEventListener('change',invalidate);
$('backup-verify').addEventListener('click',async()=>{invalidate();const n=request;try{access();const file=$('backup-file').files?.[0];if(!file)throw Error('INVALID_BACKUP');if(file.size>BACKUP_LIMIT)throw Error('BACKUP_SIZE');const raw=await file.text();if(n!==request)return;plan(raw)}catch(e){if(n===request)fail(e)}});
$('backup-example').addEventListener('click',()=>{invalidate();try{access();plan(makeBackup(localStorage,sessionStorage,true))}catch(e){fail(e)}});
$('extract-scope').addEventListener('change',()=>{$('extract-confirm').checked=false;$('extract-download').disabled=true});
$('extract-confirm').addEventListener('change',()=>{$('extract-download').disabled=!backupRaw||!$('extract-confirm').checked});
$('extract-download').addEventListener('click',()=>{try{access();const id=$('extract-scope').value,raw=extractSportBackup(localStorage,sessionStorage,backupRaw,id,$('extract-confirm').checked);download(raw,'arena-pulse-'+id+'-demo-history.json');$('extract-confirm').checked=false;$('extract-download').disabled=true;status('已要求下載單項備份，須至原工作區另行審核還原。')}catch(e){fail(e)}});
window.addEventListener('pageshow',refresh);refresh();
