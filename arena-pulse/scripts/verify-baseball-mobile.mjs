import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {mlbSeasonMonths} from '../public/mlb-season-view.mjs';
import {normalizeMlbGame} from '../public/baseball-source.mjs';
import {MLB_FEED_URL,MLB_FEED_SCHEMA,MLB_BROWSER_MS,mlbRange,MLB_MONTH_URL,mlbFutureMonths,mlbMonthRange} from '../public/baseball-live-core.mjs';
const root=resolve('public');const server=createServer(async(req,res)=>{
 try{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);assert.ok(path.startsWith(root+'/'));const type={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css'}[extname(path)]??'application/octet-stream';res.writeHead(200,{'Content-Type':type});res.end(await readFile(path))}catch{res.writeHead(404);res.end()}
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 for(const width of [320,375,390,768,1024,1440]){
  const page=await browser.newPage({viewport:{width,height:900}});
  // Do not fetch team logos from external sites in tests.
  await page.route('https://**/*',r=>r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?mode=archive&league=MLB');
  await page.locator('#games details').first().waitFor();
  assert.equal(await page.locator('#games details').count(),10);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page width '+width);
  assert.equal(await page.locator('.match-score').count(),20);
  await page.locator('#games details summary').first().click();
  assert.equal(await page.locator('#games details[open] table').count(),1);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'details width '+width);
  await page.locator('#period').selectOption('today');assert.equal(await page.locator('#games details').count(),0);
  await page.locator('#archive').click();assert.equal(await page.locator('#games details').count(),10);
  await page.locator('#league').selectOption('CPBL');assert.equal(await page.locator('#games details').count(),6);await page.locator('#games details summary').first().click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'CPBL details width '+width);await page.locator('#league').selectOption('all');assert.equal(await page.locator('#games details').count(),16);console.log('PASS MLB and CPBL real source archive, inning details, daily filters '+width+'px');
  // Actual announced date-only CPBL opening matchup; no invented start time or runs.
  await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?date=2027-03-27&league=CPBL');
  await page.locator('#games details').first().waitFor();
  assert.equal(await page.locator('#games details').count(),1);
  assert.match(await page.locator('#games').textContent(),/初版對戰公告/);
  assert.match(await page.locator('#games').textContent(),/味全龍/);
  assert.match(await page.locator('#games').textContent(),/中信兄弟/);
  assert.deepEqual(await page.locator('#games .match-score').allTextContents(),['—','—']);
  await page.locator('#games details summary').first().click();
  assert.ok(await page.locator('#games a').count()>=2);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'CPBL announced detail width '+width);
  console.log('PASS verified CPBL opening fixture without fabricated time '+width+'px');
  // Actual manually verified opening announcements: Taiwan dates, unknown times kept separate.
  await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?date=2027-03-25&league=MLB');
  await page.locator('#games details').first().waitFor();
  assert.equal(await page.locator('#games details').count(),1);
  assert.match(await page.locator('#games').textContent(),/08:10/);
  assert.match(await page.locator('#games').textContent(),/西雅圖水手/);
  assert.deepEqual(await page.locator('#games .match-score').allTextContents(),['—','—']);
  await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?mode=month&league=MLB&month=2027-03');
  await page.locator('#games details').first().waitFor();
  assert.equal(await page.locator('#games details').count(),30);
  await page.locator('#more').click();
  assert.equal(await page.locator('#games details').count(),41);
  assert.equal(await page.locator('#mlb-pending-games details').count(),6);
  assert.match(await page.locator('#mlb-time-pending').textContent(),/不列入台灣日期/);
  assert.match(await page.locator('#mlb-pending-games').textContent(),/時間待公布/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'MLB opening width '+width);
  console.log('PASS verified MLB opening announcement timezone and TBD separation '+width+'px');
  // Whole season: ten read-only monthly snapshots, failed/missing months
  // do not erase the editorial facts. Check navigation without a real match.
  if(width===390){
   const allMonths=mlbSeasonMonths(), seen=new Set();
   await page.route(MLB_MONTH_URL+'*.json',r=>{const m=r.request().url().slice(MLB_MONTH_URL.length,-5);seen.add(m);return r.fulfill({status:404,json:{error:'MLB_MONTH_NOT_FETCHED'},headers:{'Access-Control-Allow-Origin':'*'}})});
   await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?mode=season&league=MLB');
   await page.waitForFunction(()=>!document.querySelector('#season-reload').disabled);
   assert.equal(await page.locator('#season-months button').count(),10);
   assert.deepEqual([...seen].sort(),allMonths);
   assert.match(await page.locator('#season-progress').textContent(),/0\/10 個月/);
   assert.match(await page.locator('#season-progress').textContent(),/41 場開幕公告、6 場時間待公布/);
   assert.equal(await page.locator('#games details').count(),30);
   assert.equal(await page.locator('#mlb-pending-games details').count(),6);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'whole season width');
   await page.locator('#season-months button').nth(1).click();assert.equal(await page.locator('#period').inputValue(),'month');assert.equal(await page.locator('#month').inputValue(),allMonths[1]);
   console.log('PASS season overview, bounded month reads, missing state, pagination and month navigation');
   await page.unroute(MLB_MONTH_URL+'*.json');
  }

  // Synthetic source envelopes are used only for this isolated browser test.
  const now=Date.now(),observedAt=new Date(now).toISOString(),raw={id:9900001,season:2026,season_type:'regular',date:observedAt,status_state:'in_progress',period:7,home_team:{id:14,display_name:'Los Angeles Dodgers',abbreviation:'LAD'},away_team:{id:19,display_name:'New York Yankees',abbreviation:'NYY'},home_team_data:{runs:3,inning_scores:[0,3,0]},away_team_data:{runs:0,inning_scores:[0,0,0]}};
  const fixture={schema:MLB_FEED_SCHEMA,observedAt,lastAttemptAt:observedAt,state:'ok',window:{...mlbRange(now),observedAt,complete:true,rejected:0},live:{...mlbRange(now,'live'),observedAt,complete:true,rejected:0},games:[normalizeMlbGame(raw,observedAt),normalizeMlbGame({...raw,id:9900002,date:new Date(now+86400000*2).toISOString(),status_state:'scheduled'},observedAt)]};
  let feedReply=fixture;await page.route(MLB_FEED_URL,r=>r.fulfill({json:feedReply,headers:{'Access-Control-Allow-Origin':'*'}}));
  if(width===390)await page.clock.install({time:new Date(now)});
  await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?mode=today&league=MLB');
  await page.locator('#games details').first().waitFor();assert.equal(await page.locator('#games details').count(),1);assert.match(await page.locator('#games').textContent(),/第 7 局/);assert.match(await page.locator('#games').textContent(),/上下半局未確認/);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('#period').selectOption('future');assert.equal(await page.locator('#games details').count(),2);assert.match(await page.locator('#source').textContent(),/批次查詢/);console.log('PASS mocked MLB live source and future schedule '+width+'px');
  if(width===390){
   // A later, valid but partial empty response must not erase the two already accepted games.
   feedReply={...fixture,state:'partial',observedAt:new Date(now+MLB_BROWSER_MS).toISOString(),games:[]};
   await Promise.all([page.waitForResponse(r=>r.url()===MLB_FEED_URL),page.clock.fastForward(MLB_BROWSER_MS+100)]);
   await page.waitForFunction(()=>document.querySelector('#source').innerText.includes('部分資料仍待補查'));
   assert.equal(await page.locator('#games details').count(),2);
   await page.locator('#period').selectOption('today');assert.equal(await page.locator('#games details').count(),1);
   console.log('PASS partial empty MLB refresh retains previously accepted live/future games');
  }
  const m=mlbFutureMonths(now)[0],range=mlbMonthRange(m),monthFixture={schema:'arena-pulse-mlb-month-v1',month:m,observedAt,coverage:{...range,observedAt,complete:true,rejected:0},scanning:false,games:Array.from({length:36},(_,i)=>normalizeMlbGame({...raw,id:9900100+i,season:Number(m.slice(0,4)),date:m+'-15T01:00:00Z',status_state:'scheduled'},observedAt))};
  await page.route(MLB_FEED_URL,r=>r.fulfill({json:{...fixture,games:[]},headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.route(MLB_MONTH_URL+m+'.json',r=>r.fulfill({json:monthFixture,headers:{'Access-Control-Allow-Origin':'*'}}));
  await page.goto('http://127.0.0.1:'+server.address().port+'/baseball-schedule.html?mode=month&league=MLB&month='+m);
  await page.waitForFunction(()=>document.querySelector('#coverage').innerText.includes('36 場'));
  assert.equal(await page.locator('#games details').count(),30);
  assert.match(await page.locator('#source').textContent(),/來源查詢完成/);
  await page.locator('#more').click();assert.equal(await page.locator('#games details').count(),36);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'month width '+width);console.log('PASS mocked season-month coverage, pagination and mobile scorecard '+width+'px');await page.close();
 }
}finally{await browser?.close();server.close()}

