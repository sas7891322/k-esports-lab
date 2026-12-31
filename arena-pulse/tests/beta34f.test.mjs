import test from 'node:test';import assert from 'node:assert/strict';
import {lolTeamDirectory,lolDirectoryRegions,lolDirectoryTeams,lolDirectoryVisual} from '../public/lol-direct-logo-sources.mjs';
import {teamVisual} from '../public/team-visual.mjs';
import {readFileSync} from 'node:fs';
test('all 60 Riot 2026 handbook participants plus 17 independently verified regional participants',()=>{
 assert.equal(lolTeamDirectory.length,77);
 for(const [region,count] of Object.entries({LCK:10,LPL:14,LEC:12,LCS:8,CBLOL:8,LCP:8,PCS:6,VCS:5,LJL:6}))assert.equal(lolTeamDirectory.filter(t=>t.region===region).length,count);
 assert.equal(new Set(lolTeamDirectory.map(t=>t.teamId)).size,77);
 assert.equal(new Set(lolTeamDirectory.map(t=>t.sourceUrl)).size,77);
 for(const t of lolTeamDirectory){
  const u=new URL(t.sourceUrl);assert.equal(u.origin,'https://am-a.akamaihd.net');assert.equal(u.pathname,'/image');assert.equal(u.searchParams.get('resize'),'64:');assert.match(u.searchParams.get('f'),/^http:\/\/static\.lolesports\.com\/teams\/[A-Za-z0-9_.-]+\.(png|webp)$/);
  assert.equal(t.season,'2026');assert.ok(t.name&&t.note&&t.sourcePage.startsWith('https://lolesports.com/'));
  assert.equal(lolDirectoryVisual(t.teamId).src,t.sourceUrl);
  assert.equal(teamVisual({sport:'lol',league:t.region,source:'demo',demo:true,home:t.name,homeId:t.teamId},'home').src,null);
 }
 assert.equal(lolDirectoryVisual('__proto__').src,null);
});
test('eight official 2027 LCP split 1 guaranteed qualifiers and home regions, without falsely qualifying DFM',()=>{
 const expected={CFO:'PCS',DCG:'PCS',GZ:'PCS',GAM:'VCS',MVK:'VCS',TSW:'VCS',SGW:'VCS',SHG:'LJL'};
 const qualified=lolTeamDirectory.filter(t=>t.qualification2027);
 assert.deepEqual(Object.fromEntries(qualified.map(t=>[t.abbreviation,t.homeRegion2027])),expected);
 for(const t of qualified){assert.ok(lolDirectoryTeams(t.homeRegion2027).includes(t));assert.ok(lolDirectoryTeams('LCP').includes(t));assert.ok(t.qualificationSource.includes('lcp-2027-season-primer'))}
 assert.equal(lolTeamDirectory.find(t=>t.abbreviation==='DFM').qualification2027,null);
 assert.ok(lolTeamDirectory.find(t=>t.abbreviation==='KCB').note.includes('非 2027 固定席位'));
 assert.ok(lolTeamDirectory.find(t=>t.abbreviation==='LR').note.includes('非 2027 固定席位'));
 assert.deepEqual(lolDirectoryTeams('國際賽'),[]);
});
test('nine directories, eighty-six region appearances, no real logos injected into fictional matches',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:'#lol'};globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(){}}};
 try{await import('../public/app.mjs?beta34f');const html=app.innerHTML;assert.equal((html.match(/class="team-directory-row"/g)||[]).length,86);assert.equal((html.match(/data-team-league=/g)||[]).length,9);assert.doesNotMatch(html.slice(html.indexOf('<h2>賽事中心')),/<img /);assert.match(html,/國際賽沿用各賽區隊伍/);for(const t of lolTeamDirectory)assert.ok(html.includes(t.sourceUrl.replaceAll('&','&amp;')));}
 finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
test('only fixed official image endpoint added; no external API or scripts',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));const csp=cfg.headers[0].headers.find(x=>x.key==='Content-Security-Policy').value;
 assert.match(csp,/img-src [^;]*https:\/\/am-a\.akamaihd\.net\/image;/);assert.match(csp,/connect-src https:\/\/raw\.githubusercontent\.com\/sas7891322\/arena-pulse-nba-feed\/main\/nba-scores\.json/);assert.match(csp,/script-src 'self'/);
 assert.ok(!csp.includes('https://static.lolesports.com/'));assert.equal(lolDirectoryRegions.length,9);
});
