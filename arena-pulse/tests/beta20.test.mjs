import test from 'node:test';import assert from 'node:assert/strict';
import {demoBaseballImport,demoMlbFixture,convertMlbFixture,parseBaseballCandidate,baseballCandidateJSON,reviewBaseballCandidates,exportBaseballReview} from '../public/baseball-import-core.mjs';
import {nbaPerformance,selectMatches,taipeiDate,listArticles} from '../public/model.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
const sample=demoBaseballImport(),base=JSON.parse(sample.baseline).events,cpbl=JSON.parse(sample.candidate).events,fixture=()=>JSON.parse(demoMlbFixture()),mlb=()=>JSON.parse(convertMlbFixture(demoMlbFixture())).events;
const pack=baseballCandidateJSON;
const compare=(b,c)=>reviewBaseballCandidates(pack(b),pack(c));
const modify=(doc,fn)=>{const x=JSON.parse(doc);fn(x);return JSON.stringify(x)};
test('MLB fixture maps documented fields, Taipei rollover, runs, final missing bottom, doubleheader and scheduled nulls',()=>{
 const [a,b]=parseBaseballCandidate(convertMlbFixture(demoMlbFixture())).events;
 assert.equal(a.league,'MLB');assert.equal(a.homeScore,5);assert.equal(a.awayScore,3);assert.equal(a.innings[8].homeRuns,null);assert.equal(a.date,'2027-03-16');assert.equal(a.time,'00:05');assert.equal(b.gameNumber,2);assert.equal(b.homeScore,null);assert.notEqual(a.id,b.id);assert.equal(a.homeId,b.homeId);
});
test('MLB no live API, refuses real source/teams, malformed state and total, ambiguous live half',()=>{
 for(const patch of [d=>d.source='bdl-mlb',d=>d.demo=false,d=>d.records[0].game.home_team.display_name='Real Team',d=>d.records[0].game.status_state='something',d=>d.records[0].game.home_team_data.runs=100,d=>d.records[0].game.status_state='in_progress',d=>d.records[0].game.date='2027-02-30T00:00:00Z',d=>d.records[1].game.home_team_data={runs:1,inning_scores:[1]}])assert.throws(()=>convertMlbFixture(modify(demoMlbFixture(),patch)));
});
test('MLB explicit half required and placeholder score not invented',()=>{
 const d=fixture(),g=d.records[0].game;g.status_state='in_progress';g.period=2;d.records[0].half='top';g.home_team_data={runs:1,inning_scores:[1]};g.away_team_data={runs:2,inning_scores:[1,1]};
 const a=parseBaseballCandidate(convertMlbFixture(JSON.stringify(d))).events[0];assert.deepEqual(a.progress,{inning:2,half:'top'});assert.equal(a.innings[1].homeRuns,null);
 d.records[0].half='bottom';g.home_team_data={runs:2,inning_scores:[1,1]};assert.equal(parseBaseballCandidate(convertMlbFixture(JSON.stringify(d))).events[0].progress.half,'bottom');
 g.status_state='unknown';assert.throws(()=>convertMlbFixture(JSON.stringify(d)));
});
test('CPBL same ID makeup time update, new doubleheader ID, exact duplicate removed, omitted retained',()=>{
 const r=reviewBaseballCandidates(sample.baseline,sample.candidate);assert.deepEqual(r.summary,{new:1,updated:1,unchanged:0,preserved:1,duplicates:1,total:3});assert.equal(r.changes[0].previous.status,'postponed');assert.equal(r.changes[0].event.date,'2027-03-16');assert.equal(r.warnings.length,0);
});
test('strict candidate header, namespace, team, field, date, size, duplicate conflict',()=>{
 for(const fn of [d=>d.source='cpbl',d=>d.events[0].externalId='demo-baseball-1',d=>d.events[0].homeId='baseball-test-mlb-a',d=>d.events[0].home='非虛構',d=>d.events[0].secret='x',d=>d.events[0].startAt='2027-02-30T00:00:00Z',d=>d.events[0].innings=[{inning:1,awayRuns:0,homeRuns:0,extra:0}],d=>d.events.push({...d.events[0],startAt:'2027-03-20T00:00:00Z'})])assert.throws(()=>parseBaseballCandidate(modify(sample.baseline,fn)));
 assert.throws(()=>parseBaseballCandidate(' '.repeat(256*1024+1)));assert.throws(()=>parseBaseballCandidate(pack([])));assert.equal(parseBaseballCandidate(pack([]),{allowEmpty:true}).events.length,0);
});
test('team identity conflicts, same date same teams/game number blocked, different league allowed',()=>{
 assert.throws(()=>compare(base,[{...cpbl[0],home:'測試隊改名'}]),/TEAM_ID_CONFLICT/);
 assert.throws(()=>compare(base,[{...cpbl[0],homeId:'baseball-test-cpbl-other'}]),/TEAM_NAME_CONFLICT/);
 assert.throws(()=>parseBaseballCandidate(pack([cpbl[0],{...cpbl[0],externalId:'baseball-import-cpbl-conflict'}])),/AMBIGUOUS_GAME/);
 assert.equal(compare(base,mlb()).summary.total,4);
});
test('new ID with postponed predecessor is held, not guessed or exported',()=>{
 const n={...cpbl[0],externalId:'baseball-import-cpbl-newid'};
 const r=compare(base,[n]);assert.equal(r.warnings.length,1);assert.equal(r.summary.preserved,2);assert.throws(()=>exportBaseballReview(pack(base),pack([n]),true),/AMBIGUOUS_MAKEUP/);
});
test('stale, equal-time differing, id/game sequence, invalid status blocked',()=>{
 assert.throws(()=>compare(base,[{...cpbl[0],updatedAt:'2027-03-13T00:00:00Z'}]),/STALE_REVISION/);
 assert.throws(()=>compare(base,[{...cpbl[0],updatedAt:base[0].updatedAt}]),/REVISION_CONFLICT/);
 assert.throws(()=>compare(base,[{...cpbl[0],gameNumber:2}]),/IDENTITY_CONFLICT/);
 const a=mlb()[0];assert.throws(()=>compare([a],[{...a,status:'scheduled',homeScore:null,awayScore:null,innings:[],updatedAt:'2027-03-17T00:00:00Z'}]),/STATUS_REGRESSION/);
});
test('final score or line correction rejected, unchanged revision allowed',()=>{
 const a=mlb()[0],updatedAt='2027-03-17T00:00:00Z';
 const innings=a.innings.map((x,i)=>i===0?{...x,homeRuns:x.homeRuns+1}:x);
 assert.throws(()=>compare([a],[{...a,innings,homeScore:a.homeScore+1,updatedAt}]),/TERMINAL_CORRECTION/);
 const changed=a.innings.map((x,i)=>i===0?{...x,homeRuns:0}:i===1?{...x,homeRuns:1}:x);
 assert.throws(()=>compare([a],[{...a,innings:changed,updatedAt}]),/TERMINAL_CORRECTION/);
 assert.equal(compare([a],[{...a,updatedAt}]).summary.updated,1);
});
test('suspended game resume preserves original time, score and completed innings',()=>{
 const a={...mlb()[0],status:'suspended',homeScore:1,awayScore:1,progress:{inning:2,half:'top'},innings:[{inning:1,awayRuns:1,homeRuns:1},{inning:2,awayRuns:0,homeRuns:null}]};
 const b={...a,status:'live',awayScore:2,progress:{inning:2,half:'bottom'},innings:[a.innings[0],{inning:2,awayRuns:1,homeRuns:0}],updatedAt:'2027-03-16T02:00:00Z'};
 assert.equal(compare([a],[b]).summary.updated,1);
 assert.throws(()=>compare([a],[{...b,startAt:'2027-03-15T17:05:00Z'}]),/STARTED_TIME_CHANGE/);
 assert.throws(()=>compare([a],[{...b,awayScore:0,innings:[{inning:1,awayRuns:0,homeRuns:1},{inning:2,awayRuns:0,homeRuns:0}]}]),/SCORE_REGRESSION/);
 assert.throws(()=>compare([a],[{...b,awayScore:2,innings:[{inning:1,awayRuns:0,homeRuns:1},{inning:2,awayRuns:2,homeRuns:0}]}]),/INNING_CORRECTION/);
 assert.throws(()=>compare([b],[{...a,status:'live',updatedAt:'2027-03-16T03:00:00Z'}]),/SCORE_REGRESSION/);
 const c={...b,updatedAt:'2027-03-16T03:00:00Z',homeScore:2,awayScore:3,innings:[b.innings[0],{inning:2,awayRuns:2,homeRuns:1}]};assert.throws(()=>compare([b],[c]),/INNING_CORRECTION/);
});
test('export requires affirmative review, stays pending and no public model or provider permissions change',()=>{
 const before=nbaPerformance(),d=taipeiDate(),games=selectMatches({sport:'baseball',date:d}),lol=selectMatches({sport:'lol',date:d});
 assert.throws(()=>exportBaseballReview(sample.baseline,sample.candidate),/REVIEW_REQUIRED/);
 const p=JSON.parse(exportBaseballReview(sample.baseline,sample.candidate,true));assert.equal(p.publication,'not-approved-not-published');assert.equal(p.merged.length,3);
 assert.deepEqual(selectMatches({sport:'baseball',date:d}),games);assert.deepEqual(selectMatches({sport:'lol',date:d}),lol);assert.deepEqual(nbaPerformance(),before);assert.ok(listArticles().every(a=>!a.matchId.includes('baseball')));
 for(const source of ['bdl-mlb','cpbl','retrosheet'])assert.throws(()=>assertSourceAllowed(source,'offline-test'));
});
test('review UI gates export, invalidates edits, supports both fixture pathways, refuses ambiguous makeup',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)};
 globalThis.document={getElementById:get,createElement:mk};
 try{await import('../public/baseball-review.mjs');get('cpbl-sample').handlers.click();get('validate').handlers.click();assert.match(get('review-status').textContent,/驗證通過/);assert.equal(get('review-export').disabled,true);
 get('review-confirm').checked=true;get('review-confirm').handlers.change();assert.equal(get('review-export').disabled,false);get('candidate-json').handlers.input();assert.equal(get('review-export').disabled,true);
 get('candidate-json').value=pack([{...cpbl[0],externalId:'baseball-import-cpbl-newid'}]);get('validate').handlers.click();assert.match(get('review-status').textContent,/補賽/);assert.equal(get('review-confirm').disabled,true);
 get('mlb-sample').handlers.click();get('convert').handlers.click();assert.match(get('review-status').textContent,/轉換完成/);get('validate').handlers.click();assert.match(get('review-status').textContent,/驗證通過/);
 get('mlb-json').value='bad';get('convert').handlers.click();assert.equal(get('candidate-json').value,'');assert.equal(get('review-export').disabled,true);
 }finally{delete globalThis.document}
});
