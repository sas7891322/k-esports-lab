import test from 'node:test';
import assert from 'node:assert/strict';
import {nbaClockPresentation} from '../public/nba-view-core.mjs';
const now=Date.parse('2026-12-26T19:00:30.000Z');
const m={sport:'basketball',league:'NBA',demo:false,status:'live',updatedAt:'2026-12-26T19:00:00.000Z',stage:'第 3 節 · 02:30'};
test('source clock, zero and overtime remain exact, not extrapolated',()=>{
 assert.deepEqual(nbaClockPresentation(m,now),{period:'第 3 節',clock:'02:30',kind:'live',halftime:false});
 assert.equal(nbaClockPresentation({...m,stage:'第 4 節 · 0:00'},now).clock,'0:00');
 assert.equal(nbaClockPresentation({...m,stage:'延長賽 2 · 0:01.7'},now).clock,'0:01.7');
});
test('stale source clock is retained but explicitly classified as stale',()=>{
 assert.deepEqual(nbaClockPresentation(m,now+3600000),{period:'第 3 節',clock:'02:30',kind:'stale',halftime:false});
});
test('missing, invalid, unknown and halftime show no invented clock',()=>{
 for(const stage of ['第 3 節 · 時間未提供','第 3 節 · 99:00','延長賽 1 · 05:01','進行中 · 節次待確認','第 2 節 · 3:99','第 4 節'])assert.equal(nbaClockPresentation({...m,stage},now).clock,null);
 assert.deepEqual(nbaClockPresentation({...m,stage:'中場休息'},now),{period:'中場休息',clock:null,kind:'break',halftime:true});
});
test('non-live, simulated and other sport games never show a live NBA clock',()=>{
 for(const patch of [{status:'final'},{status:'scheduled'},{status:'delayed'},{demo:true},{league:'CBA'},{sport:'football'}])assert.equal(nbaClockPresentation({...m,...patch},now),null);
});
