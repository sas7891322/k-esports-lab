import {LOL_NATIVE_URLS} from '../public/lol-native-feed.mjs';
import {research} from '../public/football-live-feasibility-core.mjs';
import {MLB_FEED_URL,MLB_DAY_URL,MLB_MONTH_URL} from '../public/baseball-live-core.mjs';
import {NBA_RAPID_FEED_URL} from '../public/nba-live-config.mjs';
import {SEASON_ROOT,seasonWorkerUrl,ARCHIVE_HEALTH_URL} from '../public/nba-season-core.mjs';
import {createFeed,NBA_FEED_URL} from '../public/nba-feed-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
// Local responsive UI test: uses installed Chromium/Playwright only; never contacts logo hosts.
// Synthetic geometric SVG is a fixture for load/error behavior, not an official logo.
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {teamIdentities,directoryTeamVisual} from '../public/team-identity.mjs';
import {footballLogoSprite} from '../public/football-direct-logo-sources.mjs';
import {nbaSnapshotDates,selectMatches} from '../public/model.mjs';
import {selectPreview} from '../public/openfootball-preview-core.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=fileURLToPath(new URL('../public/',import.meta.url)),cfg=JSON.parse(await readFile(new URL('../vercel.json',import.meta.url),'utf8'));
const headers=Object.fromEntries(cfg.headers[0].headers.map(x=>[x.key,x.value]));
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.txt':'text/plain; charset=utf-8'};
const server=createServer(async(req,res)=>{try{
 const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname),p=resolve(root,'.'+(path==='/'?'/index.html':path));
 if(!p.startsWith(root.endsWith(sep)?root:root+sep)||!(await stat(p)).isFile())throw Error('not found');
 res.writeHead(200,{...headers,'Content-Type':mime[extname(p)]??'application/octet-stream'});res.end(await readFile(p));
 }catch{res.writeHead(404,headers);res.end('Not found')}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
const valid=new Set(teamIdentities.map(t=>t.visual.src));
const workerRoot=seasonWorkerUrl(1946).replace(/1946\.json$/,'');
const isSeasonRead=u=>[SEASON_ROOT,workerRoot].some(root=>u.startsWith(root)&&/^(?:upcoming-)?(?:19[4-9]\d|20\d\d)\.json$/.test(u.slice(root.length)));
const baselineFeedBody=JSON.stringify(createFeed(nbaAutoHistory));
let feedRequests=0,feedError=false;
const fail=new Set();const failures=[],checks=[];
function check(name,ok,detail){checks.push(name);if(!ok)failures.push({name,detail})}
const fixture=(w,h)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="'+w+'" height="'+h+'" fill="#67768a"/></svg>';
let browser,context;
try{
 const executablePath=process.env.CHROMIUM_PATH||(existsSync(chromium.executablePath())?chromium.executablePath():'/usr/bin/chromium');
 browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox']});
 // Isolated contexts avoid cross-viewport cache/route races and huge logo-directory
 // requests competing with this small JSON fetch. All scores below are synthetic fixture-only.
 const liveHistory=structuredClone(nbaAutoHistory),liveStamp='2026-12-26T19:00:00.000Z';
 for(const snap of liveHistory){snap.syncedAt=liveStamp;for(const item of snap.events)item.updatedAt=liveStamp}
 const sample=liveHistory.find(s=>s.date==='2026-12-27').events[0];
 Object.assign(sample,{status:'live',homeScore:61,awayScore:56,stage:'第 3 節 · 02:30'});
 const liveFixture=JSON.stringify(createFeed(liveHistory));
 for(const width of [320,390,768,1440]){
  const isolated=await browser.newContext({timezoneId:'Asia/Taipei',locale:'zh-TW',viewport:{width,height:844}});
  try{
   const p=await isolated.newPage();let calls=0,failed=false;
   await p.clock.setFixedTime(new Date('2026-12-26T19:00:30Z'));
   await isolated.route('**/*',async r=>{
    const u=r.request().url();if(u.startsWith(origin+'/'))return r.continue();
    if(u===NBA_RAPID_FEED_URL||u===NBA_FEED_URL){
     const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'*','cache-control':'no-store','content-type':'application/json'};
     if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});
     if(u===NBA_RAPID_FEED_URL)calls++;return r.fulfill({status:failed?503:200,headers,body:liveFixture});
    }
    if(u===NBA_RAPID_FEED_URL.replace('nba-scores.json','nba-clock-status.json'))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify({schema:'arena-pulse-nba-clock-health-v1',source:'BALLDONTLIE Games',observedAt:'2026-12-26T14:00:00.000Z',live:0,withClock:0,counts:{colon:0,periodClock:0,decimalSeconds:0,duration:0,missing:0,blank:0,invalidFormat:0,outOfRange:0,invalidPeriod:0,halftime:0},invalidShapes:{numericValue:0,otherType:0,integerString:0,periodOnly:0,explicitClockText:0,colonLike:0,durationLike:0,sentinel:0,otherString:0}})});
  if(u.startsWith('https://arena-pulse-football-live.sas7891322.workers.dev/'))return r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});
  if(u===MLB_FEED_URL||u.startsWith(MLB_DAY_URL)||u.startsWith(MLB_MONTH_URL))return r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});
  // These exact two new read-only endpoints are allowed by the real CSP. Simulate outage without contacting them.
  if(Object.values(LOL_NATIVE_URLS).includes(u)&&r.request().method()==='GET')return r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});
  if(isSeasonRead(u)||u===ARCHIVE_HEALTH_URL)return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:'{}'});
    if(r.request().resourceType()==='image')return r.fulfill({status:200,contentType:'image/svg+xml',body:fixture(64,64)});
    return r.abort();
   });
   await p.goto(origin+'/?check=live-d-'+width+'#basketball?date=2026-12-27&status=all');
   await p.locator('#nba-feed-status').waitFor();
   await p.waitForFunction(()=>/快速比分已讀取|快速來源暫未更新|保留最後有效資料/.test(document.querySelector('#nba-feed-status')?.textContent??''),{},{timeout:15000}).catch(()=>{});
   const state=await p.locator('#nba-feed-status').innerText(),card=p.locator('a.match[href="#match/'+sample.id+'"]');
   check(width+' public feed successfully fetched and allowed by CSP',calls===1&&state.includes('快速比分已讀取'),{state,calls,visibility:await p.evaluate(()=>document.visibilityState)});
   check(width+' mock live scores and quarter in main board', (await card.locator('.match-score').allTextContents()).join(',')==='61,56'&&(await card.locator('.nba-game-clock .clock-label').innerText()).includes('第 3 節')&&(await card.locator('.nba-game-clock .clock-value').innerText())==='02:30'&&(await card.innerText()).includes('同步時進行中'),await card.innerText());
   check(width+' NBA board score > clock > period hierarchy',await card.evaluate(el=>{const score=el.querySelectorAll('.match-score'),clock=el.querySelector('.clock-value'),period=el.querySelector('.clock-label'),size=n=>parseFloat(getComputedStyle(n).fontSize);return [...score].every(n=>n.getBoundingClientRect().bottom<=clock.getBoundingClientRect().top&&size(n)>size(clock))&&clock.getBoundingClientRect().bottom<=period.getBoundingClientRect().top&&size(clock)>size(period)&&document.documentElement.scrollWidth<=innerWidth+1}));
   check(width+' NBA score centered between team logos',await card.locator('.nba-scoreboard').evaluate(el=>{const [home,center,away]=el.children;const l=home.getBoundingClientRect(),c=center.getBoundingClientRect(),r=away.getBoundingClientRect(),line=center.querySelector('.nba-score-line').getBoundingClientRect(),clock=center.querySelector('.nba-game-clock').getBoundingClientRect();return l.right<=c.left&&c.right<=r.left&&Math.abs((line.left+line.right)-(clock.left+clock.right))<=2&&line.bottom<=clock.top&&Math.abs((l.left+r.right)-(c.left+c.right))<=2}));
   await card.click();await p.locator('.detail-score').first().waitFor();
   check(width+' mock live detail and fetch status',(await p.locator('.detail-score').allTextContents()).join(',')==='61,56'&&(await p.locator('.clock-detail .clock-label').innerText()).includes('第 3 節')&&(await p.locator('.clock-detail .clock-value').innerText())==='02:30'&&(await p.locator('#nba-feed-status').innerText()).includes('快速比分已讀取'));
   check(width+' NBA detail score > clock > period hierarchy',await p.locator('.detail[data-nba]').evaluate(el=>{const score=el.querySelectorAll('.detail-score'),clock=el.querySelector('.clock-value'),period=el.querySelector('.clock-label'),size=n=>parseFloat(getComputedStyle(n).fontSize);return [...score].every(n=>n.getBoundingClientRect().bottom<=clock.getBoundingClientRect().top&&size(n)>size(clock))&&clock.getBoundingClientRect().bottom<=period.getBoundingClientRect().top&&size(clock)>size(period)&&document.documentElement.scrollWidth<=innerWidth+1}));
   await p.clock.setFixedTime(new Date('2026-12-26T19:20:00Z'));
   await p.goto(origin+'/?check=stale-d-'+width+'#basketball?date=2026-12-27&status=all');
   await p.waitForFunction(()=>/快速比分已讀取|快速來源暫未更新|保留最後有效資料/.test(document.querySelector('#nba-feed-status')?.textContent??''),{},{timeout:15000}).catch(()=>{});
   const stale=p.locator('a.match[href="#match/'+sample.id+'"]');
   check(width+' mock stale live remains visible with pending label',(await stale.locator('.match-score').allTextContents()).join(',')==='61,56'&&(await stale.innerText()).includes('待更新（同步時進行中）')&&(await stale.locator('.nba-game-clock.stale .clock-freshness').innerText()).includes('上次取樣'));
  }finally{await isolated.close()}
 }
 context=await browser.newContext({timezoneId:'Asia/Taipei',locale:'zh-TW',viewport:{width:390,height:844}});
 const page=await context.newPage(),errors=[],unknown=[];
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async r=>{const u=r.request().url();if(u.startsWith(origin+'/'))return r.continue();
  if(u===NBA_RAPID_FEED_URL||u===NBA_FEED_URL){const headers={'access-control-allow-origin':'*','access-control-allow-methods':'GET, OPTIONS','access-control-allow-headers':'*','cache-control':'no-store','content-type':'application/json'};if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers});feedRequests++;return r.fulfill({status:feedError?503:200,headers,body:baselineFeedBody})}
  if(u===NBA_RAPID_FEED_URL.replace('nba-scores.json','nba-clock-status.json'))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:JSON.stringify({schema:'arena-pulse-nba-clock-health-v1',source:'BALLDONTLIE Games',observedAt:'2026-12-26T14:00:00.000Z',live:0,withClock:0,counts:{colon:0,periodClock:0,decimalSeconds:0,duration:0,missing:0,blank:0,invalidFormat:0,outOfRange:0,invalidPeriod:0,halftime:0},invalidShapes:{numericValue:0,otherType:0,integerString:0,periodOnly:0,explicitClockText:0,colonLike:0,durationLike:0,sentinel:0,otherString:0}})});
  if(u.startsWith('https://arena-pulse-football-live.sas7891322.workers.dev/'))return r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});
  if(u===MLB_FEED_URL||u.startsWith(MLB_DAY_URL)||u.startsWith(MLB_MONTH_URL))return r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});
  // These exact two new read-only endpoints are allowed by the real CSP. Simulate outage without contacting them.
  if(Object.values(LOL_NATIVE_URLS).includes(u)&&r.request().method()==='GET')return r.fulfill({status:503,headers:{'access-control-allow-origin':'*','content-type':'application/json'},body:'{}'});
  if(isSeasonRead(u)||u===ARCHIVE_HEALTH_URL)return r.fulfill({status:404,headers:{'access-control-allow-origin':'*'},body:'{}'});
  if(!valid.has(u)){if(r.request().resourceType()!=='image')unknown.push(u);return r.abort()}
  if(fail.has(u))return r.abort();
  return r.fulfill({status:200,contentType:'image/svg+xml',body:u===footballLogoSprite?fixture(60,3540):fixture(64,64)});
 });
 const load=async(sport,q='')=>{await page.goto(origin+'/?check='+q+'#'+sport+(sport==='basketball'?'?date='+nbaSnapshotDates[0]+'&status=all':sport==='football'?'?date=2026-12-26&status=all':''));await page.locator('main h1').first().waitFor();};
 const counts={basketball:30,baseball:36,football:96,lol:86};
 for(const width of [320,390,768,1440]){
  await page.clock.setFixedTime(new Date('2026-12-26T14:00:00.000Z'));
  await page.setViewportSize({width,height:844});
  await page.goto(origin+'/?check=home-'+width+'#home');await page.locator('.sb-sports').waitFor();
  const home=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,tiles:document.querySelectorAll('.sb-sports a').length-1,viewport:innerWidth}));
  check(width+' homepage four entries',home.overflow<=1&&home.tiles===4&&home.viewport===width,home);
  await page.locator('footer a[href="#sources"]').click();await page.getByRole('heading',{name:'免費真實賽程介接準備'}).waitFor();
  const source=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,disabled:['NBA','SportScore','MLB','CPBL','LoL 每日快照','商業授權尚待確認'].every(x=>document.querySelector('main').innerText.includes(x))}));
  check(width+' source readiness',source.overflow<=1&&source.disabled,source);
  await page.goto(origin+'/?check=nba-finals-'+width+'#basketball?date=2026-12-26&status=final');
  await page.locator('.match').first().waitFor();
  const christmasScores=await page.locator('.match').evaluateAll(cards=>cards.map(c=>[...c.querySelectorAll('.match-score')].map(s=>Number(s.textContent))));
  check(width+' NBA Christmas all five official final scores',christmasScores.length===5&&JSON.stringify(christmasScores)===JSON.stringify([[91,93],[131,85],[104,126],[107,114],[108,116]])&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1),christmasScores);
  await page.goto(origin+'/#match/bdl-nba:21717864');
  await page.locator('.detail-score').first().waitFor();
  check(width+' NBA Christmas score detail',(await page.locator('.detail-score').allTextContents()).join(',')==='91,93'&&(await page.locator('main').innerText()).includes('已完賽'));
  await page.goto(origin+'/#basketball?date=2026-12-27&status=all');
  await page.locator('.match').first().waitFor();
  check(width+' NBA provider tomorrow eight published scheduled games',await page.locator('.match').count()===8&&(await page.locator('main').innerText()).includes('待官方核對')&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  check(width+' NBA source scheduled score blanks',(await page.locator('.match-score').allTextContents()).every(x=>x==='—'));
  await page.locator('.match').first().click();
  await page.locator('.detail-score').first().waitFor();
  check(width+' NBA provider details stay outside settlement',(await page.locator('main').innerText()).includes('待官方核對')&&(await page.locator('main').innerText()).includes('不提前結算'));
  await page.goto(origin+'/nba-live-test.html');
  await page.locator('#clock-live').filter({hasText:'0'}).waitFor();
  check(width+' clock health monitor no live game',await page.locator('#clock-status').innerText().then(t=>t.includes('目前取樣無進行中賽事')));
  const nbaLive=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,notice:document.querySelector('main').innerText.includes('尚未啟用候選持續同步'),noindex:document.querySelector('meta[name=robots]').content}));
  check(width+' NBA live probe disclosure',nbaLive.overflow<=1&&nbaLive.notice&&nbaLive.noindex==='noindex,nofollow,noarchive',nbaLive);
  await page.locator('#demo').click();
  check(width+' NBA demo second quarter',await page.locator('#sample-mode').innerText()==='虛構示範 · 非真實賽事'&&(await page.locator('#sample-games').innerText()).includes('第 2 節'));
  await page.locator('#next').click();await page.locator('#next').click();
  check(width+' NBA halftime clock hidden',(await page.locator('#sample-games').innerText()).includes('中場休息 · —'));
  await page.locator('#next').click();await page.locator('#next').click();
  check(width+' NBA overtime',(await page.locator('#sample-games').innerText()).includes('延長賽 1'));
  await page.locator('#next').click();
  check(width+' NBA final and no overflow',(await page.locator('#sample-games').innerText()).includes('已完賽')&&await page.locator('#next').isDisabled()&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  await page.goto(origin+'/football-live-research.html');
  await page.locator('#provider-grid .research-card').first().waitFor();
  check(width+' football research source cards',await page.locator('#provider-grid .research-card').count()===research.length&&research.length>=7&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  check(width+' football research quota stops',(await page.locator('#quota-output').innerText()).includes('超額'));
  await page.locator('#interval').selectOption('120');
  check(width+' football research quota fits',(await page.locator('#quota-output').innerText()).includes('未超額'));
  await page.locator('#league').selectOption('61');await page.locator('#status').selectOption('2H');
  check(width+' football research synthetic stoppage time',(await page.locator('#fixture-output').innerText()).includes('法甲 · 虛構示範')&&(await page.locator('#fixture-output').innerText()).includes('90′ + 4′'));
  await page.goto(origin+'/openfootball.html');await page.locator('.of-summary').first().waitFor();
  const initial=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth-innerWidth,coverage:document.querySelectorAll('.of-summary').length,rows:document.querySelectorAll('.of-grid .match').length,noindex:document.querySelector('meta[name=robots]').content}));
  check(width+' OpenFootball all leagues',initial.overflow<=1&&initial.coverage===5&&initial.rows===selectPreview({reviewed:true}).length&&initial.noindex==='noindex,nofollow,noarchive',initial);
  await page.locator('#league').selectOption('西甲');await page.locator('#status').selectOption('date-only');
  const missing=await page.evaluate(()=>({rows:document.querySelectorAll('.of-grid .match').length,allMissing:[...document.querySelectorAll('.of-grid .match')].every(x=>x.innerText.includes('時間未提供')),overflow:document.documentElement.scrollWidth-innerWidth}));
  check(width+' OpenFootball league + missing-time filter',missing.overflow<=1&&missing.allMissing&&missing.rows===selectPreview({league:'西甲',status:'date-only',reviewed:true}).length&&missing.rows>0,missing);
  await page.locator('#view-mode').selectOption('raw');
  check(width+' OpenFootball original/corrected toggle',await page.locator('.of-grid .match').count()===selectPreview({league:'西甲',status:'date-only'}).length);
  await page.locator('#view-mode').selectOption('beta38');
  check(width+' previous revision read-only comparison',await page.locator('.of-grid .match').count()===selectPreview({league:'西甲',status:'date-only',reviewed:true,revision:'beta38'}).length);
  await page.locator('#view-mode').selectOption('beta40');
  check(width+' Beta40 revision read-only comparison',await page.locator('.of-grid .match').count()===selectPreview({league:'西甲',status:'date-only',reviewed:true,revision:'beta40'}).length);
  await page.locator('#view-mode').selectOption('reviewed');
  await page.locator('#audit summary').click();
  const audit=await page.evaluate(()=>({count:document.querySelectorAll('#audit-list>p').length,overflow:document.documentElement.scrollWidth-innerWidth,summary:document.querySelector('#review-summary').textContent}));
  check(width+' official evidence audit',audit.count===59&&audit.overflow<=1&&audit.summary.includes('49 場校正'),audit);
  await page.locator('#audit summary').click();
  await page.locator('#league').selectOption('all');await page.locator('#status').selectOption('source-result');await page.locator('#start-date').fill('2026-08-21');
  const score=await page.evaluate(()=>({rows:document.querySelectorAll('.of-grid .match').length,haveScore:[...document.querySelectorAll('.of-grid .match-score')].every(s=>/^\d+$/.test(s.textContent)),overflow:document.documentElement.scrollWidth-innerWidth}));
  check(width+' OpenFootball source scores',score.rows===selectPreview({from:'2026-08-21',status:'source-result',reviewed:true}).length&&score.rows>0&&score.haveScore&&score.overflow<=1,score);
  await page.goto(origin+'/?check=football-integrated-'+width+'#football?date=2026-09-20&status=all');
  await page.locator('a.match').first().waitFor();
  const football=await page.evaluate(()=>({groups:document.querySelectorAll('.league').length,cards:document.querySelectorAll('a.match').length,overflow:document.documentElement.scrollWidth-innerWidth,allReal:[...document.querySelectorAll('a.match')].every(a=>a.href.includes('match/of-2026-27-')&&a.innerText.includes('OpenFootball'))}));
  check(width+' integrated five leagues',football.groups===5&&football.cards===selectMatches({sport:'football',date:'2026-09-20'}).length&&football.overflow<=1&&football.allReal,football);
  await page.locator('#football-league').selectOption('英超');
  await page.locator('button[data-filter="final"]').click();
  check(width+' official score filter',await page.locator('a.match').count()===1&&await page.locator('a.match').first().innerText().then(x=>x.includes('官方比分抽查')));
  await page.locator('a.match').first().click();await page.locator('.team-detail-marks').waitFor();
  check(width+' official detail',await page.getByRole('link',{name:'官方依據 1'}).count()===1&&await page.locator('.result-panel').first().innerText().then(x=>x.includes('不納入結算')));
  check(width+' official read-only match facts',await page.getByRole('heading',{name:'足球賽後數據'}).count()===1&&await page.locator('.result-grid').last().innerText().then(x=>x.includes('全場進球')&&x.includes('淨勝球')));
  await page.getByRole('link',{name:'‹ 返回 2026-09-20 賽程'}).click();
  await page.locator('#football-league').waitFor();
  check(width+' return preserves filter',await page.locator('#football-league').inputValue()==='英超'&&await page.locator('button[data-filter="final"]').getAttribute('aria-pressed')==='true');
  await page.goto(origin+'/?check=football-unknown-'+width+'#football?date=2027-01-03&status=pending&league='+encodeURIComponent('西甲'));
  await page.locator('a.match').first().waitFor();
  check(width+' missing time explicit',await page.locator('a.match').allTextContents().then(xs=>xs.some(x=>x.includes('時間未提供（當地日期）'))));
  await page.goto(origin+'/#football-performance?date=2026-12-26&status=all');await page.getByRole('heading',{name:'足球歷史績效'}).waitFor();
  check(width+' football performance honest empty state',await page.locator('#app').innerText().then(x=>x.includes('50 場')&&x.includes('有效樣本')&&x.includes('命中率')&&x.includes('—'))&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  await page.goto(origin+'/#football-analysis?date=2026-12-26&status=all');await page.getByRole('heading',{name:'足球分析',exact:true}).waitFor();
  check(width+' football empty article archive',await page.getByText('目前尚無已審核發布的足球文章').count()===1);
  // Public test project uses only local simulated roles. All uploaded content here is a synthetic fixture.
  const pub=origin+'/football-publication.html?date=2026-12-21&status=final&league='+encodeURIComponent('英超')+'&tab=analysis';
  const chooseRole=async role=>{await page.goto(origin+'/account.html');await page.locator('#scenario').selectOption(role);await page.locator('#apply-scenario').click();};
  await chooseRole('guest');await page.goto(pub);
  check(width+' publication guest blocked',await page.locator('#denied').isVisible()&&await page.locator('#workspace').isHidden());
  await chooseRole('editor');await page.goto(origin+'/admin.html');
  check(width+' admin editor entry',await page.locator('#admin-actions a[href="/football-publication.html"]').count()===1);
  await page.goto(pub);await page.locator('#draft-panel').waitFor();
  check(width+' publication editor role and layout',await page.locator('#score-panel').isHidden()&&await page.locator('#batch-panel').isVisible()&&await page.locator('#draft-title').isEnabled()&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1)&&await page.locator('#return-football').getAttribute('href').then(x=>x.includes('football-analysis')&&x.includes('status=final')));
  await chooseRole('reviewer');await page.goto(pub);await page.locator('#score-panel').waitFor();
  check(width+' publication reviewer role and layout',await page.locator('#draft-title').isDisabled()&&await page.locator('#batch-panel').isVisible()&&await page.locator('#proof-panel').isVisible()&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  await page.locator('#score-match').selectOption('of-2026-27-en-ARS-MUN');await page.locator('#home-score').fill('4');await page.locator('#score-preview').click();
  check(width+' score before after candidate',await page.locator('#score-view').innerText().then(x=>x.includes('3 : 2')&&x.includes('4 : 2')&&x.includes('beta43-r1'))&&await page.locator('#score-export').isDisabled());
  await page.locator('#score-confirm').check();
  check(width+' score confirmation gate',await page.locator('#score-export').isEnabled());
  if(width===390){
   const downloadPromise=page.waitForEvent('download');await page.locator('#score-export').click();const downloaded=await downloadPromise;const raw=JSON.parse(await readFile(await downloaded.path(),'utf8'));
   check('score export exact offline batch',raw.parent==='beta42-r1'&&raw.settlementAllowed===false&&raw.records[0].fact.ft.join(':')==='4:2');
  }
  await page.locator('#home-score').fill('5');check(width+' score invalidates prior confirmation',await page.locator('#score-export').isDisabled());
  if(width===390){
   await page.clock.setFixedTime(new Date('2026-12-26T11:30:00.000Z'));
   const draft={id:'ui-fixture-only',matchId:'of-2026-27-es-RMA-GET',source:'analysis-center',title:'UI test fixture',summary:'Not analysis',body:'Only a synthetic test file',direction:'draw'};
   await page.locator('#draft-file').setInputFiles({name:'ui-fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(draft))});await page.waitForFunction(()=>document.querySelector('#draft-id').value==='ui-fixture-only');
   await page.locator('#draft-preview').click();await page.locator('#draft-confirm').check();
   const dp=page.waitForEvent('download');await page.locator('#draft-export').click();const d=await dp;const parsed=JSON.parse(await readFile(await d.path(),'utf8'));
   check('reviewer imports and exports exact article',JSON.stringify(parsed)===JSON.stringify(draft)&&await page.locator('#draft-title').isDisabled());
   const batch={schema:'arena-football-batch-v1',articles:[draft]};
   await page.locator('#batch-file').setInputFiles({name:'batch.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(batch))});
   await page.locator('#batch-preview').click();await page.locator('#batch-confirm').check();
   const bp=page.waitForEvent('download');await page.locator('#batch-export').click();const bd=await bp;
   check('batch exact JSON export',JSON.stringify(JSON.parse(await readFile(await bd.path(),'utf8')))===JSON.stringify(batch));
   await page.locator('#batch-file').setInputFiles({name:'duplicate.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...batch,articles:[draft,draft]}))});
   await page.locator('#batch-preview').click();
   check('batch duplicate blocks entire export',await page.locator('#batch-export').isDisabled()&&await page.locator('#batch-feedback').innerText().then(x=>x.includes('重複')));
  }
  await chooseRole('admin');await page.goto(pub);await page.locator('#archive').waitFor();
  check(width+' publication administrator inspect only',await page.locator('#draft-panel').isHidden()&&await page.locator('#batch-panel').isHidden()&&await page.locator('#score-panel').isHidden()&&await page.locator('#proof-panel').isHidden()&&await page.locator('#performance-summary').innerText().then(x=>x.includes('有效樣本 0')));
  const unified=origin+'/unified-publication.html';
  await chooseRole('guest');await page.goto(unified);
  check(width+' unified guest denied',await page.locator('#denied').isVisible()&&await page.locator('#workspace').isHidden());
  await chooseRole('editor');await page.goto(origin+'/admin.html');
  check(width+' unified admin entry',await page.locator('#admin-actions a[href="/unified-publication.html"]').count()===1);
  await page.goto(unified);await page.locator('#overview article').first().waitFor();
  check(width+' unified four sport overview',await page.locator('#overview article').count()===4&&await page.locator('#intake').isVisible()&&await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth<=1));
  await page.locator('#sport').selectOption('baseball');await page.locator('#league').selectOption('CPBL');
  check(width+' unified held league',await page.locator('#overview article').count()===1&&await page.locator('#overview article').innerText().then(x=>x.includes('未核驗')&&!x.includes('1752')&&!x.includes('0.0%')));
  await chooseRole('reviewer');await page.goto(unified+'?sport=football&tab=performance');await page.locator('#overview article').waitFor();
  check(width+' unified scoped linking',await page.locator('#overview article').count()===1&&await page.locator('#return-sport').getAttribute('href')==='/#football-performance'&&await page.locator('#intake').isVisible());
  if(width===390){
   await page.clock.setFixedTime(new Date('2026-12-25T12:00:00.000Z'));
   const nba={schemaVersion:1,id:'ui-nba-fixture',matchId:'bdl-nba:21717864',source:'analysis-center',category:'general',audience:'public',title:'Synthetic NBA test',summary:'Test only',body:'No actual analysis',directions:[]};
   const foot={id:'ui-football-fixture',matchId:'of-2026-27-es-RMA-GET',source:'analysis-center',title:'Synthetic football test',summary:'Test only',body:'No actual analysis',direction:'draw'};
   const doc={kind:'arena-pulse-unified-handoff-v1',entries:[{sport:'basketball',draft:nba},{sport:'football',draft:foot}]};
   const importDoc=async d=>{await page.locator('#batch-files').setInputFiles({name:'unified.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(d))});await page.locator('#preview').click()};
   await importDoc(doc);
   check('completed NBA blocks pregame handoff',await page.locator('#export-nba').isDisabled()&&await page.locator('#confirm').isDisabled());
   const footballOnly={...doc,entries:[{sport:'football',draft:foot}]};
   await importDoc(footballOnly);
   check('football handoff remains available',await page.locator('#preview-list details').count()===1&&await page.locator('#export-nba').isDisabled());
   await page.locator('#confirm').check();
   const dp=page.waitForEvent('download');await page.locator('#export-football').click();const dw=await dp;const data=JSON.parse(await readFile(await dw.path(),'utf8'));
   check('native football download',data.schema==='arena-football-batch-v1'&&data.articles.length===1);
   const held={id:'ui-held',matchId:'unverified-external',source:'analysis-center',league:'CPBL',title:'Synthetic hold',summary:'Test only',body:'No actual analysis'};
   await importDoc({...footballOnly,entries:[...footballOnly.entries,{sport:'baseball',draft:held}]});
   check('held sport blocks entire mixed batch',await page.locator('#preview-list details').count()===2&&await page.locator('#export-nba').isDisabled()&&await page.locator('#export-football').isDisabled()&&await page.locator('#confirm').isDisabled());
   await page.clock.setFixedTime(new Date('2026-12-26T11:30:00.000Z'));
  }
  await chooseRole('admin');await page.goto(unified);await page.locator('#overview article').first().waitFor();
  check(width+' unified admin inspect only',await page.locator('#intake').isHidden()&&await page.locator('#overview article').count()===4);
  for(const r of ['baseball','lol']){
   await page.goto(origin+'/#'+r+'-performance');await page.locator('.result-grid').first().waitFor();
   check(width+' '+r+' correct zero true data',await page.locator('.result-grid').first().innerText().then(x=>x.includes('0 場')&&!x.includes('1752')));
  }
  for(const sport of Object.keys(counts)){
   await load(sport,width+'-'+sport);
   // Open real details controls; eagerly trigger local fixture image load for deterministic inspection.
   for(const sum of await page.locator('.team-directory>summary').all())await sum.click();
   await page.locator('.team-directory img').evaluateAll(imgs=>imgs.forEach(i=>i.loading='eager'));
   await page.waitForFunction(()=>[...document.querySelectorAll('.team-directory img')].every(i=>i.complete&&i.naturalWidth>0&&i.classList.contains('logo-ready')),{},{timeout:10000});
   const info=await page.evaluate(()=>{const matches=[...document.querySelectorAll('.match')];const marks=[...document.querySelectorAll('.team-directory-row .team-mark')];const sizes=[...new Set(marks.map(m=>Math.round(m.getBoundingClientRect().width)+'x'+Math.round(m.getBoundingClientRect().height)))];return {pageOverflow:document.documentElement.scrollWidth-innerWidth,rows:marks.length,sizes,ready:document.querySelectorAll('.team-directory img.logo-ready').length,scoreOverflow:matches.flatMap(m=>[...m.querySelectorAll('.match-score')].filter(x=>x.getBoundingClientRect().right>m.getBoundingClientRect().right+1)).length,allEqual:matches.every(m=>{const b=[...m.querySelectorAll('.match-score')].map(x=>x.getBoundingClientRect());return b.length===2&&((m.dataset.nba||m.dataset.football)?Math.abs(b[0].top-b[1].top)<=1&&b[0].right<=b[1].left:Math.abs(b[0].right-b[1].right)<=1)})}});
   check(width+' '+sport+' directory',info.pageOverflow<=1&&info.rows===counts[sport]&&info.ready===counts[sport]&&info.sizes.length===1,info);
   check(width+' '+sport+' match rows',info.scoreOverflow===0&&info.allEqual,info);
   const first=page.locator('a.match').first();assert.ok(await first.count());
   await first.click();await page.locator('.team-detail-marks').waitFor();
   const detail=await page.evaluate(()=>{const scores=[...document.querySelectorAll('.detail-score')].map(x=>x.getBoundingClientRect());const marks=[...document.querySelectorAll('.team-detail-marks .team-mark')].map(x=>x.getBoundingClientRect());return {overflow:document.documentElement.scrollWidth-innerWidth,scores:scores.length,scoreAlignment:Math.abs(scores[0].top-scores[1].top),markWidths:marks.map(x=>x.width)}});
   check(width+' '+sport+' detail',detail.overflow<=1&&detail.scores===2&&detail.scoreAlignment<=1&&detail.markWidths[0]===detail.markWidths[1],detail);
  }
 }
 await page.setViewportSize({width:320,height:844});
 // Fail normal image and sprite, confirm no broken image or repeat request on rerender.
 const bos=directoryTeamVisual('nba-team-BOS').src;fail.add(bos);fail.add(footballLogoSprite);
 await load('basketball','fail-nba');await page.locator('.team-directory summary').click();
 await page.locator('.team-directory img').evaluateAll(imgs=>imgs.forEach(i=>i.loading='eager'));
 await page.waitForFunction(url=>Array.from(document.querySelectorAll('.team-directory img')).some(i=>i.src===url&&i.hidden),bos);
 const nba=await page.evaluate(url=>{const img=[...document.querySelectorAll('.team-directory img')].find(i=>i.src===url);const mark=img.closest('.team-mark');return {hidden:img.hidden,text:mark.querySelector('span').textContent,title:mark.title}},bos);
 check('NBA failed image visibly falls back',nba.hidden&&nba.text==='BOS'&&nba.title.includes('無法載入'),nba);
 await page.locator('button[data-filter="scheduled"]').click();
 check('failed URL suppressed after rerender',await page.locator('img[src="'+bos+'"]').count()===0);
 await load('football','fail-sprite');await page.locator('details[data-team-league="西甲"] summary').click();
 await page.locator('details[data-team-league="西甲"] img').evaluateAll(imgs=>imgs.forEach(i=>i.loading='eager'));
 await page.waitForFunction(()=>[...document.querySelectorAll('details[data-team-league="西甲"] img')].every(i=>i.hidden));
 const sprite=await page.evaluate(()=>[...document.querySelectorAll('details[data-team-league="西甲"] .team-mark')].map(m=>({text:m.querySelector('span').textContent,hidden:m.querySelector('img').hidden})));
 check('LaLiga failed sprite fallback all twenty clubs',sprite.length===20&&sprite.every(x=>x.hidden&&x.text.length>0),sprite);
 feedError=true;
 await page.goto(origin+'/?check=feed-outage#basketball?date=2026-12-26&status=final');
 await page.locator('#nba-feed-status').filter({hasText:'保留最後有效資料'}).waitFor();
 check('failed feed keeps all five official final scores',await page.locator('.match').count()===5);
 feedError=false;
 check('no browser JS error or unknown non-image outbound requests',errors.length===0&&unknown.length===0,{errors,unknown});
 console.log(JSON.stringify({total:checks.length,passed:checks.length-failures.length,failures,viewports:[320,390,768,1440],fixtureImages:true},null,2));
 assert.equal(failures.length,0,'team UI regression');
}finally{await context?.close();await browser?.close();await new Promise(r=>server.close(r))}
