import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedSeasonView} from '../public/nba-season-reviewed.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {nbaOfficialResultReviews} from '../public/nba-official-review-data.mjs';
import {nbaTeams} from '../public/nba-teams.mjs';
import {emptySeason,checkSeasonArchive,filterSeason} from '../public/nba-season-core.mjs';
import {selectMatches} from '../public/model.mjs';

const now=Date.parse('2026-12-30T12:45:00Z');
const observedAt='2026-12-30T02:00:00.000Z';
const team=id=>{
 const n=nbaTeams.findIndex(t=>'nba-team-'+t.abbreviation===id);
 return {id:n+1,name:nbaTeams[n].english};
};
const rows=Object.entries(nbaOfficialResultReviews).map(([id,e],i)=>({
 id:Number(id.slice(8)),season:2026,sourceDate:'2026-12-29',startAt:e.startAt,home:team(e.homeId),away:team(e.awayId),
 status:i===0?'final':i===1?'live':'scheduled',homeScore:i===0?100:i===1?20:null,awayScore:i===0?99:i===1?18:null,stage:'例行賽',period:i===0?4:i===1?1:0,clock:i===1?'5:00':null,observedAt
}));
const archive=games=>({...emptySeason(2026,observedAt),games});
test('all six reviewed finals match shared scoreboard; stale source rows remain unchanged',()=>{
 const a=archive(rows);checkSeasonArchive(a,{now});
 const before=JSON.stringify(a);
 const {view,reviews,identityHolds}=reviewedSeasonView(a,{now});
 const homepage=selectMatches({sport:'basketball',date:'2026-12-30'});
 assert.equal(reviews.size,6);assert.equal(identityHolds.size,0);
 for(const g of view.games){
  const id='bdl-nba:'+g.id, m=homepage.find(e=>e.id===id),r=nbaOfficialResultReviews[id];
  assert.equal(g.status,'final');assert.equal(g.homeScore,m.homeScore);assert.equal(g.awayScore,m.awayScore);
  assert.equal(g.homeScore,r.homeScore);assert.equal(g.awayScore,r.awayScore);
  assert.equal(g.clock,null);assert.equal(reviews.get(g.id).official,true);
  assert.equal(reviews.get(g.id).sourceObservedAt,observedAt);
  assert.equal(reviews.get(g.id).checkedAt,r.checkedAt);
 }
 assert.equal(reviews.get(rows[0].id).sourceFinalConflict,true);
 assert.equal(filterSeason(view,{status:'final',date:'2026-12-30'}).length,6);
 assert.equal(filterSeason(view,{status:'live',date:'2026-12-30'}).length,0);
 assert.equal(JSON.stringify(a),before);checkSeasonArchive(a,{now});
});
test('wrong teams, time, missing kickoff, unmatched ID and future review never apply',()=>{
 for(const row of [{...rows[0],home:rows[1].home},{...rows[0],startAt:'2026-12-30T00:30:00.000Z'},{...rows[0],startAt:null}]){
  const {view,reviews,identityHolds}=reviewedSeasonView(archive([row]),{now});
  assert.equal(view.games[0],row);assert.equal(reviews.size,0);assert.equal(identityHolds.has(row.id),true);
 }
 const unknown={...rows[0],id:999999999};
 assert.equal(reviewedSeasonView(archive([unknown]),{now}).view.games[0],unknown);
 assert.equal(reviewedSeasonView(archive(rows),{now:Date.parse(observedAt)}).reviews.size,0);
 assert.equal(reviewedSeasonView(archive(rows),{now,history:[{}]}).reviews.size,0);
});
test('display also recognizes earlier validated reviewed results without overstating NBA official proof',()=>{
 const e=nbaHistory.flatMap(s=>s.events).find(e=>e.status==='final'&&!nbaOfficialResultReviews[e.id]);
 assert.ok(e);
 const row={...rows[0],id:Number(e.externalId),startAt:e.startAt,home:team(e.homeId),away:team(e.awayId),status:'scheduled',homeScore:null,awayScore:null,period:0,clock:null};
 const {view,reviews}=reviewedSeasonView(archive([row]),{now});
 assert.equal(view.games[0].homeScore,e.homeScore);assert.equal(view.games[0].awayScore,e.awayScore);
 assert.equal(reviews.get(row.id).official,false);
});
