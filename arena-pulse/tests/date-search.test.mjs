import test from 'node:test';import assert from 'node:assert/strict';import {existsSync} from 'node:fs';
import {validSearchDate,archiveQueryDate,dateCenterHref,liveDateHref,archiveDateHref,nbaSeasonOn,footballSeasonOn,footballCandidateYears,selectedGroups,groupFromSport,shiftDate,searchRows} from '../public/date-search-core.mjs';
import {readDateGroup} from '../public/date-search-data.mjs';
test('date routing validates date, keeps requested scope, and preserves season boundaries',()=>{
 assert.equal(validSearchDate('2025-02-30'),false);assert.equal(validSearchDate('2024-02-29'),true);
 assert.equal(nbaSeasonOn('2025-01-10'),2024);assert.equal(footballSeasonOn('2025-08-10'),2025);
 assert.equal(shiftDate('2024-02-29',1),'2024-03-01');assert.equal(shiftDate('1871-01-01',-1),'1871-01-01');
 assert.deepEqual(selectedGroups('baseball'),['mlb','cpbl']);assert.equal(groupFromSport('baseball','CPBL'),'cpbl');
 assert.equal(dateCenterHref('2025-08-16','baseball'),'/date-search.html?date=2025-08-16&sport=baseball');
 assert.equal(liveDateHref('2025-08-16','mlb'),'/#home?date=2025-08-16&sport=baseball&league=MLB&status=all');
 assert.equal(archiveQueryDate('?date=2025-08-16','2025-01-01','2026-12-31'),'2025-08-16');
 assert.equal(archiveQueryDate('?date=2024-02-30','2010-01-01','2026-12-31'),'');
 assert.equal(archiveDateHref('football','2020-08-01',2019),'/football-archive.html?date=2020-08-01&season=2019');
 assert.deepEqual(footballCandidateYears('2020-08-01',{seasons:{2019:{first:'2019-08-01',last:'2020-08-02'},2020:{first:'2020-08-01',last:'2021-05-01'}}}),[2019,2020]);
 assert.equal(searchRows([{left:'台北球隊',right:'Team B',league:'LCK'}],'team b').length,1);
});
test('NBA cross-date query separates confirmed Taiwan date and source date, never shows pending as final',async()=>{
 const mock={season:2025,games:[{id:1,startAt:'2025-12-02T23:00:00Z',sourceDate:'2025-12-02',status:'final',stage:'例行賽',home:{id:1,name:'Boston Celtics'},away:{id:2,name:'Miami Heat'},homeScore:108,awayScore:100},{id:2,startAt:null,sourceDate:'2025-12-03',status:'final',stage:'例行賽',home:{id:1,name:'Boston Celtics'},away:{id:2,name:'Miami Heat'},homeScore:111,awayScore:108},{id:3,startAt:null,sourceDate:'2025-12-03',status:'scheduled',stage:'例行賽',home:{id:1,name:'Boston Celtics'},away:{id:2,name:'Miami Heat'},homeScore:null,awayScore:null}],conflicts:[]};
 const p=await readDateGroup('nba','2025-12-03',{today:'2026-12-28',nbaRead:async y=>{assert.equal(y,2025);return {archive:mock,source:'worker'}}});assert.equal(p.state,'ready');assert.deepEqual(p.rows.map(r=>r.basis),['taipei','source']);assert.equal(p.rows[0].time,'07:00');
 const missing=await readDateGroup('nba','2010-01-01',{today:'2026-12-28',nbaClassicRead:async()=>null,nbaRead:async()=>({archive:null,source:'missing'})});assert.equal(missing.state,'missing');
});
test('future and unavailable scopes explicitly distinguish missing coverage',async()=>{assert.equal((await readDateGroup('cpbl','2024-08-01',{today:'2026-12-28'})).state,'outside');assert.equal((await readDateGroup('football','2026-12-31',{today:'2026-12-28'})).state,'future');assert.equal((await readDateGroup('lol','2010-01-01',{today:'2026-12-28'})).state,'outside')});
const has=existsSync(new URL('../public/football-archive-index.mjs',import.meta.url))&&existsSync(new URL('../public/cpbl-history-data.mjs',import.meta.url));
test('cross-date query reconciles actual stored results and original date bases independently',{skip:!has},async()=>{
 const d='2025-08-16',scope=['mlb','cpbl','football','lol'],packets=await Promise.all(scope.map(k=>readDateGroup(k,d,{today:'2026-12-28'})));
 const [{default:extra},{default:cpbl},{default:football},{default:lol}]=await Promise.all([import('../public/mlb-retrosheet-supplement-data.mjs'),import('../public/cpbl-history-data.mjs'),import('../public/football-archive-season-2025.mjs'),import('../public/lol-archive-year-2025.mjs')]);const counts=[extra.packs.filter(x=>x.season===2025).flatMap(x=>x.rows).filter(r=>r[0]===d).length,cpbl.rows.filter(r=>r[3]===d).length,football.rows.filter(r=>r[1]===d).length,lol.rows.filter(r=>r[2]===d).length];
 for(let i=0;i<scope.length;i++){const p=packets[i];assert.equal(p.state,'ready',scope[i]);assert.equal(p.rows.length,counts[i],scope[i]);assert.ok(p.rows.length>0,scope[i]);assert.ok(p.rows.every(r=>r.basis===(i===0||i===2?'source':'taipei')&&r.score.every(Number.isInteger)&&r.href.includes('date='+d)));}
 console.log('Actual 2025-08-16 history results',JSON.stringify(Object.fromEntries(scope.map((g,i)=>[g,counts[i]]))));
});

