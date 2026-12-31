// Isolated browser validation of the actual existing source data and new filters;
// external logos and providers are blocked; no real provider requests.
import {chromium} from 'playwright';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {footballDisplayGames} from '../public/football-snapshot.mjs';
import {footballWindow} from '../public/football-display-core.mjs';
import {taipeiDate} from '../public/contract.mjs';
const origin='http://127.0.0.1:18767',port='18767',today=taipeiDate(),{start,end}=footballWindow(today);
const server=spawn('python3',['-m','http.server',port,'--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch(origin+'/football-schedule.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 for(const width of [320,390,768,1440]){
  const p=await browser.newPage({viewport:{width,height:900}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await p.goto(origin+'/football-schedule.html?mode=recent');
  const historical=footballDisplayGames.filter(m=>m.date>=start&&m.date<today),future=footballDisplayGames.filter(m=>m.date>=today&&m.date<=end);
  await p.locator('#coverage').waitFor();
  await p.waitForFunction(()=>document.getElementById('coverage').textContent.length>10);
  assert.ok((await p.locator('#coverage').innerText()).includes(historical.length+' 場賽程'));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  await p.locator('#league').selectOption('英超');
  assert.equal(await p.locator('.season-game').count(),Math.min(50,historical.filter(m=>m.league==='英超').length));
  await p.locator('#status').selectOption('final');
  assert.equal(await p.locator('.season-game').count(),Math.min(50,historical.filter(m=>m.league==='英超'&&m.homeScore!==null).length));
  await p.locator('#period').selectOption('future');await p.locator('#reset').click();
  assert.ok((await p.locator('#coverage').innerText()).includes(future.length+' 場賽程'));
  if(future.length>50){await p.locator('#more').click();assert.equal(await p.locator('.season-game').count(),Math.min(100,future.length))}
  if(future.length){await p.locator('.season-game summary').first().click();await p.locator('.season-game[open] a').first().click();await p.locator('.team-detail-marks').waitFor();}
  assert.deepEqual(errors,[]);console.log('FOOTBALL_WINDOW_UI_OK',width);await p.close();
 }
}finally{await browser?.close();server.kill()}
