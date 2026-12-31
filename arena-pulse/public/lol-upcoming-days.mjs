// Navigation derived only from the existing normalized, authorized schedule.
// Official phase windows are context, never matches or Taiwan-date counts.
import {calendarFor,regionNotices} from './lol-calendar.mjs';
import {seriesDisplayState} from './lol-series-core.mjs';
import {taipeiDate} from './contract.mjs';

const isDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d+'T00:00:00Z'))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
export function upcomingMatchDays(matches,{league='all',today=taipeiDate(),from=today,now=Date.now(),limit=7}={}){
 if(!isDay(today)||!isDay(from)||!Number.isInteger(limit)||limit<1||limit>31||!Array.isArray(matches))return {days:[],totalDays:0,totalMatches:0};
 const cutoff=from>today?from:today,seen=new Set(),byDate=new Map();
 for(const g of matches){
  if(!g||typeof g.id!=='string'||seen.has(g.id)||!isDay(g.date)||g.date<cutoff||!g.startUtc||!Number.isFinite(Date.parse(g.startUtc))||taipeiDate(Date.parse(g.startUtc))!==g.date||seriesDisplayState(g,now)!=='scheduled'||(league!=='all'&&g.league!==league))continue;
  seen.add(g.id);
  const x=byDate.get(g.date)||{date:g.date,count:0,leagues:new Set()};
  x.count++;x.leagues.add(g.league);byDate.set(g.date,x);
 }
 const dates=[...byDate.values()].sort((a,b)=>a.date.localeCompare(b.date));
 return {days:dates.slice(0,limit).map(x=>({...x,leagues:[...x.leagues].sort()})),totalDays:dates.length,totalMatches:dates.reduce((n,x)=>n+x.count,0)};
}

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function upcomingDaysMarkup(matches,{league='all',today=taipeiDate(),selected='',now=Date.now(),href}={}){
 if(selected&&(!isDay(selected)||selected<today))return '';
 const from=selected||today,{days,totalDays,totalMatches}=upcomingMatchDays(matches,{league,today,from,now});
 if(days.length){
  return '<div class="lol-upcoming-days"><div class="lol-upcoming-heading"><strong>已收錄的未來比賽日</strong><span>'+totalMatches+' 場 · '+totalDays+' 個日期（台灣）</span></div><nav aria-label="LoL 已收錄比賽日">'+days.map(d=>'<a href="'+esc(href(d.date))+'"'+(d.date===selected?' aria-current="date"':'')+'><b>'+esc(d.date.slice(5).replace('-', '/'))+'</b><small>'+d.count+' 場</small></a>').join('')+'</nav>'+(totalDays>days.length?'<p>顯示起算日後前 '+days.length+' 個已收錄比賽日；選擇後可繼續查閱。</p>':'')+'</div>';
 }
 const next=league==='all'?null:calendarFor({league,today:from})[0],notice=regionNotices[league];
 return '<div class="lol-upcoming-days"><strong>尚未取得'+(league==='all'?'':' '+esc(league)+' ')+'後續逐場賽程</strong><p>不代表沒有比賽；已有公告的賽季階段與逐場賽程分開顯示。</p>'+(next?'<p>'+esc(next.label)+' · '+esc(next.from)+(next.from!==next.to?' ～ '+esc(next.to):'')+'（主辦單位日期） · <a href="'+esc(next.source)+'">官方公告</a></p>':notice?'<p>'+esc(notice.text)+' · <a href="'+esc(notice.source)+'">官方公告</a></p>':'')+'</div>';
}
