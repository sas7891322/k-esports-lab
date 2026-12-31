import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {publicationAccess,eligibleFootballMatches,footballDraftHandoff,readFootballDraftHandoff,confirmedDraftExport,makeScoreHandoff,confirmedScoreExport,publicationRows,checkPublicationProof} from '../public/football-publication-core.mjs';
import {footballSnapshotGames as games} from '../public/football-snapshot.mjs';
import {beta42Review as activeReview,previewMeta,previewEvents} from '../public/openfootball-preview-core.mjs';
import {stageOfficialRevision} from '../public/openfootball-revision-core.mjs';
import {approveFootballDraft} from '../public/football-analysis-core.mjs';
import {MEMBER_DEMO_KEY,selectDemoScenario} from '../public/member-core.mjs';
import {footballAdminHref,footballAdminReturn} from '../public/football-history-navigation.mjs';
const now='2026-12-26T11:30:00.000Z',future='of-2026-27-es-RMA-GET',draft={id:'fixture-only',matchId:future,source:'analysis-center',title:'測試稿件',summary:'僅供測試',body:'不為正式分析',direction:'home'};
const storage=role=>{const m=new Map(),s={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};selectDemoScenario(s,role);return s};
const scoreId='of-2026-27-en-ARS-MUN',c=activeReview.checks.find(x=>x.id===scoreId),score={id:scoreId,localDate:c.localDate,localTime:c.localTime,refs:c.refs,ft:[4,2]}; // synthetic correction, never published
test('demo roles: guest and other member roles denied, edit/review/inspect separated and malformed storage fails closed',()=>{
 for(const role of ['guest','active','entitlementReviewer','entitlementOperator'])assert.deepEqual(publicationAccess(storage(role)),{id:role,edit:false,review:false,inspect:false});
 for(const [role,k] of [['editor','edit'],['reviewer','review'],['admin','inspect']]){const a=publicationAccess(storage(role));assert.equal(a[k],true);assert.equal(['edit','review','inspect'].filter(x=>a[x]).length,1)}
 const s=storage('editor');s.setItem(MEMBER_DEMO_KEY,'invalid');assert.equal(publicationAccess(s).edit,false);
});
test('draft options scoped by verified kickoff, league and prior published match; import exact format and size limit',()=>{
 const eligible=eligibleFootballMatches(games,[],'西甲',now);assert.ok(eligible.some(m=>m.id===future));assert.ok(eligible.every(m=>m.league==='西甲'&&m.status==='scheduled'&&m.kickoffChecked));
 const raw=footballDraftHandoff(draft,games,[],now);assert.deepEqual(readFootballDraftHandoff(raw,games,[],now),draft);
 assert.throws(()=>readFootballDraftHandoff(' '.repeat(65000),games,[],now),/IMPORT_SIZE/);
 assert.throws(()=>readFootballDraftHandoff(JSON.stringify({...draft,proof:{}}),games,[],now));
 const approved=approveFootballDraft(draft,games,now,'1'.repeat(64));
 assert.throws(()=>footballDraftHandoff({...draft,id:'other'},games,[approved],now),/DUPLICATE/);
 assert.ok(!eligibleFootballMatches(games,[approved],'西甲',now).some(m=>m.id===future));
});
test('draft handoff requires unchanged preview, confirmation, role and current pregame timing',()=>{
 const raw=footballDraftHandoff(draft,games,[],now),s=storage('editor');
 assert.equal(confirmedDraftExport(s,'edit',draft,raw,true,games,[],now),raw);
 assert.throws(()=>confirmedDraftExport(s,'edit',{...draft,body:'changed'},raw,true,games,[],now),/STALE/);
 assert.throws(()=>confirmedDraftExport(s,'edit',draft,raw,false,games,[],now),/CONFIRM/);
 assert.throws(()=>confirmedDraftExport(s,'edit',draft,raw,true,games,[],'2027-01-04T00:00:00.000Z'),/PRE_GAME/);
 selectDemoScenario(s,'guest');assert.throws(()=>confirmedDraftExport(s,'edit',draft,raw,true,games,[],now),/DENIED/);
 assert.equal(confirmedDraftExport(storage('reviewer'),'review',draft,raw,true,games,[],now),raw);
});
test('reviewer score candidate uses exact source baseline, holds corrections and never mutates published scores',()=>{
 const r=makeScoreHandoff(score,previewEvents,activeReview,previewMeta,now),b=JSON.parse(r.raw);
 assert.equal(b.parent,'beta42-r1');assert.equal(b.version,'beta43-r1');assert.equal(b.records[0].previous.id,scoreId);
 assert.deepEqual(r.previous.ft,[3,2]);assert.deepEqual(r.next.ft,[4,2]);
 assert.equal(stageOfficialRevision(previewEvents,activeReview.checks,b,{sourceCommit:previewMeta.upstreamCommit,revision:activeReview.version}).publishable,false);
 assert.equal(confirmedScoreExport(storage('reviewer'),score,r.raw,true,previewEvents,activeReview,previewMeta,now),r.raw);
 assert.throws(()=>confirmedScoreExport(storage('editor'),score,r.raw,true,previewEvents,activeReview,previewMeta,now),/DENIED/);
 assert.throws(()=>confirmedScoreExport(storage('reviewer'),{...score,ft:[5,2]},r.raw,true,previewEvents,activeReview,previewMeta,now),/STALE/);
 assert.throws(()=>confirmedScoreExport(storage('reviewer'),score,r.raw,false,previewEvents,activeReview,previewMeta,now),/CONFIRM/);
 assert.throws(()=>makeScoreHandoff({...score,refs:['https://invalid.example']},previewEvents,activeReview,previewMeta,now));
 assert.throws(()=>makeScoreHandoff({...score,ft:[3,2]},previewEvents,activeReview,previewMeta,now),/NO_CHANGE/);
 assert.throws(()=>makeScoreHandoff({...score,localTime:null},previewEvents,activeReview,previewMeta,now),/VERIFIED_FIELD_REMOVED/);
 assert.throws(()=>makeScoreHandoff({...score,localDate:'2026-12-26',localTime:'23:30'},previewEvents,activeReview,previewMeta,now),/NOT_PAST/);
 assert.throws(()=>makeScoreHandoff({...score,ft:[NaN,0]},previewEvents,activeReview,previewMeta,now),/INVALID_RESULT/);
 assert.deepEqual(games.find(m=>m.id===scoreId).review.ft,[3,2]);
});
test('proof format/time validation remains attestation only, no changes to published archive or ledger',()=>{
 const a=approveFootballDraft(draft,games,now,'1'.repeat(64)),input={articleId:a.id,observedAt:'2026-12-26T11:31:00.000Z',deploymentRef:'dpl_test123456789',attested:true},clock='2026-12-26T11:32:00.000Z';
 assert.equal(checkPublicationProof(storage('reviewer'),[a],games,input,clock).published,false);assert.equal(a.proof,null);
 assert.throws(()=>checkPublicationProof(storage('editor'),[a],games,input,clock),/DENIED/);
 assert.throws(()=>checkPublicationProof(storage('reviewer'),[a],games,{...input,attested:false},clock),/CONFIRM/);
 assert.throws(()=>checkPublicationProof(storage('reviewer'),[a],games,{...input,observedAt:'2027-01-05T00:00:00.000Z'},'2027-01-06T00:00:00.000Z'));
 assert.equal(publicationRows([a],[],games,'英超',clock).length,0);assert.equal(publicationRows([a],[],games,'西甲',clock)[0].state,'proof-pending');
});
test('publication page retains league, date, tab, no server write or credentials; admin links scoped',()=>{
 const href=footballAdminHref('publication','2026-12-26','pending','義甲','analysis');assert.match(href,/football-publication.html/);
 assert.match(footballAdminReturn(href.split('?')[1]),/^\/#football-analysis\?/);
 const html=readFileSync(new URL('../public/football-publication.html',import.meta.url),'utf8');assert.match(html,/noindex,nofollow,noarchive/);assert.doesNotMatch(html,/<form|type="password"/);
});
