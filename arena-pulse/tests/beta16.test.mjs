import test from 'node:test';import assert from 'node:assert/strict';
import {parseLolCandidate,reviewLolCandidates,exportLolReview,demoLolImport,MAX_LOL_BYTES} from '../public/lol-import-core.mjs';
import {nbaPerformance} from '../public/model.mjs';
const sample=demoLolImport(),base=JSON.parse(sample.baseline),old=base.events[0];
const doc=(events,extra={})=>JSON.stringify({...base,events,...extra});
const update=(patch={})=>({...old,updatedAt:'2027-01-14T18:00:00+08:00',...patch});
const expect=(fn,code)=>assert.throws(fn,{message:code});
test('sample is local demo; normalize Taiwan timezone, dedupe and merge updates',()=>{
 const r=reviewLolCandidates(sample.baseline,sample.candidate);
 assert.deepEqual(r.summary,{new:1,updated:1,unchanged:0,preserved:0,duplicates:1,total:2});
 assert.equal(r.changes[0].previous.time,'16:00');assert.equal(r.changes[0].event.time,'17:00');
 assert.equal(r.merged[0].date,'2027-01-15');
});
test('explicit baseline may be empty; unchanged rows and missing baseline events preserved',()=>{
 assert.equal(reviewLolCandidates(doc([]),doc([old])).summary.new,1);
 const n=JSON.parse(sample.candidate).events[1];const r=reviewLolCandidates(doc([old,n]),doc([old]));
 assert.equal(r.summary.unchanged,1);assert.equal(r.summary.preserved,1);assert.equal(r.summary.total,2);
});
test('source flags cannot authorize actual feeds, sports, extra fields or false demos',()=>{
 for(const source of ['grid','pandascore','oracle','bdl-nba','unknown'])expect(()=>parseLolCandidate(doc([old],{source})),'SOURCE_BLOCKED');
 expect(()=>parseLolCandidate(doc([old],{demo:false})),'SOURCE_BLOCKED');
 expect(()=>parseLolCandidate(doc([{...old,sport:'NBA'}])),'INVALID_FIELDS');
 expect(()=>parseLolCandidate(doc([{...old,league:'CS2'}])),'INVALID_SERIES');
 expect(()=>parseLolCandidate(doc([{...old,home:'真實隊伍'}])),'INVALID_DEMO_TEAM');
});
test('invalid sizes, row shapes and invalid JSON stop entire batch',()=>{
 expect(()=>parseLolCandidate(' '.repeat(MAX_LOL_BYTES+1)),'SIZE_LIMIT');
 expect(()=>parseLolCandidate(doc(Array(101).fill(old))),'ROW_LIMIT');expect(()=>parseLolCandidate(doc([])),'ROW_LIMIT');
 expect(()=>parseLolCandidate('invalid'),'INVALID_JSON');expect(()=>parseLolCandidate(doc([old,{...old,homeScore:2}])),'INVALID_SERIES');
});
test('duplicate conflicts and stale or conflicting equal revisions fail closed',()=>{
 expect(()=>parseLolCandidate(doc([old,update()])),'DUPLICATE_CONFLICT');
 expect(()=>reviewLolCandidates(sample.baseline,doc([{...old,startAt:'2027-01-15T18:00:00+08:00'}])),'REVISION_CONFLICT');
 expect(()=>reviewLolCandidates(sample.baseline,doc([{...old,updatedAt:'2027-01-14T15:00:00+08:00'}])),'STALE_REVISION');
});
test('team name/id must agree across files and event identity cannot change',()=>{
 expect(()=>reviewLolCandidates(sample.baseline,doc([update({home:'測試隊甲改名'})])),'TEAM_ID_CONFLICT');
 expect(()=>reviewLolCandidates(sample.baseline,doc([update({homeId:'lol-test-different'})])),'TEAM_NAME_CONFLICT');
 expect(()=>reviewLolCandidates(sample.baseline,doc([update({bestOf:5})])),'IDENTITY_CONFLICT');
 expect(()=>parseLolCandidate(doc([{...old,homeId:old.awayId}])),'INVALID_SERIES');
});
test('live / final chronology, valid progression and score regression',()=>{
 const live=update({status:'live',homeScore:1,awayScore:0,updatedAt:'2027-01-15T17:00:00+08:00'});
 const final={...live,status:'final',homeScore:2,awayScore:1,updatedAt:'2027-01-15T18:00:00+08:00'};
 assert.equal(reviewLolCandidates(doc([live]),doc([final])).summary.updated,1);
 expect(()=>parseLolCandidate(doc([{...live,updatedAt:old.updatedAt}])),'INVALID_TIME');
 expect(()=>reviewLolCandidates(doc([live]),doc([{...live,homeScore:0,updatedAt:final.updatedAt}])),'SCORE_REGRESSION');
 expect(()=>reviewLolCandidates(doc([final]),doc([{...final,status:'live',homeScore:1,updatedAt:'2027-01-15T19:00:00+08:00'}])),'STATUS_REGRESSION');
 expect(()=>reviewLolCandidates(doc([final]),doc([{...final,awayScore:0,updatedAt:'2027-01-15T19:00:00+08:00'}])),'TERMINAL_CORRECTION');
});
test('export requires explicit confirmation, remains pending and cannot be reimported as an approved source',()=>{
 const p=nbaPerformance();expect(()=>exportLolReview(sample.baseline,sample.candidate),'REVIEW_REQUIRED');
 const raw=exportLolReview(sample.baseline,sample.candidate,true),r=JSON.parse(raw);assert.equal(r.publication,'not-approved-not-published');assert.equal(r.demo,true);assert.equal(r.merged.length,2);
 expect(()=>parseLolCandidate(raw),'INVALID_HEADER');assert.deepEqual(nbaPerformance(),p);
});
test('review UI locks export on input changes or errors; local only',async()=>{
 const els=new Map();const mk=()=>({value:'',checked:false,disabled:true,textContent:'',handlers:{},classList:{toggle(){}},addEventListener(k,f){this.handlers[k]=f},replaceChildren(){},append(){}});
 const get=id=>{if(!els.has(id))els.set(id,mk());return els.get(id)};
 globalThis.document={getElementById:get,createElement:mk};
 try{await import('../public/lol-review.mjs');get('sample').handlers.click();get('validate').handlers.click();assert.match(get('review-status').textContent,/通過/);
 assert.equal(get('review-confirm').disabled,false);get('review-confirm').checked=true;get('review-confirm').handlers.change();assert.equal(get('review-export').disabled,false);
 get('candidate-json').handlers.input();assert.equal(get('review-export').disabled,true);get('candidate-json').value='{}';get('validate').handlers.click();assert.equal(get('review-confirm').disabled,true);assert.match(get('review-status').textContent,/整批停止/);
 }finally{delete globalThis.document}
});
