import assert from 'node:assert/strict';import {createServer} from 'node:http';import {readFile} from 'node:fs/promises';import {resolve,extname} from 'node:path';import {chromium} from 'playwright';
const expected=JSON.parse(await readFile('public/mlb-retrosheet-2026.json','utf8')).rows.length;const cfg=JSON.parse(await readFile('vercel.json','utf8'));const securityHeaders=Object.fromEntries(cfg.headers[0].headers.map(h=>[h.key,h.value]));
const root=resolve('public'),server=createServer(async(req,res)=>{try{const path=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);assert.ok(path.startsWith(root+'/'));res.writeHead(200,{...securityHeaders,'Content-Type':{'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json'}[extname(path)]??'application/octet-stream'});res.end(await readFile(path))}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 for(const width of [320,390,768,1024]){
  const page=await browser.newPage({viewport:{width,height:900}});await page.route('https://**/*',r=>r.abort());
  await page.goto('http://127.0.0.1:'+server.address().port+'/mlb-history.html');
  await page.locator('#games details').first().waitFor();assert.equal(await page.locator('#games details').count(),30);
  assert.match(await page.locator('#coverage').innerText(),/當地日期/);assert.match(await page.locator('#coverage').innerText(),new RegExp('全季已收錄 '+expected+' 場'));
  await page.locator('#more').click();assert.equal(await page.locator('#games details').count(),60);
  await page.locator('#team').selectOption('LAD');assert.match(await page.locator('#coverage').innerText(),/本範圍/);
  await page.locator('#games details summary').first().click();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.close();console.log('PASS actual Retrosheet archive mobile, filtering, pagination, details '+width+'px')
 }
}finally{await browser?.close();server.close()}
