import test from 'node:test';
import assert from 'node:assert/strict';
import {demoCan,hasDemoEntitlement,readDemoScenario,sportScopes} from '../public/member-core.mjs';
test('public schedule, scores, analysis and performance remain visible to visitors in all sports',()=>{
 for(const sport of sportScopes)for(const action of ['schedule.read','score.read','article.public','performance.read'])assert.equal(demoCan('guest',action,sport),true);
});
test('free/expired/suspended/anonymous demo roles have no member entitlement',()=>{
 for(const role of ['guest','free','expired','suspended'])assert.equal(demoCan(role,'article.member','basketball'),false);
});
test('active and canceled demo rights end precisely on their demo expiry',()=>{
 assert.equal(hasDemoEntitlement('canceled','2027-01-12T04:59:59.999Z'),true);
 assert.equal(hasDemoEntitlement('canceled','2027-01-12T05:00:00.000Z'),false);
 assert.equal(hasDemoEntitlement('active','2027-01-26T05:00:00.000Z'),false);
});
test('demo subscription does not imply administrative, drafting, review, or execution access',()=>{
 for(const action of ['admin.view','article.draft','article.review','entitlement.propose','entitlement.review','entitlement.execute'])
   assert.equal(demoCan('active',action),false);
});
test('demo entitlement approval and execution are separate duties',()=>{
 assert.equal(demoCan('admin','entitlement.propose'),true);
 assert.equal(demoCan('admin','entitlement.execute'),false);
 assert.equal(demoCan('entitlementReviewer','entitlement.review'),true);
 assert.equal(demoCan('entitlementReviewer','entitlement.execute'),false);
 assert.equal(demoCan('entitlementOperator','entitlement.execute'),true);
 assert.equal(demoCan('entitlementOperator','entitlement.review'),false);
});
test('unknown legacy order scenario or extra data does not become a demo membership',()=>{
 for(const v of [{version:1,id:'legacy-order'},{version:1,id:'active',order:'K1'},{version:1,id:'admin',role:'admin'}])
   assert.deepEqual(readDemoScenario({getItem:()=>JSON.stringify(v)}),{id:'guest',ok:false});
});
