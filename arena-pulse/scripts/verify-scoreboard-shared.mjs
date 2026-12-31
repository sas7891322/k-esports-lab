import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
const cfg=JSON.parse(await readFile('vercel.json','utf8')),headers=Object.fromEntries(cfg.headers[0].headers.map(x=>[x.key,x.value]));
const root=resolve('public'),server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+(new URL(req.url,'http://localhost').pathname==='/'?'/index.html':new URL(req.url,'http://localhost').pathname));assert.ok(path.startsWith(root+'/'));res.writeHead(200,{...headers,'Content-Type':{'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css'}[extname(path)]??'application/octet-stream'});res.end(await readFile(path))}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 for(const width of [320,375,390,768,1024,1440]){
  const page=await browser.newPage({viewport:{width,height:900}});const errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.route('https://**/*',r=>r.abort()); // Real saved source records, offline provider outage; no upstream load.
  await page.clock.setFixedTime(new Date('2026-12-27T13:20:00Z'));
  const check=async()=>{await page.waitForFunction(()=>Array.from(document.querySelectorAll('.sb-logo img')).every(img=>{const style=getComputedStyle(img),slot=getComputedStyle(img.closest('.sb-logo'));return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.borderRadius==='0px'&&slot.backgroundColor==='rgba(0, 0, 0, 0)'}),null,{timeout:5000}).catch(async error=>{const styles=await page.locator('.sb-logo img').evaluateAll(images=>images.map(img=>({img:getComputedStyle(img).backgroundColor,radius:getComputedStyle(img).borderRadius,slot:getComputedStyle(img.closest('.sb-logo')).backgroundColor})));throw Error('transparent logo canvas at '+width+' '+JSON.stringify(styles),{cause:error})});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+width);assert.ok(await page.locator('.sb-layout').evaluateAll(cards=>cards.every(c=>{const [l,m,r]=c.children,b=m.querySelector('.sb-score'),t=m.querySelector('.sb-clock'),p=m.querySelector('.sb-progress');return l.getBoundingClientRect().right<=m.getBoundingClientRect().left+1&&m.getBoundingClientRect().right<=r.getBoundingClientRect().left+1&&b.getBoundingClientRect().bottom<=t.getBoundingClientRect().top+1&&t.getBoundingClientRect().bottom<=p.getBoundingClientRect().top+1&&parseFloat(getComputedStyle(b).fontSize)>parseFloat(getComputedStyle(t).fontSize)})),'score hierarchy at '+width)};
  await page.goto(origin+'/#home?sport=all&date=2026-12-26&league=all&status=all');
  await page.locator('.sb-card[data-sport=basketball]').first().waitFor();assert.equal(await page.locator('.sb-group').count(),4);await check();
  assert.equal(await page.locator('.sb-filters a').count(),4);
  await page.locator('.sb-more-filters summary').click();assert.ok(await page.locator('.sb-pending').isVisible());await page.locator('.sb-more-filters summary').click();
  const info=page.locator('.sb-card-info').first();assert.equal(await info.locator('.sb-source').isVisible(),false);
  await info.locator('summary').click();assert.ok(await info.locator('.sb-source').isVisible());assert.match(await info.locator('.sb-source').innerText(),/BALLDONTLIE/);
  await info.locator('summary').click();
  if(width<=800){
   assert.equal(await page.locator('#nav').isVisible(),false);assert.equal(await page.locator('.beta').isVisible(),false);
   assert.ok(await page.locator('.member-entry').isVisible());
   await page.locator('.mobile-menu summary').click();assert.ok(await page.locator('#mobile-nav a[href="/analysts.html"]').first().isVisible());assert.ok(await page.locator('#mobile-nav a[href="/analysts.html?view=rank"]').isVisible());
   await page.locator('.mobile-menu summary').click();
   assert.ok(await page.locator('.sb-options').evaluate(el=>el.querySelector('.sb-filters').getBoundingClientRect().top===el.querySelector('.sb-more-filters').getBoundingClientRect().top));
   assert.ok(await page.locator('.sb-card').first().evaluate(el=>el.getBoundingClientRect().top<480),'first card above 480px');
  }
  await page.locator('.sb-sports a').filter({hasText:'NBA 籃球'}).click();await page.waitForURL(/sport=basketball/);await page.locator('.sb-sports a[aria-current=page]').filter({hasText:'NBA 籃球'}).waitFor();assert.equal(await page.locator('#sb-date').inputValue(),'2026-12-26');await page.locator('.sb-card').first().waitFor();await check();
  assert.equal(await page.locator('.sb-card[data-sport=basketball]').count(),5);assert.ok(await page.locator('.sb-card[data-sport=basketball] .sb-logo img').count()>0,'NBA official image slots present');
  await page.locator('.sb-card a').first().click();await page.locator('.detail').waitFor();await page.locator('a.back').first().click();await page.locator('.sb-card').first().waitFor();assert.equal(await page.locator('#sb-date').inputValue(),'2026-12-26');
  await page.locator('.sb-sports a').filter({hasText:'足球'}).click();await page.waitForURL(/sport=football/);await page.locator('.sb-sports a[aria-current=page]').filter({hasText:'足球'}).waitFor();assert.equal(await page.locator('#sb-date').inputValue(),'2026-12-26');await page.locator('#sb-date').fill('2026-08-22');await page.waitForURL(/sport=football&date=2026-08-22/);await page.locator('.sb-card[data-sport=football]').first().waitFor();await check();
  await page.locator('.sb-sports a').filter({hasText:'棒球'}).click();await page.waitForURL(/sport=baseball/);await page.locator('.sb-sports a[aria-current=page]').filter({hasText:'棒球'}).waitFor();await page.locator('#sb-date').fill('2026-10-17');await page.waitForURL(/sport=baseball&date=2026-10-17/);await page.locator('#sb-date[value="2026-10-17"]').waitFor();await page.locator('.sb-more-filters summary').click();await page.locator('#sb-league').selectOption('CPBL');await page.waitForURL(/league=CPBL/);await page.locator('.sb-card[data-sport=baseball]').first().waitFor();await check();
  await page.locator('.sb-card a').first().click();await page.locator('#games details[open]').first().waitFor();assert.equal(await page.locator('#day').inputValue(),'2026-10-17');await page.locator('a[data-scoreboard-back]').first().click();await page.locator('.sb-card').first().waitFor();assert.equal(await page.locator('#sb-date').inputValue(),'2026-10-17');
  await page.locator('.sb-sports a').filter({hasText:'英雄聯盟'}).click();await page.waitForURL(/sport=lol/);await page.locator('.sb-sports a[aria-current=page]').filter({hasText:'英雄聯盟'}).waitFor();await page.locator('#sb-date').fill('2027-01-16');await page.waitForURL(/sport=lol&date=2027-01-16/);await page.locator('.sb-card[data-sport=lol]').first().waitFor();assert.match(await page.locator('.sb-card .sb-score').first().innerText(),/—\s*:\s*—/);if(!await page.locator('.sb-lol-next').evaluate(el=>el.open))await page.locator('.sb-lol-next summary').click();assert.match(await page.locator('.lol-upcoming-days').innerText(),/已收錄的未來比賽日/);assert.equal(await page.locator('.lol-upcoming-days a[aria-current=date]').count(),1);await page.locator('.sb-group-info summary').click();assert.match(await page.locator('.sb-group-source').innerText(),/站內每 15 分鐘檢查發布資料/);await check();
  await page.locator('a[aria-label="後一天"]').click();await page.waitForURL(/date=2027-01-17/);await page.goBack();await page.waitForURL(/date=2027-01-16/);await page.locator('#sb-date[value="2027-01-16"]').waitFor();assert.equal(await page.locator('#sb-date').inputValue(),'2027-01-16');
  await page.reload();await page.locator('.sb-card[data-sport=lol]').first().waitFor();await check();
  const dest=await page.locator('.sb-card[data-sport=lol] a').first().getAttribute('href');assert.match(dest,/match=/);
  await page.locator('.sb-card[data-sport=lol] a').first().click();await page.locator('#match-detail-body article').waitFor();
  assert.equal(await page.locator('#match-detail-body article').count(),1);
  assert.match(await page.locator('#match-detail-body').innerText(),/預定開賽時間/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('a[data-scoreboard-back]').first().click();await page.locator('.sb-card[data-sport=lol]').first().waitFor();
  assert.equal(await page.locator('#sb-date').inputValue(),'2027-01-16');
  // Returning from a detail intentionally keeps that match's league; explicitly switch to Worlds.
  await page.locator('.sb-more-filters summary').click();await page.locator('#sb-league').selectOption('Worlds');await page.waitForURL(/league=Worlds/);
  await page.locator('#sb-league option[value="Worlds"]:checked').waitFor({state:'attached'});
  await page.locator('#sb-date').fill('2026-11-04');await page.waitForURL(/date=2026-11-04/);
  const history=page.locator('.sb-card[data-game="trix:900263"]');
  await history.waitFor();await history.locator('.sb-card-info summary').click();assert.match(await history.locator('.sb-foot').innerText(),/單局資料核對日期/);await history.locator('.sb-card-info summary').click();await check();
  await history.locator('a').click();await page.locator('#match-detail-body article').waitFor();
  assert.match(await page.locator('#match-detail-body').innerText(),/2026-11-04（台灣，單局資料核對）/);
  await page.locator('a[data-scoreboard-back]').first().click();await history.waitFor();
  assert.equal(await page.locator('#sb-date').inputValue(),'2026-11-04');
  assert.deepEqual(errors,[]);console.log('PASS shared true-source scoreboard, date/sport/league state, detail return, reload and no overflow '+width+'px');await page.close();
 }
}finally{await browser?.close();server.close()}
