// Local browser fixtures only. No requests to the provider or real data repo.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {NBA_FEED_URL,createFeed} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {NBA_RAPID_FEED_URL} from '../public/nba-live-config.mjs';
import {emptySeason,applySeasonPage,seasonUrl,seasonWorkerUrl,ARCHIVE_HEALTH_URL} from '../public/nba-season-core.mjs';
const {chromium}=createRequire(import.meta.url)('playwright'),root=fileURLToPath(new URL('../public/',import.meta.url));
const cfg=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8')),headers=Object.fromEntries(cfg.headers[0].headers.map(x=>[x.key,x.value]));
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const server=createServer(async(req,res)=>{try{const p=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root)||!mime[extname(p)])throw Error();res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]});res.end(await readFile(p))}catch{res.end('not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const now='2026-12-27T00:00:00.000Z',game=(id,date,status)=>({id,season:2026,sourceDate:date,startAt:date+'T23:00:00.000Z',home:{id:1,name:'Boston Celtics'},away:{id:2,name:'Atlanta Hawks'},status,homeScore:status==='final'?101:null,awayScore:status==='final'?99:null,stage:'例行賽',period:status==='final'?4:0,clock:null,observedAt:now});
const archive=applySeasonPage(emptySeason(2026,now),{cursor:null,nextCursor:null,observedAt:now,games:[game(1,'2026-12-25','final'),...Array.from({length:55},(_,i)=>game(i+2,'2027-01-10','scheduled'))]},{now:Date.parse(now)});
const baseline=applySeasonPage(emptySeason(2026,now),{cursor:null,nextCursor:2,observedAt:now,games:[game(1,'2026-12-25','final')]},{now:Date.parse(now)});
const old=applySeasonPage(emptySeason(1946,now),{cursor:null,nextCursor:null,observedAt:now,games:[{...game(100,'1946-12-26','final'),season:1946,startAt:null,home:{id:3,name:'Providence Steamrollers'}}]},{now:Date.parse(now)});
let browser;let checks=0;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(existsSync(chromium.executablePath())?chromium.executablePath():'/usr/bin/chromium'),headless:true,args:['--no-sandbox']});
 for(const width of [320,390,768,1440]){
  const context=await browser.newContext({timezoneId:'Asia/Taipei',viewport:{width,height:850},locale:'zh-TW'});try{
   const p=await context.newPage();await p.clock.setFixedTime(new Date(now));let requests=0,errors=[],workerUnavailable=false;
   p.on('pageerror',e=>errors.push(e.message));
   await context.route('**/*',r=>{
    const u=r.request().url(),reply=(data,status=200)=>r.fulfill({status,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify(data)});
    if(u.startsWith(origin+'/'))return r.continue();
    if(u===NBA_FEED_URL||u===NBA_RAPID_FEED_URL)return reply(createFeed(nbaAutoHistory));
    if(u===ARCHIVE_HEALTH_URL)return reply({schema:'arena-pulse-nba-archive-status-v1',enabled:true,scope:'recent-14-future-30-v1',attempts:1,lastAttemptAt:now,lastResult:{state:'checkpoint',season:2026,kind:'recent-14-future-30',games:archive.games.length,observedAt:now},lastFinalSavedAt:now,finalSaveError:null,nextEligibleAt:null});
    if(u===seasonWorkerUrl(2026)){requests++;return workerUnavailable?reply({},503):reply(archive)}
    if(u===seasonWorkerUrl(1946)){requests++;return reply(old)}
    if([seasonWorkerUrl(1947),seasonWorkerUrl(2026,true),seasonUrl(1947),seasonUrl(2026,true)].includes(u)){requests++;return reply({},404)}
    if(u===seasonUrl(2026)){requests++;return reply(baseline)}
    if(u===seasonUrl(1946)){requests++;return reply(old)}
    if(r.request().resourceType()==='image')return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg>'});
    errors.push(u);return r.abort()
   });
   await p.goto(origin+'/nba-seasons.html');await p.locator('.season-game').first().waitFor();
   assert.match(await p.locator('#archive-source').innerText(),/Cloudflare 資料庫/);checks++;
   assert.match(await p.locator('#coverage').innerText(),/既有已保存資料 56 場/);checks++;
   await p.getByText('本批次已保存',{exact:false}).waitFor();checks++;
   assert.equal(await p.locator('.season-game').count(),50);checks++;assert.equal(await p.locator('#more').isVisible(),true);await p.locator('#more').click();assert.equal(await p.locator('.season-game').count(),55);checks++;
   // Simulate modern Worker failing after a successful read: the old GitHub
   // file is insufficient and must not replace the 56 validated matches.
   workerUnavailable=true;await p.clock.setFixedTime(new Date(Date.parse(now)+6000));await p.locator('#refresh').click();
   await p.getByText('保留上次有效資料',{exact:false}).waitFor();
   assert.match(await p.locator('#coverage').innerText(),/既有已保存資料 56 場/);checks++;
   workerUnavailable=false;
   await p.locator('#mode').selectOption('all');await p.locator('#state').selectOption('final');assert.equal(await p.locator('.season-game').count(),1);checks++;
   await p.locator('#team').selectOption('1');assert.equal(await p.locator('.season-game').count(),1);checks++;
   await p.locator('#state').selectOption('all');await p.locator('#team').selectOption('');
   await p.locator('#mode').selectOption('past');assert.equal(await p.locator('.season-game').count(),1);checks++;await p.locator('#mode').selectOption('recent');assert.equal(await p.locator('.season-game').count(),1);checks++;assert.match(await p.locator('.season-game').innerText(),/101/);checks++;
   await p.locator('#day').fill('2026-12-29');assert.equal(await p.locator('.season-game').count(),0);checks++;await p.locator('#reset').click();assert.equal(await p.locator('.season-game').count(),1);checks++;
   await p.goto(origin+'/nba-seasons.html?season=1946');await p.getByText('來源日期／時間未提供',{exact:false}).waitFor();assert.match(await p.locator('.season-game').innerText(),/舊隊名待校正/);checks++;
   await p.locator('.season-game summary').click();assert.match(await p.locator('.season-game').innerText(),/bdl-nba:100/);checks++;
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;
   await p.goto(origin+'/nba-seasons.html?season=1947');await p.getByText('此賽季尚未發布來源檔，不代表沒有賽事。').waitFor();assert.equal(await p.locator('.season-game').count(),0);checks++;
   assert.ok(requests>=7);assert.deepEqual(errors,[]);checks++;
   await p.goto(origin+'/index.html#basketball?date=2027-01-11&status=all');await p.locator('.match').first().waitFor();
   assert.equal(await p.locator('.match').count(),55);checks++;assert.equal(await p.locator('.nba-week a').count(),7);checks++;
   assert.match(await p.locator('.match').first().innerText(),/BALLDONTLIE/);checks++;
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;
   const href=await p.locator('.match').first().getAttribute('href');await p.locator('.match').first().click();await p.getByRole('heading',{name:'NBA 賽事詳情'}).waitFor();checks++;
   await p.reload();await p.getByRole('heading',{name:'NBA 賽事詳情'}).waitFor();assert.equal(new URL(p.url()).hash,href);checks++;
   await p.goto(origin+'/index.html#basketball?date=2027-01-12&status=all');await p.getByText('此日期尚無 NBA 同步資料',{exact:true}).waitFor();assert.equal(await p.locator('.match').count(),0);checks++;
   assert.deepEqual(errors,[]);checks++;
   await p.goto(origin+'/index.html#match/bdl-nba:100?date=1946-12-26');await p.getByRole('heading',{name:'NBA 賽事詳情'}).waitFor();
   assert.match(await p.locator('.detail').innerText(),/1946-12-26/);checks++;
   assert.match(await p.locator('.detail').innerText(),/來源日期／時間未提供/);checks++;
   assert.match(await p.locator('.back').getAttribute('href'),/date=1946-12-26/);checks++;
   assert.deepEqual(errors,[]);checks++;
  }finally{await context.close()}
 }
 console.log(JSON.stringify({mode:'local fixture only',checks,viewports:[320,390,768,1440]}));
}finally{await browser?.close();await new Promise(r=>server.close(r))}
