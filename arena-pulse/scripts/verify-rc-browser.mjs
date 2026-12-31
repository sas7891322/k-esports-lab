// Optional development-only browser audit. Requires an already installed Playwright + Chromium.
// No dependency or provider installation; only localhost fixture traffic.
import {createServer} from 'node:http';
import {readFile,stat,readdir} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url),{chromium}=require('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url)),cfg=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
const header=Object.fromEntries(cfg.headers[0].headers.map(x=>[x.key,x.value]));
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{try{
 const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname),p=resolve(root,'.'+(path==='/'?'/index.html':path));
 if(!p.startsWith(root.endsWith(sep)?root:root+sep)||!(await stat(p)).isFile())throw Error('not found');
 res.writeHead(200,{...header,'Content-Type':mime[extname(p)]??'application/octet-stream'});res.end(await readFile(p));
 }catch{res.writeHead(404,header);res.end('Not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const staticPages=(await readdir(root)).filter(x=>x.endsWith('.html')).sort().map(x=>'/'+x);
const routes=['home','basketball?date=2026-12-26&status=all','baseball','football','lol','analysis','performance','sources','baseball-analysis','baseball-performance','football-analysis','football-performance','lol-analysis','lol-performance'].map(x=>'/#'+x);
let browser;const failures=[],checked=[],details=[];
const record=(label,ok,info='')=>{checked.push(label);if(!ok)failures.push({label,info});};
try{
 const executablePath=process.env.CHROMIUM_PATH||(existsSync(chromium.executablePath())?chromium.executablePath():'/usr/bin/chromium');
 browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({timezoneId:'Asia/Taipei',locale:'zh-TW',viewport:{width:390,height:844}});
 const page=await context.newPage();let errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('favicon'))errors.push(m.text())});
 await context.route('**/*',r=>{if(r.request().url().startsWith(origin+'/'))return r.continue();errors.push('external request: '+r.request().url());return r.abort()});
 async function visit(path,width){
  errors=[];await page.setViewportSize({width,height:width<600?844:900});
  const res=await page.goto(origin+path,{waitUntil:'load'});await page.locator('main h1').first().waitFor({timeout:5000});if(res&&res.status()!==200)errors.push('HTTP '+res.status());
  const info=await page.evaluate(()=>{const drift=document.documentElement.scrollWidth-innerWidth;return {title:document.title,heading:document.querySelector('main h1')?.textContent,drift,overflow:drift>1?[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+2&&r.width>0}).slice(0,5).map(e=>e.tagName+'.'+e.className):[]};});
  record(width+' '+path,info.drift<=1&&!errors.length&&!/找不到頁面/.test(info.heading??''),JSON.stringify({info,errors}));
 }
 // Set a real demo identity through the fixture UI, never inject storage.
 await page.goto(origin+'/account.html');await page.locator('#scenario').selectOption('admin');await page.locator('#apply-scenario').click();
 for(const width of [320,390,768,1440]){
  for(const path of [...routes,...staticPages])await visit(path,width);
  for(const sport of ['basketball?date=2026-12-26&status=all','baseball','football','lol']){
   await page.goto(origin+'/#'+sport);const link=page.locator('a.match').first();
   if(await link.count()){const href=await link.getAttribute('href');await visit('/'+href,width);details.push(width+' '+href);}
   else record(width+' match detail '+sport,false,'no visible matches');
  }
 }
 // Navigation coverage, source consistency and representative interaction.
 await page.goto(origin+'/#analysis');record('all three non-NBA analysis links',await page.locator('a[href="#football-analysis"]').count()>0&&await page.locator('a[href="#baseball-analysis"]').count()>0&&await page.locator('a[href="#lol-analysis"]').count()>0);
 await page.goto(origin+'/#performance');record('all three non-NBA performance links',await page.locator('a[href="#football-performance"]').count()>0&&await page.locator('a[href="#baseball-performance"]').count()>0&&await page.locator('a[href="#lol-performance"]').count()>0);
 await page.goto(origin+'/operations.html');await page.locator('#backup-example').click();record('admin read-only backup preview',await page.locator('#restore-plan article').count()===4);
 await page.goto(origin+'/members.html');await page.locator('#member-search').fill('DEMO-M002');record('member exact search',await page.locator('#member-list button').count()===1);
 await page.goto(origin+'/account.html');await page.locator('#scenario').selectOption('active');await page.locator('#apply-scenario').click();await page.goto(origin+'/admin.html');record('subscriber denied staff view',await page.locator('#admin-denied').isVisible()&&!(await page.locator('#admin-content').isVisible()));await page.goto(origin+'/operations.html');record('subscriber denied operations',await page.locator('#operations-denied').isVisible());
 await page.goto(origin+'/account.html');await page.locator('#reset-scenario').click();await page.goto(origin+'/members.html');record('guest denied member management',await page.locator('#management-denied').isVisible());
 if(process.env.RC_SCREENSHOT_DIR){
  await page.setViewportSize({width:390,height:844});await page.goto(origin+'/#home');await page.screenshot({path:process.env.RC_SCREENSHOT_DIR+'/home-mobile.png'});
  await page.setViewportSize({width:1440,height:900});await page.goto(origin+'/#football');await page.screenshot({path:process.env.RC_SCREENSHOT_DIR+'/football-desktop.png'});
 }
 console.log(JSON.stringify({total:checked.length,passed:checked.length-failures.length,failures,staticPages:staticPages.length,publicRoutes:routes.length,detailChecks:details.length,viewports:[320,390,768,1440]},null,2));
 assert.equal(failures.length,0,'browser RC checks failed');
}finally{await browser?.close();await new Promise(r=>server.close(r))}
