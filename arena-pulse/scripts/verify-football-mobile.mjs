// Browser test of isolated fixture packets, not live-match evidence.
import {createRequire} from 'node:module';
import {spawn} from 'node:child_process';
import assert from 'node:assert/strict';
import {footballDisplayById} from '../public/football-snapshot.mjs';
import {sportScoreEvidence} from '../public/football-sportscore.mjs';
import {secondaryFromRow} from '../public/football-integrity.mjs';
import {FOOTBALL_WORKER,footballScope} from '../public/football-worker-feed.mjs';
import {footballRoute} from '../public/football-core.mjs';
import {baselineManifest} from '../core/openfootball-parser.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const origin='http://127.0.0.1:18769',today='2026-12-27',now=Date.parse('2026-12-27T10:00:00Z'),stamp=new Date(now).toISOString();
const m=footballDisplayById('of-2026-27-en-HUL-LIV');
const row={competition_slug:'english-premier-league',home_slug:'hull-city',away_slug:'liverpool',time:new Date(m.startAt).toISOString(),url:'/football/match/test/abc123def456/',status:'finished',status_text:'Finished',home_score:1,away_score:1};
const record=sportScoreEvidence(m,{sport:'football',team:{slug:'hull-city'},matches:[row]},now).candidate;
const second=secondaryFromRow([m.id,m.league,m.round,m.sourceDate,m.sourceTime,m.date,m.time,m.homeId,m.awayId,null,null,'result-missing'],stamp,baselineManifest.commit);
const liga={key:'pl',id:m.id,league:m.league,homeId:m.homeId,awayId:m.awayId,providerId:86694,providerHomeId:8791,providerAwayId:370,round:m.round,startAt:record.startAt,date:record.date,time:record.time,status:'final',homeScore:1,awayScore:1,observedAt:stamp,revision:null};
assert.ok(record&&second);
const server=spawn('python3',['-m','http.server','18769','--bind','127.0.0.1','--directory','public'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<30;i++){try{if((await fetch(origin+'/index.html')).ok)break}catch{}await new Promise(r=>setTimeout(r,100));}
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,headless:true,args:['--no-sandbox']});
 for(const width of [320,375,390,430,768,1440]){
  const p=await browser.newPage({viewport:{width,height:900}}),errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.clock.setFixedTime(now);
  await p.route('**/*',async route=>{
   const url=route.request().url();
   if(url.startsWith(origin+'/'))return route.continue();
   if(url.startsWith(FOOTBALL_WORKER+'/')){
    const scope=new URL(url).pathname.split('/').at(-1).replace('.json',''),range=footballScope(scope,today);
    if(!range)return route.abort();
    const includes=m.date>=range.from&&m.date<=range.to;
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({schema:'arena-football-board-v1',source:'SportScore',scope,...range,generatedAt:stamp,lastPollAt:stamp,callsToday:1,savedFinals:1,state:'ok',records:includes?[record]:[],secondary:includes?[second]:[],openliga:includes?[liga]:[],openligaStatus:{pl:{checkedAt:stamp,state:'ok'}},holds:[],secondaryCheckedAt:stamp,secondaryState:'ok'})});
   }
   return route.abort();
  });
  await p.goto(origin+'/'+footballRoute(today,'all','all'));
  await p.locator('#football-league').waitFor();
  await p.locator('#football-league').selectOption('英超');
  await p.locator('button[data-filter="final"]').click();
  const match=p.locator('a.match[href*="'+m.id+'"]');
  await match.locator('.football-integrity').filter({hasText:'雙來源比分一致'}).waitFor();
  assert.equal(await p.locator('#date').inputValue(),today);
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),'horizontal overflow '+width);
  assert.ok(await p.evaluate(()=>!!(document.querySelector('.match[data-football]').compareDocumentPosition(document.querySelector('.football-team-directories'))&Node.DOCUMENT_POSITION_FOLLOWING)));
  if(width<=430)for(const selector of ['#date','#football-league','button[data-act="prev"]','button[data-act="next"]','button[data-act="today"]'])assert.ok((await p.locator(selector).boundingBox()).height>=43.5,selector+' touch target '+width);
  await p.locator('button[data-act="prev"]').click();
  assert.equal(await p.locator('#date').inputValue(),'2026-12-26');
  await p.locator('button[data-act="next"]').click();
  assert.equal(await p.locator('#date').inputValue(),today);
  await match.click();
  await p.locator('.football-integrity-detail').getByText('雙來源比分一致').waitFor();
  await p.locator('.football-evidence').getByText('OpenLigaDB',{exact:true}).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),'detail overflow '+width);
  await p.goto(origin+'/football-schedule.html?mode=future');
  await p.locator('#league').selectOption('英超');
  await p.locator('#status').selectOption('final');
  await p.locator('.season-game[data-match-id="'+m.id+'"] .football-integrity').filter({hasText:'雙來源比分一致'}).waitFor();
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),'window overflow '+width);
  await p.locator('#period').selectOption('recent');
  await p.locator('#reset').click();
  assert.equal(await p.locator('#league').inputValue(),'all');
  assert.deepEqual(errors,[]);console.log('FOOTBALL_MOBILE_UI_OK',width);await p.close();
 }
}finally{await browser?.close();server.kill()}
