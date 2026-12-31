import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {LOL_NATIVE_URLS} from '../public/lol-native-feed.mjs';
import {lolSeriesSnapshot as snapshot} from '../public/lol-series-data.mjs';
const cfg=JSON.parse(await readFile('vercel.json','utf8')),headers=Object.fromEntries(cfg.headers[0].headers.map(h=>[h.key,h.value]));
const root=resolve('public'),server=createServer(async(req,res)=>{try{
 const pathname=new URL(req.url,'http://localhost').pathname,p=resolve(root,'.'+(pathname==='/'?'/index.html':pathname));assert.ok(p.startsWith(root+'/'));
 res.writeHead(200,{...headers,'Content-Type':{'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css'}[extname(p)]||'application/octet-stream'});res.end(await readFile(p));
}catch{res.writeHead(404);res.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
const origin='http://127.0.0.1:'+server.address().port;
const g=snapshot.matches.find(x=>x.status==='scheduled'&&x.bestOf===3);
assert.ok(g);const now=new Date(Date.parse(g.startUtc)+60000),modified=new Date(now.getTime()-30000).toUTCString(),id=g.id.split(':')[1];
const fixture={team_a:g.a,team_b:g.b,league:g.league,datetime_utc:g.startUtc,best_of:3,url:g.sourceUrl};
const result={team_a:g.a,team_b:g.b,league:g.league,url:'https://trixcity.lol/match/'+id+'-test-fixture-'+g.startUtc.slice(0,10),score:'1-0',live:true};
// Intercepted synthetic test response; no fake result is committed or sent to any external endpoint.
try{
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 for(const width of [320,390,1440]){
  const page=await browser.newPage({viewport:{width,height:900}}),hits=[],errors=[];page.on('pageerror',e=>errors.push(String(e)));
  await page.clock.setFixedTime(now);
  await page.route('https://**/*',r=>{
   const u=r.request().url();if(!Object.values(LOL_NATIVE_URLS).includes(u))return r.abort();
   hits.push(u);return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','last-modified':modified,'cache-control':'public,max-age=900','content-type':'application/json'},body:JSON.stringify({matches:[u===LOL_NATIVE_URLS.upcoming?fixture:result]})})
  });
  await page.goto(origin+'/lol-schedule.html?date='+g.date+'&league='+encodeURIComponent(g.league));
  await page.getByText('原生公開來源已讀取',{exact:false}).waitFor();
  await page.getByText('第 2 局待確認',{exact:false}).first().waitFor();
  assert.equal(hits.length,2);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.goto(origin+'/#home?sport=lol&date='+g.date+'&league='+encodeURIComponent(g.league)+'&status=all');
  await page.getByText('第 2 局待確認',{exact:false}).first().waitFor();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.equal(hits.length,4);
  // A real fixture ID, with intercepted live test response, must open only that exact detail.
  await page.locator('.sb-card[data-sport=lol] a[href*="'+encodeURIComponent(g.id)+'"]').first().click();
  await page.waitForURL(/match=/);
  await page.locator('#match-detail-body .lol-result-score').first().waitFor();
  await page.locator('#match-detail-body').getByText('第 2 局待確認',{exact:false}).waitFor();
  assert.equal(await page.locator('#match-detail-body article').count(),1);
  assert.equal(await page.locator('#series').isVisible(),false);
  assert.match(await page.locator('#match-detail-body').innerText(),/已完成局數/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.locator('#match-list-back').click();await page.waitForURL(url=>!url.searchParams.has('match'));
  await page.locator('#series-list .lol-detail-link').first().waitFor();
  assert.equal(await page.locator('#day').inputValue(),g.date);
  await page.goto(origin+'/lol-schedule.html?mode=saved&league=Worlds&match=trix%3A900269');
  await page.locator('#match-detail-body article').waitFor();
  assert.match(await page.locator('#match-detail-body .lol-result-score').innerText(),/1 : 3/);
  assert.match(await page.locator('#match-detail-body').innerText(),/最終勝隊\s*Bilibili Gaming/);
  assert.equal(await page.locator('#match-detail-body .lol-map-sequence span').count(),4);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  // Unknown IDs must never fall back to a different match.
  await page.goto(origin+'/lol-schedule.html?match=trix%3A999999999999');
  await page.getByText('目前未取得此場賽事資料',{exact:true}).waitFor();
  assert.equal(await page.locator('#match-detail-body article').count(),0);
  assert.deepEqual(errors,[]);
  console.log('PASS native source CORS/CSP, explicit uncertainty, shared board + LoL page, '+width+'px (intercepted test data)');await page.close();
 }
}finally{await browser?.close();server.close()}
