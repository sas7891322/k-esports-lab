import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import {readyCheckLeagues,readyCheckWidget,readyCheckSelection,lolLiveHref} from '../public/lol-live-core.mjs';
test('ReadyCheck links use 11 verified evergreen LoL league widgets; no arbitrary URL',()=>{
 assert.equal(Object.keys(readyCheckLeagues).length,11);
 assert.equal(readyCheckWidget('LCP'),'https://rdycheck.gg/embed/league-of-legends/league/lcp');
 assert.equal(readyCheckWidget('LCK'),'https://rdycheck.gg/embed/league-of-legends/league/lck-champions-korea');
 for(const name of Object.keys(readyCheckLeagues))assert.match(readyCheckWidget(name),/^https:\/\/rdycheck\.gg\/embed\/league-of-legends\/league\/[a-z-]+$/);
 for(const value of ['__proto__','constructor','https://evil.test/','EWC','all',null])assert.equal(readyCheckWidget(value),null);
 assert.equal(readyCheckSelection('?league=MSI'),'MSI');assert.equal(readyCheckSelection('?league=https://evil.test/'),'LCP');
 assert.equal(lolLiveHref('First Stand'),'/lol-live.html?league=First+Stand');assert.equal(lolLiveHref('all'),'/lol-live.html');
});
test('iframe is opt-in and sandboxed, no scraping, data access or credentials',()=>{
 const html=read('public/lol-live.html','utf8'),js=read('public/lol-live.mjs','utf8');
 assert.match(html,/noindex,nofollow,noarchive/);assert.doesNotMatch(html,/<iframe/);
 assert.match(js,/load.addEventListener\('click'/);assert.match(js,/frame.setAttribute\('sandbox','allow-scripts allow-same-origin'\)/);
 assert.match(js,/referrerPolicy='no-referrer'/);
 assert.doesNotMatch(js,/contentDocument|contentWindow|fetch\(|XMLHttpRequest|localStorage|sessionStorage|postMessage|allow-popups|allow-top-navigation/);
 assert.match(html,/非站內 API 同步/);assert.match(html,/可能為 UTC/);assert.match(html,/每 3 分鐘刷新/);
});
test('only the dedicated page allows the ReadyCheck iframe; existing global CSP stays restricted',()=>{
 const {headers}=JSON.parse(read('vercel.json','utf8')),csp=h=>h.headers.find(x=>x.key==='Content-Security-Policy').value;
 assert.equal(headers[0].source,'/((?!$|index\\.html$|lol-live\\.html$|analysts\\.html$|analyst-members\\.html$|analyst-accounts\\.html$).*)');
 assert.doesNotMatch(csp(headers[0]),/rdycheck|frame-src/);
 for(const route of ['/','/index.html']){
  const page=headers.find(h=>h.source===route);assert.ok(page);
  assert.equal(csp(page),csp(headers[0]).replace('connect-src ','connect-src https://arena-pulse-git-analyst-center-development-zk98.vercel.app/api/analyst-members '));
  assert.doesNotMatch(csp(page),/rdycheck|frame-src/);
 }
 const member=headers.find(h=>h.source==='/analyst-members.html');assert.ok(member);assert.match(csp(member),/connect-src 'self';/);assert.doesNotMatch(csp(member),/https?:|frame-src|rdycheck/);assert.match(csp(member),/frame-ancestors 'none'/);
 const account=headers.find(h=>h.source==='/analyst-accounts.html');assert.ok(account);assert.equal(csp(account),csp(member));assert.deepEqual(account.headers,member.headers);
 const center=headers.find(h=>h.source==='/analysts.html');assert.ok(center);assert.equal(csp(center),csp(headers[0]).replace('connect-src ',"connect-src 'self' "));assert.doesNotMatch(csp(center),/frame-src|rdycheck/);assert.equal(center.headers.find(h=>h.key==='X-Robots-Tag').value,'noindex, nofollow, noarchive');
 const live=headers.find(h=>h.source==='/lol-live.html');assert.ok(live);
 assert.match(csp(live),/frame-src https:\/\/rdycheck\.gg\/embed\/league-of-legends\/league\/;/);
 assert.match(csp(live),/connect-src 'none'/);assert.match(csp(live),/frame-ancestors 'none'/);
 assert.equal(live.headers.find(h=>h.key==='X-Robots-Tag').value,'noindex, nofollow, noarchive');
 assert.match(read('public/lol-schedule.html','utf8'),/href="\/lol-live.html"/);
});
