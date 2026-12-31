import test from 'node:test';
import assert from 'node:assert/strict';
import {footballWindow,mergeFootballRevision,checkFootballRevision} from '../public/football-display-core.mjs';
import {openFootballPreview as base} from '../public/openfootball-preview-data.mjs';
import {activeReview} from '../public/openfootball-preview-core.mjs';
import {footballSnapshotGames,footballDisplayGames,footballSnapshotById} from '../public/football-snapshot.mjs';
const at='2026-12-27T09:00:00.000Z',nextAt='2026-12-28T09:00:00.000Z',rev='a'.repeat(40),reviews=new Set(activeReview.checks.map(c=>c.id));
const sourceRow=base.rows.find(r=>!reviews.has(r[0])&&r[3]>='2026-12-13'&&r[3]<'2026-12-26'&&!r[9]);
const candidate=(rows=base.rows,day='2026-12-27')=>({...base,upstreamCommit:rev,observedDate:day,rows});
const replace=(rows,r)=>rows.map(x=>x[0]===r[0]?r:x);
const score=(row,n)=>{const r=structuredClone(row);r[9]=n;r[11]='source-result';return r};
test('rolling fourteen plus thirty days; unchanged source causes no new deployment',()=>{
 assert.deepEqual(footballWindow('2026-12-27'),{start:'2026-12-13',end:'2027-01-26'});
 assert.equal(mergeFootballRevision(null,candidate(),at),null);
});
test('first source fulltime (including 0:0) stored, later removal/correction held',()=>{
 const first=score(sourceRow,[0,0]),one=mergeFootballRevision(null,candidate(replace(base.rows,first)),at);
 assert.deepEqual(one.rows,[first]);assert.equal(one.held.length,0);assert.equal(checkFootballRevision(one),one);
 for(const newer of [sourceRow,score(sourceRow,[2,0])]){
  const next=mergeFootballRevision(one,candidate(replace(base.rows,newer),'2026-12-28'),nextAt);
  assert.deepEqual(next.rows,[first]);assert.ok(next.held.includes(first[0]));
 }
});
test('unplayed score, official score correction, out-of-window changes are not accepted',()=>{
 const future=base.rows.find(r=>!reviews.has(r[0])&&r[3]>'2026-12-27'&&r[3]<'2027-01-25'&&!r[9]);
 const f=mergeFootballRevision(null,candidate(replace(base.rows,score(future,[1,0]))),at);assert.equal(f.rows.length,0);assert.ok(f.held.includes(future[0]));
 const checked=activeReview.checks.find(r=>r.ft&&r.localDate>='2026-12-13'&&r.localDate<'2026-12-27'),old=base.rows.find(r=>r[0]===checked.id);
 const c=mergeFootballRevision(null,candidate(replace(base.rows,score(old,[99,99]))),at);assert.equal(c.rows.length,0);assert.ok(c.held.includes(old[0]));
 const outside=base.rows.find(r=>!reviews.has(r[0])&&r[3]<'2026-12-13'&&!r[9]);assert.equal(mergeFootballRevision(null,candidate(replace(base.rows,score(outside,[2,1]))),at),null);
});
test('malformed, incomplete, foreign team and duplicate rows fail closed',()=>{
 assert.throws(()=>mergeFootballRevision(null,candidate(base.rows.slice(1)),at));
 const foreign=structuredClone(sourceRow);foreign[7]='other';assert.throws(()=>mergeFootballRevision(null,candidate(replace(base.rows,foreign)),at));
 const duplicate=base.rows.slice();duplicate[0]=duplicate[1];assert.throws(()=>mergeFootballRevision(null,candidate(duplicate),at));
});
test('display revision never changes editorial baseline or grants settlement permission',()=>{
 assert.equal(footballDisplayGames.length,1752);assert.equal(footballSnapshotGames.length,1752);
 assert.ok(footballDisplayGames.every(m=>m.settlementAllowed===false&&!m.demo));
 assert.equal(footballSnapshotGames.filter(m=>m.scoreChecked).length,53);
 assert.equal(footballSnapshotById(sourceRow[0]).homeScore,null);
});
