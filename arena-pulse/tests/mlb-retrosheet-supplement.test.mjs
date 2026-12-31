import assert from 'node:assert/strict';import test from 'node:test';import {existsSync} from 'node:fs';
import base from '../public/mlb-retrosheet-2026.mjs';
import {RETRO_ATTRIBUTION} from '../public/mlb-retrosheet-core.mjs';
import {assertRetroSupplement,combineRetro,filterRetroPacks} from '../public/mlb-retrosheet-supplement-core.mjs';
const scopes={regular:['gl2025',2230],wildcard:['glwc',8],division:['gldv',12],league:['gllc',8],world:['glws',4]};
function sample(){
 const packs=[];for(const [kind,[file,count]] of Object.entries(scopes))for(const season of kind==='regular'?[2025]:[2025,2026]){
  const rows=kind==='regular'?base.rows.slice(0,count).map(r=>['2025'+r[0].slice(4),...r.slice(1,8),r[8]?'2025'+r[8].slice(4):null]):Array.from({length:count},(_,i)=>[season+'-'+(kind==='wildcard'?'10-01':kind==='division'?'10-10':kind==='league'?'10-20':'11-01'),String(i%3),['LAD','NYY','BOS','ATL'][Math.floor(i/3)],'HOU',4,2,[4],[2],null]);
  packs.push({season,kind,source:'https://www.retrosheet.org/gamelogs/'+file+'.zip',sha256:'b'.repeat(64),excluded:0,missingLineScores:rows.filter(r=>!r[6].length).length,rows});
 }
 return {schema:'arena-mlb-retrosheet-supplement-v1',dateBasis:'venue-local-date',attribution:RETRO_ATTRIBUTION,observedAt:'2026-12-28T10:00:00Z',packs};
}
test('Two seasons, stage filtering, date selection and never double-counting',()=>{
 const s=assertRetroSupplement(sample()),packs=combineRetro(base,s),total=packs.reduce((n,v)=>n+v.rows.length,0);
 assert.equal(filterRetroPacks(packs,{season:'all',kind:'all'}).rows.length,total);
 assert.equal(filterRetroPacks(packs,{season:'2025',kind:'playoffs'}).rows.length,32);
 assert.equal(filterRetroPacks(packs,{season:'2026',kind:'world',date:'2026-11-01'}).rows.length,4);
 assert.equal(filterRetroPacks(packs,{season:'2025',kind:'regular',month:'02'}).rows.length,0);
 for(const f of [p=>p.packs.pop(),p=>p.packs[1].rows[1]=p.packs[1].rows[0],p=>p.packs[1].rows[0][4]=2,p=>p.packs[1].source='wrong',p=>p.packs[1].rows[0][0]='2024-10-01']){const q=sample();f(q);assert.throws(()=>assertRetroSupplement(q))}
});
const url=new URL('../public/mlb-retrosheet-supplement-data.mjs',import.meta.url);
test('Imported archive is actually validated', {skip:!existsSync(url)},async()=>{const {default:s}=await import(url);const p=combineRetro(base,s);console.log('Validated archive total',p.reduce((n,v)=>n+v.rows.length,0),p.map(v=>[v.season,v.kind,v.rows.length]));});
