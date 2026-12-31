import test from 'node:test';import assert from 'node:assert/strict';
import {RETRO_SOURCE,RETRO_ATTRIBUTION,assertRetroPacket,filterRetro} from '../public/mlb-retrosheet-core.mjs';
import {baseballTeamDirectory} from '../public/baseball-direct-logo-sources.mjs';
// Synthetic rows are confined to test fixtures.
const codes=baseballTeamDirectory.filter(x=>x.league==='MLB').map(x=>x.abbreviation);
const rows=Array.from({length:2230},(_,i)=>{const date=new Date(Date.UTC(2026,2,25+Math.floor(i/30))).toISOString().slice(0,10),j=i%30;return [date,'0',codes[j],codes[(j+1)%30],3,2,[1,2,null],[2,0],null]});
const p={schema:'arena-mlb-retrosheet-v1',season:2026,source:RETRO_SOURCE,attribution:RETRO_ATTRIBUTION,dateBasis:'venue-local-date',observedAt:'2026-12-28T10:00:00Z',sha256:'a'.repeat(64),excluded:0,missingLineScores:0,rows};
test('valid historical rows preserve local date and doubleheader identity',()=>{
 assert.equal(assertRetroPacket(p).rows.length,2230);const found=filterRetro(p,{date:'2026-03-25',team:codes[0]});assert.equal(found.length,2);
 assert.ok(filterRetro(p,{month:'2026-04'}).every(r=>r[0].startsWith('2026-04')));
});
test('invalid duplicate, fabricated score, attribution or incomplete archive rejected',()=>{
 for(const corrupt of [{...p,rows:[...rows,rows[0]]},{...p,dateBasis:'taiwan'},{...p,attribution:'x'},{...p,rows:rows.slice(0,100)},{...p,rows:[[...rows[0].slice(0,6),[9],rows[0][7],null],...rows.slice(1)]}])assert.throws(()=>assertRetroPacket(corrupt));
});

test('published module matches validated source JSON exactly',async()=>{
 const {readFileSync}=await import('node:fs');const {default:packet}=await import('../public/mlb-retrosheet-2026.mjs');
 assert.deepEqual(assertRetroPacket(packet),JSON.parse(readFileSync(new URL('../public/mlb-retrosheet-2026.json',import.meta.url),'utf8')));
});
