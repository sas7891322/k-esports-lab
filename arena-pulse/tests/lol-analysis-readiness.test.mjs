import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lolSeriesSnapshot} from '../public/lol-series-data.mjs';
import archive from '../public/lol-2026-archive-data.mjs';
import {readLolNative,LOL_NATIVE_URLS} from '../public/lol-native-feed.mjs';
import {lolAnalysisReadiness,lolSeriesEvidence,prepareLolAnalysis,validateLolAnalysisRules,gradeLolAnalysis,lolOutcomeCandidate} from '../public/lol-analysis-readiness.mjs';
const now='2026-12-30T14:00:00Z',clock=Date.parse(now);
const game=lolSeriesSnapshot.matches.find(g=>g.status==='scheduled');
const rule={market:'series_winner',side:'a'};
test('saved LoL fixtures and the historical map count are evidence, not published analyses',()=>{
 const r=lolAnalysisReadiness(lolSeriesSnapshot,now);
 assert.equal(r.summary.saved,73);assert.deepEqual(r.summary.leagues,['LEC','CBLOL']);assert.equal(r.summary.confirmed,0);assert.equal(r.summary.publishable,0);
 const e=lolSeriesEvidence(lolSeriesSnapshot,archive,now);assert.equal(e.mapCount,3449);assert.equal(e.matched.length,7);assert.equal(e.qualified.length,0);
 assert.equal(lolAnalysisReadiness({matches:[game,game]},now).summary.saved,0);
 assert.equal(lolAnalysisReadiness({matches:[{...game,previousStartUtc:'2027-01-15T02:00:00Z'}]},now).summary.saved,0);
});
const upcoming=g=>({url:g.sourceUrl,league:g.league,team_a:g.a,team_b:g.b,datetime_utc:g.startUtc,best_of:g.bestOf});
const response=(rows,modified='Wed, 30 Dec 2026 13:00:00 GMT')=>new Response(JSON.stringify({matches:rows}),{headers:{'content-type':'application/json','last-modified':modified}});
test('actual upcoming response confirms exact stable identity; absence, duplicates and old publications never confirm',async()=>{
 const fetcher=async url=>{if(url===LOL_NATIVE_URLS.upcoming)return response([upcoming(game)]);throw Error('results offline');};
 const p=await readLolNative(lolSeriesSnapshot,{fetcher,now:clock});
 const r=lolAnalysisReadiness(p,now);assert.equal(r.summary.confirmed,1);assert.equal(r.schedule.find(g=>g.id===game.id).evidence,'current-source');
 assert.equal(lolAnalysisReadiness(p,'2026-12-30T14:16:00Z').summary.confirmed,0);
 const dup=await readLolNative(lolSeriesSnapshot,{fetcher:async url=>{if(url===LOL_NATIVE_URLS.upcoming)return response([upcoming(game),upcoming(game)]);throw Error('offline');},now:clock});
 assert.equal(lolAnalysisReadiness(dup,now).summary.confirmed,0);
 const stale=await readLolNative(lolSeriesSnapshot,{fetcher:async url=>{if(url===LOL_NATIVE_URLS.upcoming)return response([upcoming(game)],'Sat, 26 Dec 2026 13:00:00 GMT');throw Error('offline');},now:clock});
 assert.equal(lolAnalysisReadiness(stale,now).summary.confirmed,0);
});
test('local preparation keeps public text, exact source identity, and prohibits private data / publishing',()=>{
 const r=lolAnalysisReadiness(lolSeriesSnapshot,now);
 const d=prepareLolAnalysis({matchId:game.id,title:'離線驗證',body:'賽前公開分析\n內文',rules:[rule]},r,now);
 assert.equal(d.published,false);assert.equal(d.preparationOnly,true);assert.equal(d.sourceEvidence,'saved-schedule');
 assert.throws(()=>prepareLolAnalysis({matchId:'demo:1',title:'測試',body:'內容',rules:[rule]},r,now));
 assert.throws(()=>prepareLolAnalysis({matchId:game.id,title:'測試',body:'私人投注',rules:[rule]},r,now));
 assert.throws(()=>prepareLolAnalysis({matchId:game.id,title:'測試',body:'內容',rules:[rule,rule]},r,now));
});
const maps=w=>w.map((winner,i)=>({id:'offline:'+i,number:i+1,winner}));
test('BO1/BO3/BO5 winner, handicap, total maps, exact score, map winner and unplayed map',()=>{
 assert.deepEqual(gradeLolAnalysis([rule],1,1,0,maps(['a'])),['hit']);
 assert.deepEqual(gradeLolAnalysis([rule,{market:'map_spread',side:'b',line:1},{market:'total_maps',direction:'over',line:3},{market:'exact_score',aScore:2,bScore:1},{market:'map_winner',map:2,side:'b'}],3,2,1,maps(['a','b','a'])),['hit','push','push','hit','hit']);
 assert.deepEqual(gradeLolAnalysis([{market:'map_winner',map:5,side:'a'},{market:'map_spread',side:'a',line:-1.5},{market:'total_maps',direction:'under',line:4.5}],5,3,0,maps(['a','a','a'])),['void','hit','hit']);
 for(const bad of [[2,0,maps(['a'])],[2,1,maps(['a','a','b'])],[2,2,maps(['a','b','a','b'])]])assert.throws(()=>gradeLolAnalysis([rule],3,...bad));
 assert.throws(()=>validateLolAnalysisRules([{market:'exact_score',aScore:3,bScore:1}],3));
 assert.throws(()=>validateLolAnalysisRules([{market:'map_winner',map:4,side:'a'}],3));
 assert.throws(()=>validateLolAnalysisRules([{market:'map_spread',side:'a',line:.25}],3));
});
test('real old finals without original kickoff cannot be graded and draft never enters performance',()=>{
 assert.equal(lolOutcomeCandidate({draft:{matchId:'fake'},match:game,packet:lolSeriesSnapshot,archive,now,publishedAt:now}).state,'review');
 // Offline fixture crafted with one real archived series and hypothetical original kickoff;
 // never published or imported. Exact time / stable orientation / chronology are tested.
 const e=lolSeriesEvidence(lolSeriesSnapshot,archive,now).matched[0],base=lolSeriesSnapshot.matches.find(g=>g.id===e.id);
 const startUtc=e.mapDate+'T04:00:00Z',local=e.mapDate,bestOf=Math.max(e.aScore,e.bScore)*2-1;
 const match={...base,sourceUrl:'https://trixcity.lol/event/worlds-2026#m'+base.id.slice(5),startUtc,date:local,time:'12:00',bestOf,status:'scheduled',aScore:null,bScore:null,currentGame:null};
 const final={...base,startUtc,date:local,time:'12:00',bestOf};
 const draft={matchId:match.id,matchStartAt:new Date(startUtc).toISOString(),teamA:match.a,teamB:match.b,league:match.league,bestOf,directions:[rule]};
 const p={...lolSeriesSnapshot,matches:lolSeriesSnapshot.matches.map(g=>g.id===final.id?final:g)};
 const input={draft,match,packet:p,archive,now,publishedAt:new Date(Date.parse(startUtc)-3600000).toISOString()};
 const x=lolOutcomeCandidate(input);assert.equal(x.state,'candidate');assert.equal(x.eligibleForPerformance,false);
 for(const change of [{publishedAt:startUtc},{packet:{...p,matches:[...p.matches,final]}},{packet:{...p,matches:p.matches.map(g=>g.id===final.id?{...g,previousStartUtc:startUtc}:g)}},{draft:{...draft,bestOf:1}},{draft:{...draft,preparationOnly:true,published:false}}]){
  const rejected=lolOutcomeCandidate({...input,...change});assert.equal(rejected.state,'review');assert.equal(rejected.eligibleForPerformance,false);
 }
});
test('static preparation screen is private from indexing and never submits a form',()=>{
 const page=readFileSync(new URL('../public/lol-analysis-prep.html',import.meta.url),'utf8'),member=readFileSync(new URL('../public/analyst-members.html',import.meta.url),'utf8');
 assert.match(page,/noindex,nofollow,noarchive/);assert.doesNotMatch(page,/<form\b/);assert.match(page,/線上發布及績效入帳尚未開放/);assert.match(member,/href="\/lol-analysis-prep.html"/);
});
