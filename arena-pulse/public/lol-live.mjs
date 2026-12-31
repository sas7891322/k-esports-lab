import {readyCheckLeagues,readyCheckWidget,readyCheckSelection} from './lol-live-core.mjs';
const el=id=>document.getElementById(id),select=el('watch-league'),box=el('watch-frame'),status=el('watch-status'),load=el('watch-load');
for(const name of Object.keys(readyCheckLeagues)){
 const option=document.createElement('option');option.value=name;option.textContent=name;select.append(option);
}
select.value=readyCheckSelection(location.search);
function sync(){
 const name=select.value,url=readyCheckWidget(name);
 el('watch-direct').href=url||'https://rdycheck.gg/league-of-legends';
 el('schedule-back').href='/lol-schedule.html?'+new URLSearchParams({league:name});
}
function unload(){
 box.replaceChildren();box.hidden=true;status.textContent='按「載入比分」後，才會連線至 ReadyCheck。';
}
sync();
select.addEventListener('change',()=>{unload();sync();load.textContent='載入比分'});
load.addEventListener('click',()=>{
 const name=select.value,url=readyCheckWidget(name);if(!url)return;
 const frame=document.createElement('iframe');
 frame.title=name+' 賽中比分及賽果（ReadyCheck）';
 frame.referrerPolicy='no-referrer';
 // The origin is different from ARENA PULSE. No top navigation, forms, downloads or pop-ups.
 frame.setAttribute('sandbox','allow-scripts allow-same-origin');
 frame.src=url;box.replaceChildren(frame);box.hidden=false;
 status.textContent=name+' · ReadyCheck 元件每 3 分鐘刷新；資料是否即時須以元件內容為準。若未載入，可開啟來源頁面。';
 load.textContent='重新載入比分';
});
