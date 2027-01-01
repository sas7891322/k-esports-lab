import assert from 'node:assert/strict';
import {projectPaidPerformance} from '../server/community-paid-publication.mjs';
import {projectDirectory,performance,leaderboard} from '../public/analyst-directory-core.mjs';
export function verifyPaidRanking(){
 const now='2027-01-01T12:00:00.000Z',start='2026-12-31T01:00:00.000Z',published='2026-12-30T12:00:00.000Z',observed='2026-12-31T05:00:00.000Z';
 const analyst='rank-test',match={id:'bdl-nba:123456789',date:'2026-12-31',startAt:start,status:'scheduled',league:'NBA',home:'Home',away:'Away'};
 const draft={schemaVersion:1,id:'rank-test-article',matchId:match.id,source:'analysis-center',category:'general',audience:'public',title:'HIDDEN TITLE',summary:'HIDDEN SUMMARY',body:'HIDDEN BODY',directions:[{market:'winner',side:'home'},{market:'spread',side:'away',line:2.5},{market:'total',direction:'over',line:198}]};
 const request={schemaVersion:1,kind:'arena-pulse-analyst-management-request',operation:'article',payload:{sport:'NBA',analystId:analyst,matchStartAt:start,preparationOnly:false,draft}};
 const result={states:['hit','miss','push'],finalScore:[103,95],performanceExcluded:false,settlement:{mode:'reviewed-results-v1',state:'settled',reason:null,source:'nba-bdl-two-paths',revision:JSON.stringify([match.id,'home','away',start,103,95]),observedAt:observed}};
 const raw={article_id:'9405ccf4-396c-4dec-8a95-e704930a263f',analyst_id:analyst,sport:'NBA',request,match_snapshot:match,published_at:published,settlement:result,settled_at:observed,performance_hold:false};
 const paid=projectPaidPerformance(raw,now);
 assert.deepEqual(paid.directions.map(d=>d.state),['hit','miss','push']);
 const serialized=JSON.stringify(paid);for(const word of ['HIDDEN','"line"','"side"','"direction"','"request"','"finalScore"','"revision"','"body"','"title"'])assert.ok(!serialized.includes(word));
 const pending=projectPaidPerformance({...raw,settlement:null,settled_at:null},now);assert.ok(pending.directions.every(x=>x.state==='pending'));
 const held=projectPaidPerformance({...raw,performance_hold:true},now);assert.ok(held.directions.every(x=>x.state==='review'));
 assert.throws(()=>projectPaidPerformance({...raw,settlement:{...result,states:['miss','miss','push']}},now));
 const registry={schemaVersion:1,people:[{id:analyst,name:'測試分析師',initials:'T',bio:'測試',sports:['NBA'],registeredAt:'2026-01-01T00:00:00.000Z'}],assignments:[]};
 const free={key:'NBA:free',id:'free',analystId:analyst,sport:'NBA',match:{...match,id:'bdl-nba:999999999'},visible:true,publishedAt:published,approvedAt:published,directions:[{market:'winner',state:'hit'}]};
 // Static unassigned articles normally belong to editorial. Use a paid-only model to
 // test public projection and a combined list to verify actual calculation.
 const model=projectDirectory(registry,{rows:[],errors:[],paidPerformanceRows:[paid]},now);
 assert.equal(model.directComplete,true);assert.equal(model.rows.length,0);assert.equal(model.performanceRows.length,1);
 const combined=performance([free,...model.performanceRows],{analystId:analyst},now);
 assert.deepEqual([combined.articles,combined.hit,combined.miss,combined.push,combined.decidedMatches],[2,2,1,1,2]);
 assert.equal(performance([held],{analystId:analyst},now).decided,0);
 assert.equal(leaderboard(model,{},now).unranked[0].stats.hit,1);
 const duplicates=projectDirectory(registry,{rows:[],errors:[],paidPerformanceRows:[paid,{...paid,id:'paid-9405ccf4-396c-4dec-8a95-e704930a263e',key:'NBA:paid-9405ccf4-396c-4dec-8a95-e704930a263e'}]},now);assert.equal(duplicates.performanceRows.length,1);
 const corrupt=projectDirectory(registry,{rows:[],errors:[],paidPerformanceRows:[{...paid,title:'leak'}]},now);assert.equal(corrupt.directComplete,false);
}
