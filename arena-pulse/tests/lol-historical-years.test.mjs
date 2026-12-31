import assert from 'node:assert/strict';import test from 'node:test';import {existsSync} from 'node:fs';
import {archiveYears,historicalLeagues,assertLolYearsIndex,assertLolHistoricalYear,archiveIndexStats} from '../public/lol-archive-years-core.mjs';
import {filterLol2026Archive,archiveTeams} from '../public/lol-2026-archive-core.mjs';
function fixture(){
 const years={};for(const y of archiveYears){const n=y===2014?300:y===2015?600:800,counts=Object.fromEntries(historicalLeagues.map((l,i)=>[l,i<4?n/4:0]));years[y]={season:y,file:'https://chaincc.lol/data/chaincc-teams-'+y+'.csv.gz',sha256:'a'.repeat(64),count:n,rejected:3,excluded:0,sourceGames:n+3,unselectedTeamRows:1,counts,earliest:y+'-01-02',latest:y+'-01-02'}}
 const h={source:'https://chaincc.lol/free/data',license:'CC BY 4.0',dateBasis:'source-utc-interpreted-to-taipei',observedAt:'2026-12-28T12:00:00Z'};
 return {schema:'arena-lol-history-year-index-v1',...h,years};
}
test('Historic competition labels and exact year validation, mismatched manifests fail',()=>{
 const i=assertLolYearsIndex(fixture()),m=i.years[2014],rows=historicalLeagues.slice(0,4).flatMap(l=>Array.from({length:75},(_,n)=>['chaincc:2014:'+l+':'+n,l,'2014-01-02',1,'A','B','a']));
 const p={...i,...m,schema:'arena-lol-history-year-v1',rows};assertLolHistoricalYear(p,i,2014);assert.equal(archiveIndexStats(i).total,8900);assert.equal(filterLol2026Archive(p,{league:historicalLeagues[0]}).length,75);assert.deepEqual(archiveTeams(p,historicalLeagues[0]),['A','B']);assert.ok(historicalLeagues.includes('LMS'));
 for(const corrupt of [{...p,rows:rows.slice(1)},{...p,rows:[rows[0],...rows.slice(0,-1)]},{...p,season:2015},{...p,rows:[[...rows[0].slice(0,2),'2014-02-30',...rows[0].slice(3)],...rows.slice(1)]}])assert.throws(()=>assertLolHistoricalYear(corrupt,i,2014));
});
const url=new URL('../public/lol-archive-years-index.mjs',import.meta.url);
test('Actual source archive validates every year and exact sum',{skip:!existsSync(url)},async()=>{const {default:i}=await import(url);assertLolYearsIndex(i);let n=0;for(const y of archiveYears){const {default:p}=await import('../public/lol-archive-year-'+y+'.mjs');assertLolHistoricalYear(p,i,y);n+=p.rows.length}assert.equal(n,archiveIndexStats(i).total);console.log('Validated all historical LoL years',n)});
