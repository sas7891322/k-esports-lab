import test from 'node:test';import assert from 'node:assert/strict';
import {demoFootballImport,parseFootballCandidate,footballCandidateJSON,reviewFootballCandidates,exportFootballReview,footballReviewHref,MAX_FOOTBALL_BYTES} from '../public/football-import-core.mjs';
import {selectMatches,taipeiDate,nbaPerformance,listArticles} from '../public/model.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
const sample=demoFootballImport(),base=JSON.parse(sample.baseline).events,cand=JSON.parse(sample.candidate).events,[pl,pd,bl,fl]=base,[plNext,,sa,blNext]=cand;
const pack=footballCandidateJSON,review=(b,c)=>reviewFootballCandidates(pack(b),pack(c)),newer='2027-03-15T21:15:00+08:00';
test('five league candidate summary, exact repeats dedupe, preserved baseline and final draw',()=>{
 const r=reviewFootballCandidates(sample.baseline,sample.candidate);
 assert.deepEqual(r.summary,{new:1,updated:2,unchanged:1,preserved:1,duplicates:1,total:5});
 assert.equal(r.merged.find(e=>e.league==='德甲').homeScore,1);assert.equal(r.merged.find(e=>e.league==='德甲').awayScore,1);assert.equal(r.merged.find(e=>e.league==='法甲').status,'live');
 const reversed={...bl,halfTime:{away:0,home:1},progress:{added:0,minute:55,phase:'second'}};
 assert.equal(parseFootballCandidate(pack([bl,reversed])).duplicates,1);
 assert.throws(()=>parseFootballCandidate(pack([bl,{...bl,homeScore:2}])),/DUPLICATE_CONFLICT/);
});
test('source, exact schema, identity namespaces, explicit fictional names and season boundaries',()=>{
 for(const patch of [{league:'MLS'},{season:'2026-28'},{season:'2025-26'},{externalId:'football-import-pl-1'},{home:'Real Team'},{homeId:'real-1'},{away:bl.home},{updatedAt:'2027-03-14T19:00:00+08:00'}])assert.throws(()=>parseFootballCandidate(pack([{...bl,...patch}])));
 for(const fn of [o=>o.source='football-data',o=>o.demo=false,o=>o.events[0].extra=true,o=>o.events[0].progress.other='x',o=>o.version=2]){const d=JSON.parse(pack([bl]));fn(d);assert.throws(()=>parseFootballCandidate(JSON.stringify(d)))}
 assert.throws(()=>parseFootballCandidate(pack([])),/ROW_LIMIT/);assert.equal(parseFootballCandidate(pack([]),{allowEmpty:true}).events.length,0);
 assert.throws(()=>parseFootballCandidate(' '.repeat(MAX_FOOTBALL_BYTES+1)),/SIZE_LIMIT/);assert.throws(()=>parseFootballCandidate(pack(Array(101).fill(pl))),/ROW_LIMIT/);
});
test('duplicate fixture ID cannot evade by moved date, changed round or reversed sides in same round',()=>{
 const clone={...plNext,externalId:'football-import-pl-new'};
 assert.throws(()=>review([pl],[clone]),/AMBIGUOUS_FIXTURE/);
 assert.throws(()=>review([pl],[{...clone,round:26}]),/AMBIGUOUS_FIXTURE/);
 const reversed={...clone,home:pl.away,away:pl.home,homeId:pl.awayId,awayId:pl.homeId};
 assert.throws(()=>review([pl],[reversed]),/AMBIGUOUS_FIXTURE/);
 assert.equal(review([pl],[{...reversed,round:30}]).merged.length,2);
 assert.equal(review([pl],[plNext]).merged.length,1);
 assert.throws(()=>review([pl],[{...clone,away:'測試隊英丙',awayId:'football-test-pl-c'}]),/AMBIGUOUS_FIXTURE/);
});
test('team alias/ID conflicts and identity mutation are blocked',()=>{
 assert.throws(()=>review([pl],[{...plNext,home:'測試隊英丙'}]),/TEAM_ID_CONFLICT/);
 assert.throws(()=>review([pl],[{...plNext,homeId:'football-test-pl-c'}]),/TEAM_NAME_CONFLICT/);
 assert.throws(()=>review([pl],[{...plNext,round:26}]),/IDENTITY_CONFLICT/);
});
test('stale, equal-revision conflict, invalid state regression and terminal correction',()=>{
 assert.throws(()=>review([pl],[{...plNext,updatedAt:'2027-03-13T00:00:00+08:00'}]),/STALE_REVISION/);
 assert.throws(()=>review([pl],[{...plNext,updatedAt:pl.updatedAt}]),/REVISION_CONFLICT/);
 assert.throws(()=>review([bl],[{...bl,status:'scheduled',homeScore:null,awayScore:null,halfTime:null,progress:null,updatedAt:newer}]),/STATUS_REGRESSION/);
 assert.throws(()=>review([blNext],[{...blNext,homeScore:2,updatedAt:newer}]),/TERMINAL_CORRECTION/);
 assert.throws(()=>review([{...pl,status:'cancelled'}],[plNext]),/STATUS_REGRESSION/);
});
test('known score, half time, game clock and kickoff monotonic; suspended can resume',()=>{
 const n={...bl,updatedAt:newer};
 assert.throws(()=>review([bl],[{...n,startAt:'2027-03-15T18:10:00+08:00'}]),/STARTED_TIME_CHANGE/);
 assert.throws(()=>review([bl],[{...n,homeScore:0,halfTime:{home:0,away:0}}]),/SCORE_REGRESSION/);
 assert.throws(()=>review([bl],[{...n,halfTime:null}]),/HALF_TIME_CORRECTION/);
 assert.throws(()=>review([bl],[{...n,progress:{phase:'second',minute:54,added:0}}]),/PROGRESS_REGRESSION/);
 assert.throws(()=>review([bl],[{...n,status:'suspended',progress:null}]),/PROGRESS_REGRESSION/);
 const late={...bl,progress:{phase:'second',minute:90,added:3}};
 assert.throws(()=>review([late],[{...n,progress:{phase:'second',minute:90,added:2}}]),/PROGRESS_REGRESSION/);
 const suspended={...bl,status:'suspended'};
 assert.equal(review([suspended],[{...n,progress:{phase:'second',minute:56,added:0}}]).changes[0].type,'updated');
 const first={...bl,halfTime:null,progress:{phase:'first',minute:42,added:0}};
 assert.throws(()=>review([first],[{...n,halfTime:{home:0,away:0}}]),/HALF_TIME_CORRECTION/);
 const unknownHalf={...bl,halfTime:null};
 assert.throws(()=>review([unknownHalf],[{...n,homeScore:2,halfTime:{home:2,away:0}}]),/HALF_TIME_CORRECTION/);
});
test('export pending only, source gating and existing sports/analysis untouched',()=>{
 const d=taipeiDate(),before=selectMatches({sport:'football',date:d}),performance=nbaPerformance(),articles=listArticles();
 assert.throws(()=>exportFootballReview(sample.baseline,sample.candidate),/REVIEW_REQUIRED/);
 const p=JSON.parse(exportFootballReview(sample.baseline,sample.candidate,true));assert.equal(p.publication,'not-approved-not-published');assert.equal(p.merged.length,5);assert.equal(p.candidate.length,4);
 for(const s of ['football-data','openfootball','api-football'])assert.throws(()=>assertSourceAllowed(s,'offline-test'));
 assert.deepEqual(selectMatches({sport:'football',date:d}),before);assert.deepEqual(nbaPerformance(),performance);assert.deepEqual(listArticles(),articles);
});
test('navigation validates allowed date/status/league',()=>{
 const url=footballReviewHref('2026-12-26','pending','義甲');assert.equal(new URL(url,'https://example.com').searchParams.get('league'),'義甲');assert.throws(()=>footballReviewHref('2026-12-26','all','MLS'));assert.throws(()=>footballReviewHref('x','all','all'));
});
test('UI gates confirmation/export, edits invalidate, ambiguous fixture blocked, navigation context',async()=>{
 const els=new Map(),mk=()=>({value:'',checked:false,disabled:false,handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)};
 globalThis.document={getElementById:get,createElement:mk};globalThis.location={search:'?date=2026-12-26&status=pending&league='+encodeURIComponent('義甲')};
 try{await import('../public/football-review.mjs');assert.match(get('return-football').href,/status=pending&league=/);get('football-sample').handlers.click();get('validate').handlers.click();assert.match(get('review-status').textContent,/驗證通過/);assert.equal(get('review-export').disabled,true);
 get('review-confirm').checked=true;get('review-confirm').handlers.change();assert.equal(get('review-export').disabled,false);get('candidate-json').handlers.input();assert.equal(get('review-export').disabled,true);
 get('candidate-json').value=pack([{...plNext,externalId:'football-import-pl-other'}]);get('validate').handlers.click();assert.match(get('review-status').textContent,/疑似重複/);assert.equal(get('review-confirm').disabled,true);
 get('football-sample').handlers.click();get('validate').handlers.click();get('review-confirm').checked=true;get('review-confirm').handlers.change();get('candidate-json').value='invalid';get('review-export').handlers.click();assert.match(get('review-status').textContent,/已變更/);assert.equal(get('review-export').disabled,true);
 get('empty-base').handlers.click();assert.equal(JSON.parse(get('base-json').value).events.length,0);
 }finally{delete globalThis.document;delete globalThis.location}
});
