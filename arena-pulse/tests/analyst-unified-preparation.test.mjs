import test from 'node:test';
import assert from 'node:assert/strict';
import {preparationCatalog,inspectPreparation} from '../public/analyst-unified-preparation.mjs';
import {makeRequest,validateRequest} from '../public/analyst-management-core.mjs';
import {inspectLive,mutate,validatePlan} from '../server/analyst-member-core.mjs';
import {publicationCatalog} from '../server/analyst-publication-core.mjs';
import {directEligibility} from '../server/analyst-direct-eligibility.mjs';
import {editorialQueue} from '../server/analyst-editorial-core.mjs';
const NOW='2026-12-30T12:00:00.000Z',ID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const member={role:'admin',active:true,analyst_id:null,user_id:'unified-fixture'};
const data=preparationCatalog(NOW);
const requestFor=(sport,match=data.matches.find(m=>m.sport===sport))=>makeRequest('article',{sport,analystId:'editorial-desk',matchStartAt:match.startAt,preparationOnly:true,draft:{schemaVersion:1,id:'unified-fixture-'+sport.toLowerCase(),matchId:match.id,source:'analysis-center',title:'測試草稿',summary:'測試摘要',body:'測試正文',directions:[sport==='LoL'?{market:'series_winner',side:'a'}:{market:'winner',side:'home'}],...(sport==='LoL'?{bestOf:match.bestOf}:match.startAt===null?{matchDate:match.date}:{})}},NOW);
test('four sport categories use a common author catalog with exact identities and no invented kickoff',async()=>{
 const c=await publicationCatalog({member,store:{accountCapability:async()=>true},now:NOW});
 assert.deepEqual(c.sports,['NBA','football','MLB','CPBL','LoL']);
 for(const sport of ['MLB','CPBL','LoL'])assert.ok(c.matches.some(m=>m.sport===sport&&m.preparationOnly));
 assert.equal(data.matches.filter(m=>m.sport==='MLB').length,41);
 assert.equal(data.matches.filter(m=>m.sport==='CPBL').length,8);
 assert.equal(data.matches.filter(m=>m.sport==='LoL').length,73);
 assert.ok(data.matches.filter(m=>m.sport==='CPBL').every(m=>m.startAt===null&&m.date&&m.preparationOnly));
 assert.equal(c.readiness.LoL.publishable,0);
});
test('same strict authenticated save path for MLB, CPBL and LoL; no publication or submitted state',async()=>{
 for(const sport of ['MLB','CPBL','LoL']){
  const request=requestFor(sport);let record;
  const store={accountCapability:async()=>true,insert:async r=>record={id:ID,...r},one:async()=>record,list:async()=>[record],patch:async()=>{throw Error('unexpected write')}};
  assert.equal(inspectLive(request,NOW).state,'preparation');
  const row=await mutate({action:'save',body:{id:null,version:null,request,plannedPublishAt:null},member,store,now:NOW});
  assert.equal(row.state,'draft');assert.equal(row.owner_id,member.user_id);
  const view=await editorialQueue({member,store,now:NOW});
  assert.equal(view.rows[0].editorial.stage,'preparation');assert.equal(view.rows[0].editorial.canSubmit,false);assert.equal(view.rows[0].editorial.canHandoff,false);
  assert.equal(view.rows[0].editorial.directions.length,1);
  assert.equal(directEligibility(request,NOW),null);
  await assert.rejects(mutate({action:'submit',body:{id:ID,version:1},member,store,now:NOW}),/NEEDS_VERIFIED_SCHEDULE/);
  assert.throws(()=>validateRequest({...request,payload:{...request.payload,preparationOnly:false}},NOW));
  assert.throws(()=>validateRequest({...request,payload:{...request.payload,draft:{...request.payload.draft,body:'私人投注金額100'}}},NOW));
 }
});
test('schedule/date/BO mismatch, fabricated IDs and date-only publication plans fail closed',()=>{
 const cpbl=requestFor('CPBL'),lol=requestFor('LoL'),mlb=requestFor('MLB');
 assert.throws(()=>validatePlan('2027-03-27T00:00:00.000Z',cpbl,NOW),/INVALID_PUBLICATION_PLAN/);
 assert.equal(inspectPreparation({...cpbl.payload,draft:{...cpbl.payload.draft,matchDate:'2027-03-28'}},NOW).state,'conflict');
 assert.equal(inspectPreparation({...lol.payload,draft:{...lol.payload.draft,bestOf:7}},NOW).state,'conflict');
 assert.equal(inspectPreparation({...mlb.payload,draft:{...mlb.payload.draft,matchId:'bdl-mlb:9999999'}},NOW).state,'blocked');
 assert.equal(inspectPreparation(cpbl.payload,'2027-03-27T00:00:00.000Z').state,'expired');
});
