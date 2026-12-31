import test from 'node:test';import assert from 'node:assert/strict';
import {parseDaily,validateDaily,prepareDaily,dailyPerformance,taipeiToday} from '../public/nba-public-daily-core.mjs';
import {createFeed} from '../public/nba-feed-core.mjs';
import {parseHandoff} from '../public/handoff-core.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';
import {projectCenter} from '../public/analyst-center-core.mjs';
import {gradeAnalysis} from '../public/nba-settlement.mjs';
const lock='2026-01-01T08:00:00.000Z',now='2026-01-01T10:00:00.000Z',start='2026-01-02T02:00:00.000Z',finalTime='2026-01-02T05:00:00.000Z',digest='a'.repeat(64);
const nba={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'洛杉磯湖人',away:'金州勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:lock,date:'2026-01-02',time:'10:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const e={time:'10:00',away:'GSW',home:'LAL',category:'general',title:'測試文章',summary:'測試摘要',body:'測試正文',primary:{market:'winner',side:'home'},secondary:{market:'total',direction:'under',line:220.5}};
const raw={schemaVersion:1,kind:'arena-pulse-nba-public-daily',audience:'public',date:'2026-01-02',lockedAt:lock,entries:[e]};
const ctx={events:[nba],articles:[],now};
const snapshot=(event,at=now)=>({schemaVersion:1,source:'bdl-nba',date:event.date,syncedAt:at,events:[event]});
test('exact Taipei match, stable article ID and original numbers are retained in existing handoff',()=>{
 const p=prepareDaily(parseDaily(JSON.stringify(raw),now),ctx);assert.equal(p.canStage,true);
 const a=parseHandoff(p.exportText,[nba],[],now).articles[0];assert.equal(a.id,'nba-public-20260102-123');assert.equal(a.matchId,nba.id);assert.deepEqual(a.directions,[e.primary,e.secondary]);assert.equal(a.body,e.body);assert.equal(a.audience,'public');assert.equal(a.publicationProof,undefined);
 assert.equal(taipeiToday('2026-01-01T16:00:00.000Z'),'2026-01-02');
});
test('deny extra private fields, private text, fabricated proof, invalid dates, duplicate directions and future timestamp',()=>{
 for(const x of [{...raw,private:{test:1}},{...raw,audience:'private'},{...raw,date:'2026-02-30'},{...raw,lockedAt:start},{...raw,entries:[{...e,body:'私人投注測試'}]},{...raw,entries:[{...e,publicationProof:{}}]},{...raw,entries:[{...e,primary:{...e.primary,amount:1}}]},{...raw,entries:[{...e,primary:null}]},{...raw,entries:[{...e,secondary:e.primary}]},{...raw,entries:[e,e]}])assert.throws(()=>validateDaily(x,now));
 assert.throws(()=>parseDaily('x'.repeat(262145),now),/DAILY_SIZE/);
});
test('unreviewed feed preparation is not exportable, and stale or malformed feed rejected',()=>{
 const p=prepareDaily(raw,{...ctx,events:[],feed:createFeed([snapshot(nba)])});assert.equal(p.preparationOnly,true);assert.equal(p.canStage,false);assert.equal(p.exportText,null);assert.equal(p.rows[0].state,'review');
 assert.throws(()=>prepareDaily(raw,{...ctx,feed:{}}),/INVALID_FEED/);
 assert.throws(()=>prepareDaily(raw,{...ctx,feed:createFeed([snapshot({...nba,updatedAt:'2025-12-30T00:00:00.000Z'},'2025-12-30T00:00:00.000Z')])}),/STALE/);
});
test('home/away, time, reschedule or conflicting identity never use fuzzy match',()=>{
 for(const x of [{...e,home:'GSW',away:'LAL'},{...e,time:'10:01'}])assert.equal(prepareDaily({...raw,entries:[x]},ctx).rows[0].state,'missing');
 const moved={...nba,startAt:'2026-01-02T03:00:00.000Z',time:'11:00'};
 assert.equal(prepareDaily(raw,{...ctx,feed:createFeed([snapshot(moved)])}).rows[0].state,'conflict');
 const duplicate={...nba,id:'bdl-nba:124',externalId:'124'};
 assert.equal(prepareDaily(raw,{...ctx,events:[nba,duplicate]}).rows[0].state,'conflict');
});
test('prevent post-start, non-scheduled, auto-only and duplicate article submission',()=>{
 assert.equal(prepareDaily(raw,{...ctx,now:start}).rows[0].state,'closed');
 assert.equal(prepareDaily(raw,{...ctx,events:[{...nba,status:'postponed'}]}).rows[0].state,'closed');
 assert.equal(prepareDaily(raw,{...ctx,events:[{...nba,autoDisplay:true}]}).canStage,false);
 const draft=JSON.parse(prepareDaily(raw,ctx).exportText).articles[0],approved=approveDraft(draft,[nba],{reviewDigest:digest,now});
 assert.equal(prepareDaily(raw,{...ctx,articles:[approved]}).rows[0].state,'duplicate');
});
test('partial coverage is blocked rather than silently dropping an additional game',()=>{
 const second={...nba,id:'bdl-nba:124',externalId:'124',homeId:'nba-team-BOS',awayId:'nba-team-CLE',startAt:'2026-01-02T03:00:00.000Z',time:'11:00'};
 const p=prepareDaily(raw,{...ctx,events:[nba,second]});assert.equal(p.omitted.length,1);assert.equal(p.canStage,false);
 assert.equal(prepareDaily({...raw,entries:[e,{...e,time:'11:00',home:'BOS',away:'CLE'}]},{...ctx,events:[nba,second]}).canStage,true);
});
test('the independently reviewed settlement ledger is the only source of daily role statistics',()=>{
 const draft=JSON.parse(prepareDaily(raw,ctx).exportText).articles[0],approved=approveDraft(draft,[nba],{reviewDigest:digest,now});
 const published=confirmPublication([approved],approved.id,{observedAt:now,deploymentRef:'a'.repeat(40)},[nba],now)[0];
 const final={...nba,status:'final',homeScore:121,awayScore:101,updatedAt:finalTime};
 const audit=draft.directions.map((r,i)=>({...gradeAnalysis({...r,id:draft.id+'-'+(i+1),matchId:nba.id,approved:true,publishedAt:now},final),sequence:1}));
 const reviewLog=[{previousCount:0,newCount:audit.length,candidateDigest:digest,approvedAt:finalTime,corrections:[]}];
 const projection=(articles,audit=[],reviewLog=[])=>projectCenter({nba:{articles,events:[final],audit,reviewLog},football:{articles:[],events:[],ledger:[]}},finalTime).rows;
 assert.equal(dailyPerformance(projection([approved]),raw.date).unverified,1);
 assert.equal(dailyPerformance(projection([published]),raw.date).primary.rate,null);
 const report=dailyPerformance(projection([published],audit,reviewLog),raw.date);assert.equal(report.primary.hit,1);assert.equal(report.secondary.miss,1);assert.equal(report.primary.rate,1);assert.equal(report.secondary.rate,0);
 assert.equal(dailyPerformance(projection([published],audit,reviewLog),'2026-01-03').published,0);
});
test('blank direction does not create a denominator and legacy records never get role labels',()=>{
 const p=prepareDaily({...raw,entries:[{...e,primary:null,secondary:null}]},ctx);assert.equal(JSON.parse(p.exportText).articles[0].directions.length,0);
 const r={sport:'NBA',id:'legacy-id',match:{id:nba.id,date:raw.date},directions:[{state:'hit'}],visible:true,publishedAt:now};
 assert.equal(dailyPerformance([r],raw.date).primary.rate,null);
});
