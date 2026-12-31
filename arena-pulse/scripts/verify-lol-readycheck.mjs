import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('public'),cfg=JSON.parse(await readFile('vercel.json','utf8'));
const local=createServer(async(req,res)=>{
 try{
 const pathname=new URL(req.url,'http://localhost').pathname,p=resolve(root,'.'+pathname);
 assert.ok(p.startsWith(root+'/'));
 const h=cfg.headers.find(h=>new RegExp('^'+h.source+'$').test(pathname));
 res.writeHead(200,{...Object.fromEntries(h.headers.map(x=>[x.key,x.value])),'Content-Type':{'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css'}[extname(p)]||'application/octet-stream'});
 res.end(await readFile(p));
 }catch{res.writeHead(404);res.end()}
});
await new Promise(r=>local.listen(0,'127.0.0.1',r));
let browser;
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',args:['--no-sandbox']});
 for(const width of [320,375,390,768,1024,1440]){
 const page=await browser.newPage({viewport:{width,height:900}});
 const requests=[];await page.route('https://**/*',async r=>{requests.push(r.request().url());await r.abort()});
 const base='http://127.0.0.1:'+local.address().port;
 const result=await page.goto(base+'/lol-live.html?league=LCK');
 assert.match(result.headers()['content-security-policy'],/frame-src https:\/\/rdycheck\.gg\/embed/);
 assert.equal(await page.locator('#watch-league').inputValue(),'LCK');assert.equal(await page.locator('iframe').count(),0);
 assert.equal(requests.filter(x=>x.includes('rdycheck.gg')).length,0);
 await Promise.all([page.waitForRequest('https://rdycheck.gg/embed/league-of-legends/league/lck-champions-korea'),page.locator('#watch-load').click()]);
 assert.equal(await page.locator('iframe').getAttribute('src'),'https://rdycheck.gg/embed/league-of-legends/league/lck-champions-korea');
 assert.ok(requests.includes('https://rdycheck.gg/embed/league-of-legends/league/lck-champions-korea'),'CSP must allow official widget frame');
 assert.equal(await page.locator('iframe').getAttribute('sandbox'),'allow-scripts allow-same-origin');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'width '+width);
 await page.locator('#watch-league').selectOption('LEC');assert.equal(await page.locator('iframe').count(),0);
 await page.locator('#watch-load').click();assert.equal(await page.locator('iframe').getAttribute('src'),'https://rdycheck.gg/embed/league-of-legends/league/lec');
 const schedule=await page.goto(base+'/lol-schedule.html?league=LCP');
 assert.doesNotMatch(schedule.headers()['content-security-policy'],/rdycheck/);
 assert.equal(await page.locator('#watch-entry').getAttribute('href'),'/lol-live.html?league=LCP');
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.close();console.log('PASS opt-in frame request, strict route CSP, selector, link, no horizontal overflow at '+width+'px (third-party requests intercepted)');
 }
}finally{await browser?.close();local.close()}
