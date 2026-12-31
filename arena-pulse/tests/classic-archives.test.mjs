import test from 'node:test';import assert from 'node:assert/strict';import {existsSync} from 'node:fs';
import {assertClassicIndex,assertClassicYear,classicYears,classicStats,readClassicYear,readClassicIndex} from '../public/mlb-classic-core.mjs';
import {assertNbaClassicIndex,assertNbaClassicYear,nbaClassicYears,readNbaClassicIndex,readNbaClassicYear} from '../public/nba-classic-core.mjs';
import {readDateGroup} from '../public/date-search-data.mjs';
import {validSearchDate,archiveDateHref,historyScope} from '../public/date-search-core.mjs';
test('classic archive boundaries and explicit source date scopes',()=>{
 assert.equal(classicYears.length,139);assert.equal(nbaClassicYears.length,69);assert.ok(validSearchDate('1871-05-04'));assert.equal(historyScope('nba','1900-04-10'),false);assert.ok(historyScope('mlb','1871-05-04'));assert.match(archiveDateHref('nba','1946-11-01'),/^\/nba-classic.html\?/);assert.match(archiveDateHref('nba','2016-11-01'),/^\/nba-seasons.html\?/);
 assert.throws(()=>assertClassicIndex({}),/Invalid/);assert.throws(()=>assertNbaClassicIndex({}),/Invalid/);
});
const hasMlb=existsSync(new URL('../public/mlb-classic-index.mjs',import.meta.url)),hasNba=existsSync(new URL('../public/nba-classic-index.mjs',import.meta.url));
test('all 139 original historical MLB seasons pass manifests, scores and date identities',{skip:!hasMlb},async()=>{
 const index=await readClassicIndex();let count=0;for(const year of classicYears){const p=await readClassicYear(year);count+=p.packs.reduce((n,v)=>n+v.rows.length,0)}
 const stats=classicStats(index);assert.equal(count,stats.count);assert.ok(count>150000);assert.ok(stats.ties>0);
 const p=await readClassicYear(1871),d=p.packs[0].rows[0][0];const r=await readDateGroup('mlb',d,{today:'2026-12-28'});assert.equal(r.state,'ready');assert.ok(r.rows.length>0&&r.rows.every(x=>x.basis==='source'));console.log('MLB classic coverage',JSON.stringify(stats),'first',d);
});
test('all 69 historical NBA seasons cross-check two-source-row match facts',{skip:!hasNba},async()=>{
 const index=await readNbaClassicIndex();let count=0;for(const y of nbaClassicYears){const p=await readNbaClassicYear(y);count+=p.rows.length}
 assert.ok(count>50000&&count<65000);const p=await readNbaClassicYear(1946),r=p.rows.find(x=>x[1]==='1946-11-01');assert.ok(r);const q=await readDateGroup('nba','1946-11-01',{today:'2026-12-28',nbaRead:async()=>{throw Error('No external read needed')}});assert.equal(q.state,'ready');assert.ok(q.rows.some(x=>x.score.includes(66)&&x.score.includes(68)&&x.basis==='source'));console.log('NBA classic coverage',count,'games',index.years[1946].earliest,index.years[2014].latest);
});
