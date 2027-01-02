import test from 'node:test';
import assert from 'node:assert/strict';
import {extendedSettlementCandidate,extendedSettlementPreview} from '../server/analyst-extended-settlement-candidate.mjs';
import {baseballSourcePacket} from '../public/baseball-source-data.mjs';
import {cpblSourcePacket} from '../public/baseball-cpbl-source-data.mjs';
import cpblArchive from '../public/cpbl-history-data.mjs';
import cpblMaintained from '../public/cpbl-history-maintained-data.mjs';
import {combineCpblHistory} from '../public/cpbl-history-maintenance.mjs';
import {assertCpblHistory} from '../public/cpbl-history-core.mjs';
import {mlbArchiveAgreement,cpblArchiveAgreement} from '../public/baseball-analysis-core.mjs';
import {lolSeriesSnapshot} from '../public/lol-series-data.mjs';
import archive from '../public/lol-2026-archive-data.mjs';
import {lolSeriesEvidence} from '../public/lol-analysis-readiness.mjs';
const now='2026-12-30T14:00:00.000Z';
const fullFinal=g=>g.status==='final'&&g.inning>=9&&g.awayInnings?.length===g.inning&&[g.inning-1,g.inning].includes(g.homeInnings?.length)&&g.homeInnings.every(Number.isInteger)&&g.awayInnings.every(Number.isInteger)&&g.homeInnings.reduce((a,b)=>a+b,0)===g.homeScore&&g.awayInnings.reduce((a,b)=>a+b,0)===g.awayScore;
const mlb=baseballSourcePacket.games.find(fullFinal);
const cpbl=cpblArchiveAgreement(cpblSourcePacket,combineCpblHistory(assertCpblHistory(cpblArchive),cpblMaintained),now).find(fullFinal);
for(const [sport,final] of [['MLB',mlb],['CPBL',cpbl]]){
 test(sport+' : verified archived final, immutable pregame draft; candidate never counts as a ledger record',()=>{
  assert(final);
  const match={...final,status:'scheduled',homeScore:null,awayScore:null};
  const draft={sport,published:true,matchId:match.id,matchStartAt:match.startAt,directions:[{market:'winner',side:'home'}]};
  const publishedAt=new Date(Date.parse(match.startAt)-3600000).toISOString();
  const verified=sport==='MLB'?mlbArchiveAgreement({games:[final]},{games:[structuredClone(final)]},now):[final];
  const evidence={baseball:{[sport]:verified}};
  const input={sport,draft,match,publishedAt,now,evidence};
  const r=extendedSettlementCandidate(input);
  assert.equal(r.state,'candidate');assert.equal(r.eligibleForPerformance,false);
  assert.equal(r.outcomes[0],final.homeScore>final.awayScore?'hit':'miss');
  for(const p of [{draft:{...draft,published:false}},{draft:{...draft,preparationOnly:true}},{publishedAt:match.startAt},{evidence:{}},{evidence:{baseball:{[sport]:[final,final]}}}]){
   assert.equal(extendedSettlementCandidate({...input,...p}).state,'review');
  }
  assert.throws(()=>extendedSettlementPreview([{...input,id:'a'},{...input,id:'a'}],evidence,now));
 });
}
test('LoL : complete series plus map archive, exact identity, no published-performance mutation',()=>{
 const e=lolSeriesEvidence(lolSeriesSnapshot,archive,now).matched[0];
 const base=lolSeriesSnapshot.matches.find(g=>g.id===e.id);
 const startUtc=e.mapDate+'T04:00:00Z',bestOf=Math.max(e.aScore,e.bScore)*2-1;
 const match={...base,sourceUrl:'https://trixcity.lol/event/worlds-2026#m'+base.id.slice(5),startUtc,date:e.mapDate,time:'12:00',bestOf,status:'scheduled',aScore:null,bScore:null,currentGame:null};
 const final={...base,startUtc,date:e.mapDate,time:'12:00',bestOf};
 const draft={sport:'LoL',published:true,matchId:match.id,matchStartAt:new Date(startUtc).toISOString(),teamA:match.a,teamB:match.b,league:match.league,bestOf,directions:[{market:'series_winner',side:'a'}]};
 const lolPacket={...lolSeriesSnapshot,matches:lolSeriesSnapshot.matches.map(g=>g.id===final.id?final:g)};
 const evidence={lolPacket,lolArchive:archive};
 const input={sport:'LoL',draft,match,publishedAt:new Date(Date.parse(startUtc)-3600000).toISOString(),now,evidence};
 const r=extendedSettlementPreview([{...input,id:'lol-offline'}],evidence,now)[0];
 assert.equal(r.state,'candidate');assert.equal(r.eligibleForPerformance,false);
 assert.equal(r.outcomes[0],e.aScore>e.bScore?'hit':'miss');
 assert.equal(extendedSettlementCandidate({...input,evidence:{}}).state,'review');
 assert.equal(extendedSettlementCandidate({...input,draft:{...draft,teamA:'wrong'}}).state,'review');
});
