import test from 'node:test';
import assert from 'node:assert/strict';
import {validatedNbaConsensus,approvedNbaFallback} from '../server/analyst-auto-source.mjs';
import {automaticFootball,footballDataFinals} from '../server/analyst-source-stability.mjs';
import {directSettlement,validDirectSettlementRow} from '../public/analyst-direct-settlement.mjs';
import {directHistoryPage,directAutoSettlementSync} from '../server/analyst-direct-history.mjs';
import {footballSnapshotGames} from '../public/football-snapshot.mjs';
const start='2026-12-29T01:00:00.000Z',end='2026-12-29T04:00:00.000Z',now='2026-12-29T13:00:00.000Z',before='2026-12-28T23:00:00.000Z';
const e={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'湖人',away:'勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:end,date:'2026-12-29',time:'09:00',status:'final',homeScore:110,awayScore:100,stage:'例行賽',demo:false};
const scheduled={...e,status:'scheduled',homeScore:null,awayScore:null,updatedAt:before};
const packet=x=>({snapshots:[{events:[x]}]});
const data={nba:{events:[scheduled],articles:[],audit:[],reviewLog:[]},football:{events:[],articles:[],ledger:[]}};
test('same-provider redundancy is OFF by default; with approval, both exact paths must agree on real final',()=>{
 const both=()=>validatedNbaConsensus(data,packet(e),packet(e),null,null,now);
 assert.equal(both().confirmed,0);
 const allow={allowSameProviderConsensus:true},run=(a,b,off=null)=>validatedNbaConsensus(data,a,b,off,null,now,allow);
 assert.equal(run(packet(e),packet(e)).redundantConfirmed,1);
 assert.equal(run(packet(e),packet(e)).data.nba.events[0].verifiedTwoPathConsensus,true);
 for(const bad of [null,packet({...e,homeScore:111}),packet({...e,status:'live'}),packet({...e,startAt:end}),packet({...e,updatedAt:now.replace('13:00','14:00')})])assert.equal(run(packet(e),bad).confirmed,0);
 const official={leagueSchedule:{gameDates:[{games:[{gameStatus:2,gameDateTimeUTC:start,homeTeam:{teamTricode:'LAL',score:110},awayTeam:{teamTricode:'GSW',score:100}}]}]}};
 assert.equal(run(packet(e),packet(e),official).confirmed,0);
 official.leagueSchedule.gameDates[0].games[0].gameStatus=3;
 assert.equal(run(packet(e),null,official).officialConfirmed,1);
});
const real=footballSnapshotGames.find(m=>m.league==='英超'&&m.kickoffChecked&&m.status==='scheduled');
const f={...real,startAt:start,date:'2026-12-29',observedDate:'2026-12-28',sourceDate:'2026-12-29',status:'scheduled',homeScore:null,awayScore:null};
const x={id:f.id,league:f.league,homeId:f.homeId,awayId:f.awayId,startAt:start,homeScore:2,awayScore:1,observedAt:end,status:'final'};
const fb={...data,football:{events:[f],articles:[],ledger:[]}};
test('football needs two permitted exact sources; display-only SportScore never counts as proof',()=>{
 const one={secondary:[x],records:[x]},both={secondary:[x],openliga:[x],records:[x]};
 assert.equal(automaticFootball(fb,[one],null,now).confirmed,0);
 const r=automaticFootball(fb,[both],null,now);
 assert.equal(r.confirmed,1);assert.deepEqual(r.data.football.events[0].verifiedFeed.sources,['openfootball','openligadb']);
 assert.equal(automaticFootball(fb,[both],[{...x,homeScore:3}],now).confirmed,0);
 assert.equal(automaticFootball(fb,[{...both,holds:[{id:x.id}]}],null,now).confirmed,0);
 assert.equal(automaticFootball(fb,[{...both,openliga:[{...x,startAt:end}]}],null,now).confirmed,0);
 assert.equal(automaticFootball(fb,[{...both,openliga:[{...x,revision:{}}]}],null,now).confirmed,0);
 assert.equal(automaticFootball(fb,[{...both,records:[{...x,awayScore:2}]}],null,now).confirmed,0);
});
test('football public history actually retains crosschecked durable outcome without the network',async()=>{
 const r=automaticFootball(fb,[{secondary:[x],openliga:[x]}],null,now),draft={id:'source-audit',matchId:f.id,source:'analysis-center',title:'合成離線驗證',summary:'合成驗證',body:'離線測試',direction:'home'};
 const snapshot=Object.fromEntries(['id','league','home','away','date','startAt','status'].map(k=>[k,f[k]]));
 const settlement=directSettlement({sport:'football',author:'editorial-desk',draft,snapshot,publishedAt:before,now,group:r.data.football});
 assert.deepEqual(settlement.states,['hit']);assert.equal(settlement.settlement.source,'football-verified-feed');
 const publication={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',analyst_id:'editorial-desk',sport:'football',draft,match_snapshot:snapshot,published_at:before,request_sha:'a'.repeat(64),hidden:false,cursor_at:before.replace('.000Z','.000000Z'),ledger:null};
 let ledger;
 const sync=await directAutoSettlementSync({gateway:{history:async()=>[publication],recordAutoSettlements:async items=>{assert.equal(items.length,1);const it=items[0];ledger={sequence:1,requestSha:it.requestSha,source:it.source,revision:it.revision,observedAt:it.observedAt,finalScore:it.finalScore,outcomes:it.outcomes,recordedAt:now};return [{publication_id:publication.id,sequence:1,recorded:true}]}},body:{cursor:null},now,data:fb,settlementData:r.data});
 assert.equal(sync.written,1);
 const page=await directHistoryPage({gateway:{history:async()=>[{...publication,ledger}]},now,data:fb});assert.equal(page.rows[0].settlement.state,'settled');assert.equal(page.rows[0].directions[0].state,'hit');assert(validDirectSettlementRow(page.rows[0],now));
});
test('football-data parser refuses malformed, non-final and extra-time results',()=>{
 assert.throws(()=>footballDataFinals({},[f],now));assert.deepEqual(footballDataFinals({matches:[{id:1,status:'IN_PLAY'}]},[f],now),[]);
 assert.deepEqual(footballDataFinals({matches:[{id:1,status:'FINISHED',score:{duration:'EXTRA_TIME',fullTime:{home:2,away:1}}}]},[f],now),[]);
});

test('complete source outage preserves independent saved archives and never fabricates settlement',async()=>{
 const {readSourceStability}=await import('../server/analyst-source-stability.mjs');
 const r=await readSourceStability({now,data:fb,fetcher:async()=>{throw Error('offline')}});
 assert.equal(r.rapid,null);assert.equal(r.confirmed,0);assert.equal(r.checks.cpbl.available,true);assert(r.checks.cpbl.finals>0);assert(r.checks.mlb.finals>0);assert.equal(r.checks.lol.available,false);
});
test('CPBL release metadata detects a revised same-tag archive without downloading it',async()=>{
 const {readCpblRelease}=await import('../server/analyst-source-stability.mjs');
 const {cpblReleaseSnapshot:s}=await import('../public/cpbl-release-data.mjs');
 const packet={tag_name:s.tag,draft:false,prerelease:false,html_url:s.url,published_at:s.publishedAt,assets:s.assetFacts.map(a=>({...a,updated_at:a.updatedAt}))};
 const read=()=>readCpblRelease(async()=>new Response(JSON.stringify(packet)),now);
 assert.equal((await read()).state,'same-tag');
 // Real latest release also contains 2025 ZIPs; those are not modifications
 // of the 2026 release-watch packet and must not create a false revision.
 packet.assets.push({...packet.assets[0],name:'CPBL-2025-OpenData.zip',id:99999999});
 assert.equal((await read()).state,'same-tag');
 packet.assets.at(-1).size++;
 assert.equal((await read()).state,'same-tag');
 packet.assets[0].size++;
 assert.equal((await read()).state,'same-tag-revision');
});

test('owner-approved same-provider fallback requires the exact production or independent preview scope',()=>{
 const env={VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development'};
 assert.equal(approvedNbaFallback(env),true);assert.equal(approvedNbaFallback({...env,VERCEL_ENV:'production'}),false);assert.equal(approvedNbaFallback({...env,VERCEL_GIT_COMMIT_REF:'main'}),false);assert.equal(approvedNbaFallback({...env,AP_NBA_SAME_PROVIDER_CONSENSUS:'false'}),false);
 const prod={VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'main',VERCEL_GIT_REPO_OWNER:'sas7891322',VERCEL_GIT_REPO_SLUG:'k-esports-lab',AP_KEL_MIGRATION_ENABLED:'true',AP_KEL_PRODUCTION_APPROVED:'true',AP_MEMBER_ORIGIN:'https://k-esports-lab.vercel.app'};
 assert.equal(approvedNbaFallback(prod),true);for(const bad of [{AP_KEL_PRODUCTION_APPROVED:'false'},{AP_KEL_MIGRATION_ENABLED:'false'},{AP_MEMBER_ORIGIN:'https://wrong.invalid'},{VERCEL_GIT_REPO_OWNER:'other'},{VERCEL_GIT_COMMIT_REF:'other'},{AP_NBA_SAME_PROVIDER_CONSENSUS:'false'}])assert.equal(approvedNbaFallback({...prod,...bad}),false);
});
