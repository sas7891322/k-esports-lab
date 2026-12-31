import assert from 'node:assert/strict';
import {test} from 'node:test';
import {existsSync} from 'node:fs';
import {lolSourceLeagues} from '../public/lol-schedule-core.mjs';
import {assertLol2026Archive,filterLol2026Archive,archiveTeams} from '../public/lol-2026-archive-core.mjs';
function fixture(){
 const counts=Object.fromEntries(lolSourceLeagues.map((l,i)=>[l,i<8?200:0]));
 const rows=lolSourceLeagues.slice(0,8).flatMap((l,i)=>Array.from({length:200},(_,n)=>['chaincc:2026:'+i+':'+n,l,n%2?'2026-01-02':'2026-02-01',1,'Team '+i,'Opponent '+i,n%2?'a':'b']));
 return {schema:'arena-lol-history-2026-v1',season:2026,source:'https://chaincc.lol/free/data',file:'https://chaincc.lol/data/chaincc-teams-2026.csv.gz',license:'CC BY 4.0',dateBasis:'source-utc-interpreted-to-taipei',observedAt:'2026-12-28T00:00:00Z',sha256:'a'.repeat(64),sourceGames:1602,rejected:1,excluded:1,counts,rows};
}
test('LoL full-year archive validates and filters maps, without inferring series',()=>{
 const p=assertLol2026Archive(fixture());assert.equal(filterLol2026Archive(p,{league:'LCK',month:'01'}).length,100);assert.equal(filterLol2026Archive(p,{date:'2026-02-01',team:'Team 0',search:'OPPONENT'}).length,100);assert.equal(filterLol2026Archive(p,{team:'unknown'}).length,0);assert.deepEqual(archiveTeams(p,'LCK'),['Opponent 0','Team 0']);assert.equal(filterLol2026Archive(p)[0][2],'2026-02-01');
 for(const alter of [p=>p.rows[1][0]=p.rows[0][0],p=>p.rows[0][6]='unknown',p=>p.rows[0][2]='2026-02-30',p=>p.counts.LCK++,p=>p.sourceGames++,p=>p.rows[0][2]='2026-12-31']){const q=fixture();alter(q);assert.throws(()=>assertLol2026Archive(q))}
});
const url=new URL('../public/lol-2026-archive-data.mjs',import.meta.url);
test('LoL archive actual imported records', {skip:!existsSync(url)},async()=>{const {default:p}=await import(url);assertLol2026Archive(p);assert.equal(filterLol2026Archive(p).length,p.rows.length);assert.equal(filterLol2026Archive(p,{league:'LCK'}).length,p.counts.LCK);console.log('Verified actual LoL archive:',p.rows.length,p.counts)});
