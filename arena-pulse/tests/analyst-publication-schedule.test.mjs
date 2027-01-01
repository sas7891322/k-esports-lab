import test from 'node:test';
import assert from 'node:assert/strict';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {mergePublicationSchedule} from '../server/analyst-publication-schedule.mjs';
import {publicationCatalog} from '../server/analyst-publication-core.mjs';
import {directEligibility} from '../server/analyst-direct-eligibility.mjs';
import {inspectLive} from '../server/analyst-member-core.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
import {authorDates} from '../public/analyst-match-groups.mjs';
const now='2027-01-01T12:10:00.000Z';
const event={"id":"bdl-nba:21718407","source":"bdl-nba","externalId":"21718407","sport":"basketball","league":"NBA","home":"華盛頓巫師","away":"聖安東尼奧馬刺","homeId":"nba-team-WAS","awayId":"nba-team-SAS","startAt":"2027-01-01T22:00:00.000Z","date":"2027-01-02","time":"06:00","status":"scheduled","homeScore":null,"awayScore":null,"stage":"例行賽","updatedAt":"2027-01-01T11:45:26.001Z","demo":false};
const feed=(e=event,observedAt=event.updatedAt)=>({observedAt,snapshots:[{events:[e]}]});
test('fresh canonical future schedule enables date selection and pregame authoring',async()=>{
 const base=loadCenterData(),data=mergePublicationSchedule(base,[feed()],now);
 const catalog=await publicationCatalog({member:{role:'admin',active:true,user_id:'test',analyst_id:null},store:{accountCapability:async()=>true},now,data});
 assert.ok(authorDates(catalog.matches,'NBA').includes(event.date));
 const m=catalog.matches.find(m=>m.id===event.id);assert.equal(m.preparationOnly,false);
 const request=makeRequest('article',{sport:'NBA',analystId:'editorial-desk',matchStartAt:m.startAt,preparationOnly:false,draft:{schemaVersion:1,id:'ap-test-datefix',matchId:m.id,source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試內容',directions:[]}},now);
 assert.equal(inspectLive(request,now,data).state,'ready');
 assert.ok(directEligibility(request,now,data));assert.equal(directEligibility(request,m.startAt,data),null);
 assert.ok(!base.nba.events.some(e=>e.id===event.id));
});
test('hold stale, contradictory, finished or demo feed records',()=>{
 const base={nba:{events:[]}};
 for(const feeds of [[feed(event,'2027-01-01T10:00:00.000Z')],[feed(),feed({...event,status:'live'})],[feed({...event,status:'final'})],[feed({...event,demo:true})]])assert.equal(mergePublicationSchedule(base,feeds,now).nba.events.length,0);
 assert.equal(mergePublicationSchedule(base,[feed()],event.startAt).nba.events.length,0);
});
