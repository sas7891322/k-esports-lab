import test from 'node:test';import assert from 'node:assert/strict';
import {readDateGroup} from '../public/date-search-data.mjs';
import {combineCpblHistory} from '../public/cpbl-history-maintenance.mjs';
import {footballCurrentRows,lolSavedSeriesRows} from '../public/current-history-core.mjs';
const day='2027-05-03',today='2027-05-05';
test('future-season MLB history reads existing day cache once and shows only completed real scores',async()=>{
 const g={id:'mlb:1',date:day,status:'final',type:'regular',homeId:'mlb-team-109',awayId:'mlb-team-133',homeScore:3,awayScore:1};
 let calls=0;
 const opts={today,mlbDayRead:async d=>{calls++;assert.equal(d,day);return {games:[g,{...g,id:'mlb:2',status:'scheduled'},{...g,id:'mlb:3',type:'spring_training'}]}}};
 const p=await readDateGroup('mlb',day,opts);assert.equal(p.state,'ready');assert.equal(p.rows.length,1);assert.equal(p.rows[0].basis,'taipei');assert.deepEqual(p.rows[0].score,[3,1]);assert.equal(calls,1);
 assert.equal((await readDateGroup('mlb','2027-05-06',opts)).state,'future');assert.equal(calls,1);
});
test('football uses verified source final and nonduplicate worker backup, preserves distinct date bases',async()=>{
 const g={id:'f1',sourceDate:'2026-12-27',date:'2026-12-28',status:'final',league:'EPL',home:'A',away:'B',homeScore:2,awayScore:0,scoreChecked:true};
 const w={...g,id:'f2',sportscore:{status:'final'},footballIntegrity:{scoreState:'conflict'}};
 const f=footballCurrentRows([g],[{...g,sportscore:{status:'final'}},w],g.date);
 assert.equal(f.length,1);assert.equal(f[0].id,'f2');assert.match(f[0].detail,/異動待核對/);
 const p=await readDateGroup('football',g.sourceDate,{today:g.date,footballCurrentRead:async()=>({fixtures:[g],workerRows:[],available:false})});assert.equal(p.rows[0].basis,'source');
});
test('LoL series results and map results are independent after 2026; excludes live and invalid finals',async()=>{
 const g={id:'l1',date:day,a:'A',b:'B',status:'final',aScore:2,bScore:1,bestOf:3,league:'LCK'};
 const p=await readDateGroup('lol',day,{today,lolSeriesRead:async()=>[g,{...g,id:'l2',status:'live'},{...g,id:'l3',aScore:1}]});assert.equal(p.state,'ready');assert.equal(p.rows.length,0);assert.equal(p.seriesRows.length,1);
 assert.equal(lolSavedSeriesRows([{...g,id:'l4',date:null,sourceDate:day}],day)[0].basis,'source');
});
test('CPBL retained seasons combine without overwriting historical identities or accepting invalid assets or future scores',()=>{
 const hash='a'.repeat(64),release='v1.0.0-2027',r=['CPBL-2027-ABC',1,'regular',day,'18:35','ACN','ADD',2,1,[2,0,0,0,0,0,0,0],[1,0,0,0,0,0,0,0,0]];
 const y={year:2027,release,source:'https://github.com/rebas-tw/rebas.tw-open-data/releases/tag/'+release,fingerprint:hash,observedAt:'2027-05-04T01:00:00Z',conflicts:0,added:1,rows:[r],assets:[{kind:'regular',name:'CPBL-2027-OpenData.zip',sha256:hash,sourceRows:1,accepted:1,excluded:0}]};
 const p={schema:'arena-cpbl-maintained-v1',baselineFingerprint:hash,years:{2027:y}};
 assert.deepEqual(combineCpblHistory({rows:[]},p).rows,[r]);
 assert.throws(()=>combineCpblHistory({rows:[r]},p),/duplicate/);
 assert.throws(()=>combineCpblHistory({rows:[]},{...p,years:{2027:{...y,assets:[{...y.assets[0],sha256:'bad'}]}}}),/asset/);
 assert.throws(()=>combineCpblHistory({rows:[]},{...p,years:{2027:{...y,observedAt:'2027-05-02T01:00:00Z'}}}),/result/);
});
