const $=id=>document.getElementById('daily-inbox'+(id?'-'+id:''));
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
const states={ready:'賽程已核對',review:'待正式賽程核對',conflict:'來源衝突',closed:'已開賽／鎖定不符',missing:'無相符賽事',duplicate:'已有文章',blocked:'文章檢查未通過'};
const displayTime=v=>new Date(v).toLocaleString('zh-TW',{timeZone:'Asia/Taipei',hour12:false});
export function dailyInboxUI({api,guard,msg,refresh}){
 let active=false,generation=0,result=null,busy=false;
 function sync(){ $('save-batch').disabled=busy||!result?.canImport||!$('confirm').checked; $('actions').hidden=!result?.canImport; }
 function clear(){generation++;active=false;result=null;busy=false; $('').hidden=true;$('rows').replaceChildren();$('metrics').replaceChildren();$('notice').textContent='';$('performance').textContent='';$('confirm').checked=false;sync();}
 function render(data){
  result=data;$('rows').replaceChildren();$('metrics').replaceChildren();$('confirm').checked=false;
  const b=data.batch,stats=data.performance;
  if(!b){$('notice').textContent='尚未收到每日公開交接。';sync();return;}
  $('notice').textContent=b.date+'｜鎖定紀錄 '+displayTime(b.lockedAt)+(data.feedState==='unavailable'?'｜同步來源暫不可用':'')+(data.reason?'｜'+data.reason:'');
  for(const [v,k] of [[b.entries,'原始場次'],[data.savedCount??0,'已保存紀錄'],[data.newCount??0,'本次可匯入']]){const n=el('div');n.append(el('strong',String(v)),el('span',k));$('metrics').append(n);}
  for(const r of data.rows){
   const d=el('details',undefined,'daily-inbox-row'),sum=el('summary');sum.append(el('strong',r.time+'　'+r.away+' @ '+r.home),el('span',r.saved?'已保存 · 版本 '+r.saved.version:(states[r.state]??'待核對'),'tag '+(r.state==='ready'?'hit':'review')));d.append(sum,el('p',r.title),el('p',r.summary,'muted'),el('p',r.body,'publication-body-preview'));for(const [i,txt] of r.directions.entries())if(txt)d.append(el('p',(i?'次要：':'主要：')+txt,'muted'));$('rows').append(d);
  }
  if(data.omitted.length)$('rows').append(el('p','另有 '+data.omitted.length+' 場不在原始交接；暫停整批匯入。','notice'));
  if(data.canImport)$('rows').append(el('p',data.preparationOnly?'整批僅建立準備稿，待核對賽程後才能發布。':'已通過賽程檢查，匯入後可逐篇自主發布；不會自動公開。','muted note'));
  else if(data.status!=='blocked')$('rows').append(el('p',data.savedCount===b.entries?'本批已有草稿紀錄，不重複覆寫。':'尚有來源、賽程或紀錄問題，暫時不能整批匯入。','muted note'));
  $('performance').textContent=stats?data.performanceDate+' 網站績效｜已證實發布 '+stats.published+' 篇；主要 '+stats.primary.hit+' 命中／'+stats.primary.miss+' 未中；次要 '+stats.secondary.hit+' 命中／'+stats.secondary.miss+' 未中。'+(stats.published?'':'尚無正式發布證明，不列入網站績效。'):'網站績效尚不可核驗。';
  sync();
 }
 async function load(){
  if(!active)return;const token=++generation;busy=true;result=null;$('confirm').checked=false;sync();$('notice').textContent='正在核對每日公開交接…';
  try{const data=await api('daily-inbox');if(token===generation&&active)render(data);}
  catch(e){if(token===generation&&active){$('notice').textContent='每日交接暫無法讀取，未寫入任何稿件。';$('rows').replaceChildren();$('metrics').replaceChildren();$('performance').textContent='';}}
  finally{if(token===generation){busy=false;sync();}}
 }
 function show(){if(active)return;active=true;$('').hidden=false;void load();}
 $('refresh').addEventListener('click',()=>guard(load));
 $('confirm').addEventListener('change',sync);
 $('save-batch').addEventListener('click',()=>guard(async()=>{
  if(!active||!result?.canImport||!$('confirm').checked||busy)return;busy=true;sync();
  try{const saved=await api('daily-save-batch',{token:result.token});await refresh();await load();msg('成功新增 '+saved.created+' 篇'+(saved.preparationOnly?'準備稿':'草稿')+'，尚未公開。');}
  catch(err){await load();throw err;}
  finally{busy=false;sync();}
 }));
 return {show,clear};
}

