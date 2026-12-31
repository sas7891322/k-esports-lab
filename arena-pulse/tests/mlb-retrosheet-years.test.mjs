import assert from 'node:assert/strict';import test from 'node:test';import {existsSync} from 'node:fs';
import {RETRO_ATTRIBUTION} from '../public/mlb-retrosheet-core.mjs';import {olderYears,assertOlderIndex,assertOlderYear,olderArchiveStats,historicalClub} from '../public/mlb-retrosheet-years-core.mjs';
const stages=['regular','wildcard','division','league','world'];
function index(){const years=Object.fromEntries(olderYears.map(y=>[y,stages.map(kind=>({kind,source:'https://www.retrosheet.org/gamelogs/'+(kind==='regular'?(y<2020?'gl2010_19':'gl2020_26'):({wildcard:'glwc',division:'gldv',league:'gllc',world:'glws'})[kind])+'.zip',sha256:'a'.repeat(64),excluded:0,missingLineScores:0,count:kind==='regular'?(y===2020?898:2430):kind==='wildcard'?(y<2012?0:y===2020?18:y<=2021?2:9):kind==='division'?16:kind==='league'?10:6}))]));return {schema:'arena-mlb-retrosheet-years-index-v1',dateBasis:'venue-local-date',attribution:RETRO_ATTRIBUTION,observedAt:'2026-12-28T12:00:00Z',years}}
test('Old seasons index, coverage bounds, franchise labels and source hash checks',()=>{
 const p=assertOlderIndex(index());assert.ok(olderArchiveStats(p).total>34000);assert.equal(p.years[2010][1].count,0);assert.equal(p.years[2020][0].count,898);
 for(const alter of [p=>delete p.years[2019],p=>p.years[2011][1].count=2,p=>p.years[2020][0].count=2430,p=>p.years[2011][0].sha256='b'.repeat(64),p=>p.years[2018][0].source='wrong']){const q=index();alter(q);assert.throws(()=>assertOlderIndex(q))}
 assert.equal(historicalClub('ATH',2024).name,'奧克蘭運動家');assert.equal(historicalClub('CLE',2021).name,'克里夫蘭印地安人');assert.equal(historicalClub('MIA',2011).name,'佛羅里達馬林魚');assert.equal(historicalClub('CLE',2022).historic,false);
});
const url=new URL('../public/mlb-retrosheet-years-index.mjs',import.meta.url);
test('Actual published older archive verifies every year and index total',{skip:!existsSync(url)},async()=>{
 const {default:i}=await import(url);assertOlderIndex(i);let n=0;
 for(const y of olderYears){const {default:p}=await import('../public/mlb-retrosheet-year-'+y+'.mjs');const packs=assertOlderYear(p,i,y);n+=packs.reduce((a,b)=>a+b.rows.length,0)}
 assert.equal(n,olderArchiveStats(i).total);console.log('Validated historical archive 2010–2024:',n);
});
