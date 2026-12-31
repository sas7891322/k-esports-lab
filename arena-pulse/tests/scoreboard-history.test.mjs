import test from 'node:test';
import assert from 'node:assert/strict';
import {historyGroups,historyForSport,historyRows,archivePreviewMarkup,loadHistoryForBoard} from '../public/scoreboard-history.mjs';
import {nbaDateRows} from '../public/date-search-nba.mjs';
import {readDateGroup} from '../public/date-search-data.mjs';
const today='2026-12-28',s={date:'2025-08-16',sport:'all',league:'all',status:'all'};
test('homepage history loads only the chosen past final/all scope; never polls NBA or live/future dates',()=>{
 assert.deepEqual(historyGroups(s,today),['mlb','cpbl','football','lol']);
 assert.deepEqual(historyForSport(s,'baseball',today),['mlb','cpbl']);
 assert.deepEqual(historyGroups({...s,sport:'baseball',league:'CPBL'},today),['cpbl']);
 assert.deepEqual(historyGroups({...s,status:'final',sport:'football',league:'英超'},today),['football']);
 for(const x of [{date:today},{date:'2027-01-01'},{status:'live'},{status:'scheduled'},{status:'pending'},{sport:'basketball'}])assert.deepEqual(historyGroups({...s,...x},today),[]);
});
test('past archive preview has separate source/date/map labels, filters, limited rows and no misleading live cards',()=>{
 const rows=Array.from({length:25},(_,i)=>({league:i%2?'LCK':'LPL',left:'<Red>',right:'Blue',score:[0,1],basis:'taipei',detail:'第 1 局 · 單局勝負'}));
 const packet={group:'lol',state:'ready',rows},filter={...s,sport:'lol',league:'LPL'};
 assert.equal(historyRows(packet,filter).length,13);
 const html=archivePreviewMarkup('lol',filter,packet);
 assert.match(html,/13 局/);assert.match(html,/非系列賽比分/);assert.match(html,/與上方同步資料可能重疊，不加總/);
 assert.equal((html.match(/class="sb-history-card"/g)||[]).length,12);
 assert.ok(!html.includes('class="sb-card"'));assert.ok(!html.includes('<Red>'));assert.match(html,/&lt;Red&gt;/);assert.match(html,/查看全部 13 局/);
 assert.match(archivePreviewMarkup('cpbl',s,{group:'cpbl',state:'error',rows:[]}),/未能讀取/);
 assert.match(archivePreviewMarkup('mlb',s,{group:'mlb',state:'ready',rows:[]}),/不代表無賽事/);
 assert.ok(!archivePreviewMarkup('lol',filter,packet,{hasBoard:true}).includes(' open>'));
});
test('history requests once per source and old mount cannot update new selection',async()=>{
 const calls=[],rendered=[],wait=[];
 const stop=loadHistoryForBoard(s,today,(group,date)=>{calls.push([group,date]);return new Promise(r=>wait.push(r))},(g,v)=>rendered.push([g,v]));
 await Promise.resolve();assert.equal(calls.length,4);stop();for(const fn of wait)fn({state:'ready',rows:[]});await new Promise(r=>setImmediate(r));assert.deepEqual(rendered,[]);
 const hits=[];loadHistoryForBoard({...s,sport:'baseball',league:'CPBL'},today,async()=>{throw Error('offline')},(g,v)=>hits.push([g,v.state]));await new Promise(r=>setImmediate(r));assert.deepEqual(hits,[['cpbl','error']]);
});
test('NBA archive absence falls back to five real saved 2026-12-26 finals, not a complete season claim',async()=>{
 const p=await readDateGroup('nba','2026-12-26',{today,nbaRead:async()=>{throw Error('offline')}});
 assert.equal(p.state,'ready');assert.equal(p.rows.length,5);assert.match(p.note,/僅顯示站內已保存/);assert.ok(p.rows.every(r=>r.href.includes('date=2026-12-26')&&r.score.every(Number.isInteger)&&r.detail.includes('已保存')));
});
test('NBA source-ID collision keeps original final/date rather than duplicate or replacement',()=>{
 const local=[{id:'bdl-nba:1',externalId:'1',source:'bdl-nba',status:'final',date:'2025-08-16',startAt:'2025-08-16T10:00:00Z',time:'18:00',home:'塞爾提克',away:'熱火',homeScore:101,awayScore:99}];
 const g={id:1,status:'final',sourceDate:'2025-08-15',startAt:'2025-08-15T10:00:00Z',home:{id:1,name:'Boston Celtics'},away:{id:2,name:'Miami Heat'},homeScore:100,awayScore:99,stage:'例行賽'};
 assert.equal(nbaDateRows('2025-08-15',{games:[g],conflicts:[]},{local}).length,0);
 const result=nbaDateRows('2025-08-16',{games:[g],conflicts:[]},{local});assert.equal(result.length,1);assert.deepEqual(result[0].score,[101,99]);assert.match(result[0].detail,/衝突待核對/);
});
