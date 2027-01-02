import {activeReview} from '../public/openfootball-preview-core.mjs';
const officialChecks=activeReview.checks;
import {lolTeamDirectory} from '../public/lol-direct-logo-sources.mjs';
import {footballTeamDirectory} from '../public/football-direct-logo-sources.mjs';
import {nbaDirectLogoIds,nbaDirectLogoUrl} from '../public/nba-direct-logo-sources.mjs';
const nbaImages=new Set(Object.keys(nbaDirectLogoIds).map(nbaDirectLogoUrl));
import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync,existsSync} from 'node:fs';import {resolve,dirname} from 'node:path';import {fileURLToPath} from 'node:url';
import {lolAdminHref,lolAdminReturn,lolAdminSibling} from '../public/lol-navigation.mjs';
import {taipeiDate,selectMatches,nbaDaySummaries,nbaPerformance,listArticles} from '../public/model.mjs';
const root=fileURLToPath(new URL('../public/',import.meta.url)),read=p=>readFileSync(resolve(root,p),'utf8');
const pages=readdirSync(root).filter(x=>x.endsWith('.html')).sort(),routes=['home','basketball','baseball','football','lol','analysis','performance','sources','baseball-analysis','baseball-performance','football-analysis','football-performance','lol-analysis','lol-performance'];
const links=s=>[...s.matchAll(/\b(?:href|src)="([^"]+)"/g)].map(m=>m[1].replaceAll('&amp;','&'));
function checkLink(url){if(['https://www.football-data.org/','https://github.com/openfootball/england','https://github.com/fivethirtyeight/data/tree/master/nba-elo','https://github.com/openfootball/football.json','https://creativecommons.org/publicdomain/zero/1.0/','https://www.mlb.com/news/mlb-2027-schedule-released','https://www.retrosheet.org/gamelogs/index.html','https://www.retrosheet.org/','https://esportsschedule.com/league-of-legends/results/','https://rdycheck.gg/news/how-to-embed-free-esports-schedule-widget-on-your-website','https://rdycheck.gg/terms','https://rdycheck.gg/privacy','https://livegamestart.com/lol','https://github.com/sas7891322/arena-pulse/actions/workflows/lol-series-refresh.yml','https://rdycheck.gg/league-of-legends','https://trixcity.lol/en/api','https://liquipedia.net/leagueoflegends/','https://creativecommons.org/licenses/by-sa/3.0/','https://chaincc.lol/free/data','https://creativecommons.org/licenses/by/4.0/','https://lolesports.com/','https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/v0.1.1-2026','https://opendatacommons.org/licenses/by/1-0/','https://mlb.balldontlie.io/','https://www.cpbl.com.tw/schedule','https://www.cpbl.com.tw/news/cont?SId=0Q328606205264427553','https://sportscore.com/','https://sportscore.com/developers/terms/','https://www.openligadb.de/','https://www.openligadb.de/en/license','https://arena-pulse-football-live.sas7891322.workers.dev/source/openliga/pl.json','https://arena-pulse-football-live.sas7891322.workers.dev/source/openliga/bl1.json'].includes(url))return;if(url==='https://github.com/sas7891322/arena-pulse/actions/workflows/beta48-football-live-research.yml')return;if(url==='https://github.com/sas7891322/arena-pulse/actions/workflows/beta47-nba-live-audit.yml')return;if(url==='https://github.com/sas7891322/arena-pulse/actions/workflows/beta41-football-refresh.yml')return;if(officialChecks.some(c=>c.refs.includes(url)))return;if(['https://github.com/openfootball/football.json/tree/d2e7f3a19cc33c927bc094a6206e6251475cfa20/2026-27','https://github.com/openfootball/football.json/blob/d2e7f3a19cc33c927bc094a6206e6251475cfa20/LICENSE.md'].includes(url))return;if(lolTeamDirectory.some(t=>t.sourceUrl===url))return;if(footballTeamDirectory.some(t=>t.sourceUrl===url))return;if(/^https:\/\/www\.mlbstatic\.com\/team-logos\/team-(cap|primary)-on-light\/\d{3}\.svg$/.test(url)||/^https:\/\/www\.tsghawks\.com\/wp-content\/plugins\/th-game-schedule\/assets\/img\/(Brothers|Lions|Monkeys|Guardians|Dragons|Hawks)\.png$/.test(url))return;if(nbaImages.has(url))return;assert.ok(url.startsWith('/')||url.startsWith('#'),url);const u=new URL(url,'https://arena.invalid/');assert.equal(u.origin,'https://arena.invalid');assert.ok(u.pathname==='/'||existsSync(resolve(root,'.'+u.pathname)),url);const route=u.hash.slice(1).split('?')[0];assert.ok(!route||route==='main'||routes.includes(route)||route.startsWith('match/')||route.startsWith('article/'),url)}
for(const page of pages)test('RC static page: '+page,()=>{
 const s=read(page);assert.match(s,/<html lang="zh-Hant-TW"/);assert.match(s,/name="viewport"/);assert.match(s,/noindex,nofollow,noarchive/);assert.match(s,page==='community.html'?/分析聊天室｜ARENA PULSE/:page==='analyst-accounts.html'?/帳號與權限管理/:page==='analyst-members.html'?/分析師會員中心/:page==='analysts.html'?/分析師中心/:page==='lol-2026-archive.html'?/LoL 2014–2026 歷史單局賽果/:page==='cpbl-history.html'?/CPBL 2025–2026 歷史賽果/:page==='mlb-history.html'?/MLB 2010–2026 歷史賽果/:page==='nba-classic.html'?/NBA 1946–2015 歷史賽果/:page==='nba-seasons.html'?/NBA 賽季資料/:page==='date-search.html'?/跨運動日期查詢/:page==='football-archive.html'?/五大聯賽歷史賽果/:page==='football-schedule.html'?/五大聯賽賽程/:page==='baseball-analysis.html'?/棒球賽程與結算檢查/:page==='baseball-schedule.html'?/棒球賽程與比分/:page==='lol-analysis-prep.html'?/LoL 分析準備/:page==='lol-schedule.html'?/英雄聯盟賽事與比分/:page==='lol-live.html'?/英雄聯盟賽中比分/:['index.html','openfootball.html','football-publication.html','unified-publication.html','account.html','admin.html','nba-live-test.html','football-live-research.html'].includes(page)?/BETA 48D/:/BETA 34A/);assert.match(s,/<main\b/);assert.doesNotMatch(s,/<script(?![^>]*src=)|<iframe/);
 if(page==='analyst-members.html'){assert.match(s,/<section id="member-login"[^>]* hidden>/);assert.match(s,/<form id="login-form">/);assert.match(s,/type="password"/);assert.match(s,/type="email"/);const attribution="<a href=\"https://sportscore.com/\" rel=\"noopener noreferrer\" referrerpolicy=\"no-referrer\" title=\"足球比分來源之一\">Powered by SportScore</a>";assert.ok(s.includes(attribution));assert.doesNotMatch(s.replace(attribution,''),/<form[^>]*\baction=|https?:\/\//);}
 else if(page==='analyst-accounts.html'){assert.match(s,/<div id="account-work" hidden>/);assert.match(s,/<form id="create-form"/);assert.match(s,/type="email"/);assert.doesNotMatch(s,/<form[^>]*\baction=|type="password"|https?:\/\//);}
 else assert.doesNotMatch(s,/<form\b|type="password"|type="email"/);
 for(const href of links(s)){if(page==='community.html'&&['/kel-legacy.html','/recover-purchase.html','/privacy.html','/terms.html'].includes(href)){const source=href==='/kel-legacy.html'?'index.html':href.slice(1);assert.ok(existsSync(resolve(root,'../..',source)),href+' legacy build source');}else checkLink(href);}const ids=[...s.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size,'duplicate ID '+page);
});
test('all static ES module imports resolve locally; no external calls or credentials',()=>{
 const modules=readdirSync(root).filter(x=>x.endsWith('.mjs'));
 for(const name of modules){const s=read(name);for(const m of s.matchAll(/(?:from\s*|import\s*)['"]([^'"]+)['"]/g)){assert.ok(m[1].startsWith('./'),name+' '+m[1]);const [path,version,...extra]=m[1].split('?');assert.ok(!extra.length&&(!version||/^v=[a-z0-9-]+$/.test(version)),name+' invalid module version');assert.ok(existsSync(resolve(dirname(resolve(root,name)),path)),name+' '+m[1])}
 const restricted=/\bfetch\s*\(|XMLHttpRequest|WebSocket\s*\(|document\.cookie|BALLDONTLIE_API_KEY/;
 if(['analyst-members.mjs','analyst-accounts.mjs'].includes(name)){
  assert.match(s,/fetch\('\/api\/analyst-members\?action='\+action,/);
  const gatewayOnly=s.replace(/fetch\('\/api\/analyst-members\?action='\+action,/,'sameOriginGateway(');
  const verifiedLogout=/fetch\('\/api\/community\?action=logout',\{method:'POST',credentials:'same-origin',headers:\{'content-type':'application\/json'\},body:'\{\}'\}\)/;
  if(name==='analyst-members.mjs'){assert.match(s,verifiedLogout);assert.doesNotMatch(gatewayOnly.replace(verifiedLogout,'sameOriginLogout()'),restricted);}else assert.doesNotMatch(gatewayOnly,restricted);
  assert.doesNotMatch(s,/localStorage|sessionStorage|https?:\/\//);
 }else if(name==='analyst-center.mjs'){
  const allowed=/fetch\('\/api\/analyst-members\?action=direct-public-feed',\{credentials:'same-origin',cache:'no-store'\}\)/;
  const history=/fetch\('\/api\/analyst-members\?'\+qs,\{credentials:'same-origin',cache:'no-store'\}\)/;
  assert.match(s,/const qs=new URLSearchParams\(\{action:'direct-history',\.\.\.\(historyNext\?\?\{\}\)\}\);/);
  assert.match(s,allowed);assert.match(s,history);assert.doesNotMatch(s.replace(allowed,'sameOriginPublicFeed()').replace(history,'sameOriginHistory()'),restricted);assert.doesNotMatch(s,/document\.cookie|AP_DIRECT_DATABASE_URL|authorization:/i);
 }else if(name==='analyst-match-embed.mjs'){
  const matchHistory=/fetch\('\/api\/analyst-members\?action=direct-history',\{credentials:'same-origin',cache:'no-store'\}\)/;
  assert.match(s,matchHistory);assert.doesNotMatch(s.replace(matchHistory,'sameOriginMatchHistory()'),restricted);
  assert.doesNotMatch(s,/document\.cookie|AP_DIRECT_DATABASE_URL|authorization:|https?:\/\//i);
 }else if(name==='community.mjs'){
  const communityGateway=/fetch\('\/api\/community\?'\+new URLSearchParams\(\{action,\.\.\.params\}\),\{method,credentials:'same-origin',cache:'no-store',/;
  assert.match(s,communityGateway);assert.doesNotMatch(s.replace(communityGateway,'sameOriginCommunity('),restricted);const ecpay='https://payment.ecpay.com.tw/Cashier/AioCheckOut/V5';assert.ok(s.includes("if(result.url!=='"+ecpay+"'"));assert.doesNotMatch(s.replace(ecpay,''),/document\.cookie|AP_COMMUNITY_DATABASE_URL|authorization:|https?:\/\//i);
 }else assert.doesNotMatch(s,restricted);}
});
test('Vercel config strict CSP, no index, static public only; robots and manual free workflow unchanged',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));assert.equal(cfg.outputDirectory,'public');assert.equal(cfg.buildCommand,'npm test');const h=Object.fromEntries(cfg.headers[0].headers.map(x=>[x.key,x.value]));assert.equal(h['X-Robots-Tag'],'noindex, nofollow, noarchive');assert.equal(h['X-Frame-Options'],'DENY');assert.equal(h['X-Content-Type-Options'],'nosniff');assert.equal(h['Referrer-Policy'],'no-referrer');
 for(const d of ["default-src 'none'","script-src 'self'","connect-src https://raw.githubusercontent.com/sas7891322/arena-pulse-nba-feed/main/nba-scores.json","form-action 'none'","frame-ancestors 'none'"])assert.ok(h['Content-Security-Policy'].includes(d));assert.match(read('robots.txt'),/Disallow: \//);
 const workflow=readFileSync(new URL('../.github/workflows/nba-free-smoke.yml',import.meta.url),'utf8');assert.match(workflow,/workflow_dispatch:/);assert.match(workflow,/contents: read/);assert.doesNotMatch(workflow,/schedule:|push:/);
});
test('RC public 14 page routes, all sport detail records and links render, no cross-sport settlement',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};const d=taipeiDate();
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:'#home'};globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(_a,_b,hash){location.hash=hash}}};
 const go=hash=>{location.hash=hash;listeners.hashchange();return app.innerHTML};
 try{await import('../public/app.mjs?rc31');
 for(const r of routes){const html=go('#'+r+'?date='+d+'&status=all');assert.match(html,/<h1>/,r);assert.doesNotMatch(html,/找不到頁面/);for(const href of [...links(html),...links(nav.innerHTML)])checkLink(href);if(/^(lol|baseball|football)-(analysis|performance)$/.test(r))assert.doesNotMatch(html,/NBA 結算資料準備狀態/)}
 for(const [r,end] of [['analysis','analysis'],['performance','performance']]){const html=go('#'+r);for(const s of ['lol','baseball','football'])assert.ok(html.includes('href="#'+s+'-'+end+'"'))}
 const games=[...selectMatches({date:d}),...nbaDaySummaries().flatMap(x=>selectMatches({sport:'basketball',date:x.date}))],unique=new Map(games.map(m=>[m.id,m]));
 for(const m of unique.values()){const html=go('#match/'+m.id);assert.match(html,/<h1>/,m.id);assert.doesNotMatch(html,/找不到賽事/);assert.ok(html.includes('返回'));for(const href of links(html))checkLink(href)}
 assert.match(go('#match/UNKNOWN'),/找不到賽事/);assert.match(go('#article/UNKNOWN'),/找不到已發布文章/);assert.match(go('#evil'),/找不到頁面/);
 for(const tab of ['schedule','analysis','performance']){const html=go('#lol'+(tab==='schedule'?'':'-'+tab)+'?date='+d+'&status=final&region=LCK');assert.match(html,new RegExp('lol-review.html\\?date='+d+'&amp;status=final&amp;region=LCK&amp;tab='+tab));}
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
test('LoL admin navigation retains date/status/region/origin tab and rejects hostile route params',()=>{
 for(const tab of ['schedule','analysis','performance']){const url=lolAdminHref('review','2026-12-26','final','LCK',tab),q=url.split('?')[1];assert.equal(lolAdminSibling('history',q),url.replace('review','history'));assert.equal(lolAdminReturn(q),'/#lol'+(tab==='schedule'?'':'-'+tab)+'?date=2026-12-26&status=final&region=LCK')}
 assert.equal(lolAdminReturn('date=bad&status=evil&region=bad&tab=evil','2026-12-26'),'/#lol?date=2026-12-26&status=all');assert.throws(()=>lolAdminHref('evil','2026-12-26'));assert.equal(lolAdminSibling('history',''),'/lol-history.html');
});
const mk=()=>({value:'',textContent:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
test('LoL controller rejects altered candidate after first confirmation, retains source context at transfer',async()=>{
 const els=new Map(),get=k=>{if(!els.has(k))els.set(k,mk());return els.get(k)},m=new Map();let path=null;
 const search='?date=2026-12-26&status=final&region=LCK&tab=performance';
 const globals={document:{getElementById:get,createElement:mk},sessionStorage:{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)},localStorage:{getItem:()=>null},window:{location:{search,assign:x=>path=x}}};
 for(const [k,v] of Object.entries(globals))Object.defineProperty(globalThis,k,{value:v,configurable:true});
 try{await import('../public/lol-review.mjs?rc31');assert.equal(get('return-lol').href,'/#lol-performance?date=2026-12-26&status=final&region=LCK');get('sample').handlers.click();get('validate').handlers.click();get('review-confirm').checked=true;get('review-confirm').handlers.change();get('candidate-json').value+=' ';get('review-transfer').handlers.click();assert.equal(path,null);assert.equal(m.size,0);
 get('validate').handlers.click();get('review-confirm').checked=true;get('review-confirm').handlers.change();get('review-transfer').handlers.click();assert.match(path,/lol-history.html.*tab=performance/);assert.equal(m.size,1);
 }finally{for(const k of Object.keys(globals))delete globalThis[k]}
});
test('known reviewed boundary keeps the 23 prior NBA finals and preserves the 9 December 30 fixtures with six reviewed finals',()=>{
 const days=nbaDaySummaries(),prior=days.filter(x=>x.date!=='2026-12-30'),next=days.find(x=>x.date==='2026-12-30');assert.equal(days.length,4);assert.equal(prior.length,3);assert.equal(prior.reduce((n,x)=>n+x.count,0),23);assert.equal(prior.reduce((n,x)=>n+x.final,0),23);assert.equal(next.count,9);assert.equal(next.final,6);assert.equal(listArticles().length,0);assert.equal(nbaPerformance().settled,0);
 for(const s of ['baseball','lol'])assert.ok(selectMatches({sport:s,date:taipeiDate()}).every(m=>m.demo));
});



