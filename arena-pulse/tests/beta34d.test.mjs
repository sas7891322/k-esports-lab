import test from 'node:test';import assert from 'node:assert/strict';
import {baseballTeamDirectory,baseballDirectoryVisual} from '../public/baseball-direct-logo-sources.mjs';
import {teamVisual} from '../public/team-visual.mjs';
import {readFileSync} from 'node:fs';
test('36 official-source baseball directory identities, one per team',()=>{
 assert.equal(baseballTeamDirectory.filter(t=>t.league==='MLB').length,30);
 assert.equal(baseballTeamDirectory.filter(t=>t.league==='CPBL').length,6);
 for(const k of ['teamId','sourceUrl'])assert.equal(new Set(baseballTeamDirectory.map(t=>t[k])).size,36);
 for(const t of baseballTeamDirectory){assert.equal(baseballDirectoryVisual(t.teamId).src,t.sourceUrl);assert.equal(baseballDirectoryVisual(t.teamId).kind,'direct');
 assert.equal(teamVisual({sport:'baseball',league:t.league,source:'demo',demo:true,home:t.zhTW,homeId:t.teamId},'home').src,null);}
 for(const key of ['constructor','__proto__','mlb-team-0','not-real'])assert.equal(baseballDirectoryVisual(key).src,null);
});
test('baseball logos are scoped to two exact CSP paths and never enable API access',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));const csp=cfg.headers[0].headers.find(x=>x.key==='Content-Security-Policy').value;
 assert.ok(csp.includes('https://www.mlbstatic.com/team-logos/'));assert.ok(csp.includes('https://www.tsghawks.com/wp-content/plugins/th-game-schedule/assets/img/'));assert.ok(csp.includes("connect-src https://raw.githubusercontent.com/sas7891322/arena-pulse-nba-feed/main/nba-scores.json"));
 const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8');assert.match(app,/isBaseball\?baseballDirectory\(\)/);assert.match(app,/與下方虛構賽程分開/);
});
