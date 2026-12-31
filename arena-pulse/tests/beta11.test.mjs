import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {availableMatches,localCandidate,parseCandidate,serializeCandidate,archiveRows} from '../public/editor-core.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';
import {publishedArticles} from '../public/article-data.mjs';
import {editorialSchedule} from './fixtures/editorial-schedule.mjs';
const events=editorialSchedule,before='2026-12-25T04:00:00.000Z',observed='2026-12-25T04:01:00.000Z';
const m=availableMatches(events,before)[0];
const draft={schemaVersion:1,id:'offline-editor-fixture',matchId:m.id,source:'analysis-center',category:'featured',audience:'public',title:'僅供離線測試',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'away'}]};
const approved=approveDraft(draft,events,{reviewDigest:'a'.repeat(64),now:before});
test('editor only offers verified, scheduled, future NBA events',()=>{
 assert.equal(availableMatches(events,before).length,5);
 assert.equal(availableMatches(events,'2026-12-27T00:00:00.000Z').length,0);
 assert.equal(availableMatches([{...m,demo:true},{...m,status:'live'},{...m,status:'postponed'}],before).length,0);
 assert.throws(()=>availableMatches(events,'bad'));
});
test('candidate round trip preserves review-only schema without approval metadata',()=>{
 const raw=serializeCandidate(draft,events,[],before);
 assert.deepEqual(parseCandidate(raw,events,[],before),draft);
 assert.equal(Object.hasOwn(JSON.parse(raw),'approvedAt'),false);
 assert.equal(Object.hasOwn(JSON.parse(raw),'publicationProof'),false);
 assert.equal(Array.isArray(publishedArticles),true);
});
test('export rechecks deadline, duplicate ID, invalid directions and audience',()=>{
 assert.throws(()=>serializeCandidate(draft,events,[],m.startAt),/NOT_PRE_GAME/);
 assert.throws(()=>localCandidate(draft,events,[approved],before),/DUPLICATE_ARTICLE/);
 assert.throws(()=>localCandidate({...draft,directions:[{market:'spread',side:'away',line:NaN}]},events,[],before));
 assert.throws(()=>localCandidate({...draft,audience:'premium'},events,[],before));
 assert.throws(()=>localCandidate({...draft,approvedAt:before},events,[],before));
});
test('import rejects malformed, oversized and unexpected private fields',()=>{
 assert.throws(()=>parseCandidate('not JSON',events,[],before));
 assert.throws(()=>parseCandidate('界'.repeat(23000),events,[],before),/DRAFT_TOO_LARGE/);
 assert.throws(()=>parseCandidate(JSON.stringify({...draft,secret:'fixture'}),events,[],before));
});
test('editor archive statuses distinguish approval from publication and eligible settlement',()=>{
 assert.deepEqual(archiveRows([],events,before),[]);
 let r=archiveRows([approved],events,before)[0];assert.equal(r.status,'已核准・發布證明待核對');assert.equal(r.eligible,0);
 r=archiveRows([approved],events,m.startAt)[0];assert.equal(r.status,'未具有效賽前發布證明');assert.equal(r.eligible,0);
 const confirmed=confirmPublication([approved],approved.id,{observedAt:observed,deploymentRef:'b'.repeat(40)},events,observed);
 r=archiveRows(confirmed,events,observed)[0];assert.equal(r.status,'已核對賽前發布');assert.equal(r.eligible,1);
});
test('editor static page is noindex, no remote writes or storage, preview uses text nodes',()=>{
 const html=fs.readFileSync('public/editor.html','utf8'),js=fs.readFileSync('public/editor.mjs','utf8');
 assert.match(html,/noindex,nofollow,noarchive/);assert.doesNotMatch(html,/<form\b|https?:\/\//);
 assert.doesNotMatch(js,/fetch\(|XMLHttpRequest|localStorage|sessionStorage|innerHTML|indexedDB|sendBeacon/);
 assert.match(js,/textContent/);assert.match(js,/serializeCandidate\(readDraft\(\),events,publishedArticles,now\(\)\)/);
 assert.match(js,/raw!==verified/);assert.match(html,/id="export"[^>]*disabled/);
});
