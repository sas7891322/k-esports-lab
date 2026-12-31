import {validatePreview,describeLiveRow,demoPacket,freshness} from './nba-live-view-core.mjs';
import {nbaTeamName} from './nba-teams.mjs';
const $=id=>document.getElementById(id);
let packet=null,index=0,timer=null,generation=0;
function stop(){clearInterval(timer);timer=null;$('play').disabled=!packet||packet.kind!=='fixture'||index>=packet.frames.length-1;}
const node=(tag,text,cls)=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el};
const stamp=iso=>new Intl.DateTimeFormat('zh-TW',{timeZone:'Asia/Taipei',dateStyle:'short',timeStyle:'medium'}).format(new Date(iso));
function render(){
 if(!packet)return;
 const f=packet.frames[index],demo=packet.kind==='fixture';
 const fresh=freshness(f);
 $('sample-mode').textContent=demo?'虛構示範 · 非真實賽事':'手動匯入候選 · 未經發布審核';
 $('sample-time').textContent='取樣時間（台灣） '+stamp(f.observedAt)+' · '+(index+1)+' / '+packet.frames.length+(demo?' · 加速示範':fresh.stale?' · 資料已逾時，停止視為最新':' · 取樣紀錄，非持續連線');
 const list=$('sample-games');list.replaceChildren();
 if(!f.rows.length)list.append(node('p','本次取樣沒有賽事資料；不代表當日沒有比賽。'));
 for(const r of f.rows){
  const d=describeLiveRow(r),card=node('article','','match'),status=node('div',d.label+' · '+d.clock,'live-test-state');
  card.append(status);
  for(const side of ['away','home']){const row=node('div','','match-row');row.append(node('span',nbaTeamName(r[side])+(side==='home'?'（主）':'（客）'),'team-name'),node('strong',String(r[side+'Score']??'—'),'match-score'));card.append(row);}
  list.append(card);
 }
 $('previous').disabled=index===0;$('next').disabled=index>=packet.frames.length-1;
 $('play').disabled=!demo||index>=packet.frames.length-1||timer!==null;$('pause').disabled=timer===null;
}
function load(p){stop();packet=p;index=p.kind==='fixture'?0:p.frames.length-1;render();}
$('demo').addEventListener('click',()=>{generation++;$('error').textContent='';load(demoPacket());});
$('previous').addEventListener('click',()=>{stop();if(packet&&index>0)index--;render()});
$('next').addEventListener('click',()=>{stop();if(packet&&index<packet.frames.length-1)index++;render()});
$('play').addEventListener('click',()=>{if(!packet||packet.kind!=='fixture'||timer||index>=packet.frames.length-1)return;timer=setInterval(()=>{index++;if(index>=packet.frames.length-1)stop();render()},3000);render()});
$('pause').addEventListener('click',()=>{stop();render()});
$('candidate').addEventListener('change',async()=>{const token=++generation;stop();const file=$('candidate').files?.[0];if(!file)return;try{if(file.size>500000)throw Error();const p=validatePreview(JSON.parse(await file.text()));if(token!==generation)return;if(p.kind!=='provider-candidate')throw Error();$('error').textContent='';load(p)}catch{if(token!==generation)return;packet=null;$('sample-games').replaceChildren();$('sample-time').textContent='';$('sample-mode').textContent='候選未通過驗證';$('error').textContent='無法讀取或驗證候選檔，已停止顯示。';for(const id of ['previous','next','play','pause'])$(id).disabled=true}finally{if(token===generation)$('candidate').value=''}});
setInterval(()=>{if(packet?.kind==='provider-candidate')render()},1000);

// Separate production-source health from the local synthetic preview below.
import {readClockHealth,clockStatusSummary} from './nba-clock-status.mjs?v=nba-status-1';
let clockReading=null,clockPending=false,clockAttempt=-Infinity;
function renderClock(held=false){
 if(!clockReading)return;
 $('clock-live').textContent=clockReading.live;
 $('clock-present').textContent=clockReading.withClock;
 $('clock-missing').textContent=clockReading.missing;
 $('clock-break').textContent='中場休息：'+clockReading.halftime+' 場';
 $('clock-stamp').textContent='最後來源觀測（台灣）：'+stamp(clockReading.observedAt);
 $('clock-status').textContent=(held?'來源暫時無法讀取 · 保留上次有效觀測；':'')+clockStatusSummary(clockReading);
}
async function refreshClock(manual=false){
 if(document.visibilityState!=='visible'||clockPending||Date.now()-clockAttempt<(manual?5000:30000))return;
 clockPending=true;clockAttempt=Date.now();$('clock-refresh').disabled=true;
 try{
  const next=await readClockHealth();
  if(clockReading&&next.observedAt<clockReading.observedAt)throw Error('STALE_CLOCK_HEALTH');
  clockReading=next;renderClock();
 }catch{if(clockReading)renderClock(true);else $('clock-status').textContent='目前無法讀取來源觀測 · 不代表沒有比賽'}
 finally{clockPending=false;$('clock-refresh').disabled=false}
}
$('clock-refresh').addEventListener('click',()=>void refreshClock(true));
document.addEventListener('visibilitychange',()=>void refreshClock());
setInterval(()=>void refreshClock(),30000);
void refreshClock();
