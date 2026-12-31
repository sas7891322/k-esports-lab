import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeCpblArchive,normalizeCpblFinal,assertCpblPacket,CPBL_SOURCE} from '../public/baseball-cpbl-source.mjs';
const observedAt='2026-12-27T11:00:00.000Z',row={seasonId:'CPBL-2026-LU',seq:1,type:'taiwan_series',date:'2026-10-17 17:05',homeTeamId:'0MJKt',homeTeam:'味全龍',awayTeamId:'HCHks',awayTeam:'中信兄弟',homeScores:['1','0','0','0','0','0','0','0','0'],awayScores:Array(9).fill('0')};
test('CPBL complete playoff source, exact timezone and runs',()=>{const g=normalizeCpblFinal(row,observedAt);assert.equal(g.startAt,'2026-10-17T09:05:00.000Z');assert.equal(g.homeScore,1);assert.equal(g.awayScore,0);assert.equal(g.half,null);assert.equal(g.homeId,'cpbl-team-AAA');assertCpblPacket(normalizeCpblArchive({source:CPBL_SOURCE,release:'v0.1.1-2026',observedAt,raw:[row]}))});
test('reject unknown names, future date, missing innings and tied source',()=>{for(const bad of [{...row,homeTeam:'未知'},{...row,date:'2026-10-35 17:05'},{...row,homeScores:['2']},{...row,homeScores:row.awayScores}])assert.throws(()=>normalizeCpblFinal(bad,observedAt))});

test('new-year archive supports all six source-mapped teams and rejects unknown IDs',()=>{
 const g=normalizeCpblFinal({...row,seasonId:'CPBL-2027-abc',seq:23,type:'regular',date:'2027-04-03 17:05',homeTeamId:'LH4lt',homeTeam:'台鋼雄鷹',awayTeamId:'TPKQm',awayTeam:'富邦悍將'},'2027-04-05T00:00:00Z');
 assert.equal(g.season,2027);assert.equal(g.homeId,'cpbl-team-AKP');assert.equal(g.awayId,'cpbl-team-AEO');
 assert.throws(()=>normalizeCpblFinal({...row,seasonId:'CPBL-2026-BAD'},observedAt));
 assert.throws(()=>normalizeCpblFinal({...row,date:'2026-12-30 17:05'},observedAt));
});
test('new archive release preserves previously saved finals and rejects duplicate rows',async()=>{
 const {mergeCpblArchive}=await import('../scripts/cpbl-archive-import.mjs');
 const prev=normalizeCpblArchive({source:CPBL_SOURCE,release:'v0.1.1-2026',observedAt,raw:[row]});
 const newRow={...row,seasonId:'CPBL-2027-abc',type:'regular',date:'2027-04-03 17:05'};
 const raw={source:CPBL_SOURCE,release:'v0.1.0-2027',observedAt:'2027-04-05T00:00:00Z',raw:[newRow]};
 const result=mergeCpblArchive(prev,raw);
 assert.equal(result.games.length,2);assert.deepEqual(result.games[0],prev.games[0]);assert.equal(result.games[1].season,2027);
 assert.throws(()=>mergeCpblArchive(prev,{...raw,raw:[newRow,newRow]}));
 assert.throws(()=>mergeCpblArchive(prev,{...raw,raw:[{...newRow,homeScores:['0']}]}));
});

test('verified same-tag revision preserves original final and updates archive fingerprint',async()=>{
 const {mergeCpblArchive}=await import('../scripts/cpbl-archive-import.mjs');
 const old={...normalizeCpblArchive({source:CPBL_SOURCE,release:'v0.1.1-2026',observedAt,raw:[row]}),archiveFingerprint:'a'.repeat(64)};
 const revised={source:CPBL_SOURCE,release:old.release,archiveFingerprint:'b'.repeat(64),observedAt:'2026-12-28T04:00:00Z',raw:[{...row,homeScores:['2',...row.homeScores.slice(1)]}]};
 const p=mergeCpblArchive(old,revised);assert.equal(p.archiveFingerprint,revised.archiveFingerprint);
 assert.equal(p.games[0].homeScore,1);assert.equal(p.games[0].revision.homeScore,2);
 assert.throws(()=>mergeCpblArchive(old,{...revised,archiveFingerprint:undefined}));
 assert.throws(()=>assertCpblPacket({...p,archiveFingerprint:'bad'}));
});
