import test from 'node:test';import assert from 'node:assert/strict';
import {footballTeamDirectory,footballDirectoryVisual,footballLogoSprite,footballLogoSeason} from '../public/football-direct-logo-sources.mjs';
import {teamVisual} from '../public/team-visual.mjs';
import {readFileSync} from 'node:fs';
test('2026/27 football directory contains the 96 verified club identities, grouped by league',()=>{
 assert.equal(footballLogoSeason,'2026/27');assert.equal(footballTeamDirectory.length,96);
 for(const [league,n] of Object.entries({'英超':20,'西甲':20,'德甲':18,'義甲':20,'法甲':18}))assert.equal(footballTeamDirectory.filter(t=>t.league===league).length,n);
 assert.equal(new Set(footballTeamDirectory.map(t=>t.teamId)).size,96);
 assert.equal(new Set(footballTeamDirectory.map(t=>t.sourceUrl+'#'+t.spriteCell)).size,96);
 for(const t of footballTeamDirectory){assert.ok(t.zhTW&&t.english&&t.abbreviation);assert.equal(footballDirectoryVisual(t.teamId).src,t.sourceUrl);assert.equal(footballDirectoryVisual(t.teamId).spriteCell,t.spriteCell);
 assert.equal(teamVisual({sport:'football',league:t.league,source:'demo',demo:true,home:t.zhTW,homeId:t.teamId},'home').src,null);}
 assert.equal(footballDirectoryVisual('__proto__').src,null);
});
test('LaLiga sprite uses the 20 distinct mapped cells and all CSS rules exist',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 for(const t of footballTeamDirectory.filter(t=>t.league==='西甲')){assert.equal(t.sourceUrl,footballLogoSprite);assert.ok(t.spriteCell>=0&&t.spriteCell<59);assert.ok(css.includes('.team-mark.sprite-'+t.spriteCell+' .sprite-window img{top:-'+t.spriteCell*100+'%}'));}
 assert.match(css,/height:5900%/);
});
test('football images are confined to exact CSP prefixes; directory is separate from fictional fixtures',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));
 const csp=cfg.headers[0].headers.find(x=>x.key==='Content-Security-Policy').value;
 const allowed=csp.split(';').find(x=>x.trim().startsWith('img-src')).trim().split(' ').slice(1);
 for(const t of footballTeamDirectory)assert.ok(allowed.some(a=>a.startsWith('https:')&&(a.endsWith('/')?t.sourceUrl.startsWith(a):t.sourceUrl===a)),t.sourceUrl);
 assert.ok(csp.includes("connect-src https://raw.githubusercontent.com/sas7891322/arena-pulse-nba-feed/main/nba-scores.json"));
 const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');assert.match(app,/isFootball\?footballDirectory\(\)/);assert.match(app,/與虛構示範賽程分開/);
});
test('all 96 football team marks render in the five directory sections, not on demo matches',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:'#football?date=2026-12-26'};globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(){}}};
 try{await import('../public/app.mjs?beta34e');const html=app.innerHTML;assert.equal((html.match(/class="team-directory-row"/g)||[]).length,96);assert.equal((html.slice(html.indexOf('class="football-team-directories"')).match(/class="sprite-window"/g)||[]).length,20);assert.equal((html.match(/data-team-league=/g)||[]).length,5);assert.match(html.slice(html.indexOf('<h2>賽事中心')),/<img /);for(const t of footballTeamDirectory)assert.ok(html.includes(t.sourceUrl));}finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
