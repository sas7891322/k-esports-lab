import test from 'node:test';
import assert from 'node:assert/strict';
import {withLolSecondary,validEssUrl} from '../public/lol-secondary-core.mjs';
import {lolSecondarySnapshot as deployed} from '../public/lol-secondary-data.mjs';
import {lolSeriesSnapshot as packet} from '../public/lol-series-data.mjs';
import {lolMatchDetail} from '../public/lol-match-detail-core.mjs';
import {lolBoardRows} from '../public/scoreboard-core.mjs';
// Frozen example from the public LEC 2027 winter page. Tests never depend on the moving production fixture count.
const now=Date.parse('2026-12-28T00:00:00+08:00'),url='https://esportsschedule.com/league-of-legends/events/lec-2027-winter/';
const g={id:'ess:1b3d3d73e36a306367f49e8755e628c5',league:'LEC',a:'Team Vitality',b:'GIANTX',startUtc:'2027-01-15T16:00:00Z',date:'2027-01-16',time:'00:00',bestOf:3,status:'scheduled',aScore:null,bScore:null,currentGame:null,sourceDate:null,sourceUrl:url};
const region={matches:[g],state:'available',sourceUrl:url,observedAt:'2026-12-27T17:00:00+00:00'};
const s={regions:{LEC:region}},p={matches:[{...g,id:'trix:910001',sourceUrl:'https://trixcity.lol/event/lec-2027-winter#m910001'}],archivedFinals:[]};
test('exact fixture matches primary schedule without duplicated fixtures or invented scores',()=>{
 const merged=withLolSecondary(p,s,now),c=merged.secondaryCoverage.LEC;
 assert.equal(c.available,1);assert.equal(c.matched,1);assert.equal(c.added,0);assert.equal(merged.matches.length,p.matches.length);
 assert.equal(merged.matches.filter(g=>g.secondarySourceUrl).length,1);
 assert.ok(!p.matches.some(g=>g.secondarySourceUrl));
});
test('secondary fills a genuinely uncovered league or date; real UTC and detail source retained',()=>{
 const empty={matches:[],archivedFinals:[]},m=withLolSecondary(empty,s,now);
 assert.equal(m.matches.length,1);
 const g=m.matches[0],d=lolMatchDetail(m,g.id,now);
 assert.ok(d);assert.equal(d.publication,null);assert.equal(d.completedGames,null);assert.equal(g.aScore,null);
 assert.match(lolBoardRows(m,now)[0].source,/Esports Schedule/);
 const newer=withLolSecondary(p,s,now);
 assert.equal(newer.matches.filter(x=>x.id.startsWith('ess:')).length,0);
});
test('same league can fill uncovered later dates without overriding same-day primary facts',()=>{
 const later={...g,id:'ess:00000000000000000000000000000002',a:'G2 Esports',b:'Fnatic',startUtc:'2027-01-24T15:00:00Z',date:'2027-01-24',time:'23:00',sourceUrl:'https://esportsschedule.com/league-of-legends/events/lec-2027-winter-playoffs/'};
 const nearby={...g,id:'ess:00000000000000000000000000000003',a:'G2 Esports',b:'Fnatic'};
 const secondary={regions:{LEC:{...region,matches:[g,later,nearby]}}};
 const m=withLolSecondary(p,secondary,now);
 assert.deepEqual(m.matches.map(x=>x.id),[p.matches[0].id,later.id]);
 assert.equal(m.secondaryCoverage.LEC.added,1);
 const subsequent={matches:[...p.matches,{...later,id:'trix:910002',sourceUrl:p.matches[0].sourceUrl}]};
 assert.equal(withLolSecondary(subsequent,secondary,now).matches.length,2);
 assert.ok(withLolSecondary(subsequent,secondary,now).matches.every(x=>x.id.startsWith('trix:')));
});
test('UTC date overlap, date-only primary coverage, and ambiguous supplemental slots fail closed',()=>{
 const fixture={...g,id:'ess:00000000000000000000000000000004',a:'A',b:'B'};
 const secondary={regions:{LEC:{...region,matches:[fixture]}}};
 const prev={...p.matches[0],startUtc:'2027-01-15T10:00:00Z',date:'2027-01-15',time:'18:00'};
 for(const primary of [prev,{...prev,startUtc:null,date:'2027-01-16'}]){
  assert.equal(withLolSecondary({matches:[primary]},secondary,now).secondaryCoverage.LEC.added,0);
 }
 const duplicate={...fixture,id:'ess:00000000000000000000000000000005'};
 assert.equal(withLolSecondary({matches:[]},{regions:{LEC:{...region,matches:[fixture,duplicate]}}},now).matches.length,0);
});
test('failed upstream, duplicate IDs and inconsistent dates are excluded; primary untouched',()=>{
 const copy=(x)=>({regions:{LEC:{...region,...x}}});
 for(const secondary of [copy({state:'unavailable'}),copy({matches:[{...g,date:'2027-01-01'}]}),copy({matches:[g,g]})]){
  assert.equal(withLolSecondary({matches:[]},secondary,now).matches.length,0);
 }
 const r=copy({matches:[{...g,bestOf:5}]});
 const result=withLolSecondary(p,r,now);
 assert.equal(result.secondaryCoverage.LEC.unmatched,1);assert.equal(result.matches.length,p.matches.length);
});
test('production snapshot has no fabricated live or final records; original primary IDs are preserved',()=>{
 const m=withLolSecondary(packet,deployed,Date.now());
 assert.ok(packet.matches.every(g=>m.matches.some(r=>r.id===g.id&&r.aScore===g.aScore&&r.bScore===g.bScore)));
 assert.ok(m.matches.filter(g=>g.id.startsWith('ess:')).every(g=>['scheduled','unconfirmed'].includes(g.status)&&g.aScore===null&&g.bScore===null&&g.currentGame===null));
});

test('new published event URLs stay restricted to exact designated leagues and 2027 stages',()=>{
 assert.ok(validEssUrl('https://esportsschedule.com/league-of-legends/events/lck-2027-split-2/','LCK'));
 assert.ok(!validEssUrl('https://esportsschedule.com/league-of-legends/events/lck-2027-split-2/','LEC'));
 assert.ok(!validEssUrl('https://esportsschedule.com/league-of-legends/events/lck-2027-other/','LCK'));
 assert.ok(!validEssUrl('https://evil.test/league-of-legends/events/lck-2027-split-2/','LCK'));
});

test('partial source only contributes confirmed event rows, never retained or quarantined rows',()=>{
 const g2={...g,id:'ess:00000000000000000000000000000001',sourceUrl:'https://esportsschedule.com/league-of-legends/events/lec-2027-summer/',a:'A',b:'B'};
 const region2={...region,state:'partial',matches:[g,g2],confirmedSourceUrls:[g.sourceUrl]};
 const result=withLolSecondary({matches:[]},{regions:{LEC:region2}},now);
 assert.equal(result.matches.length,1);assert.equal(result.matches[0].id,g.id);
 assert.equal(withLolSecondary({matches:[]},{regions:{LEC:region2},quarantinedFixtureIds:[g.id]},now).matches.length,0);
 assert.equal(validEssUrl('https://esportsschedule.com/league-of-legends/events/first-stand-2027/','First Stand'),true);
 assert.equal(validEssUrl('https://esportsschedule.com/league-of-legends/events/first-stand-2027/','LCK'),false);
 assert.equal(validEssUrl('https://esportsschedule.com/league-of-legends/events/lec-2027-winter-playoffs/','LEC'),true);
});

test('fixture quarantine is passed forward to final-result consistency checks',()=>{
 const snap={regions:{},quarantinedFixtureIds:['ess:00000000000000000000000000000000']};
 const result=withLolSecondary({matches:[]},snap,now);
 assert.deepEqual(result.secondaryQuarantinedFixtureIds,snap.quarantinedFixtureIds);
});


test('published placements and qualification stages are accepted only for the correct league',()=>{
 const root='https://esportsschedule.com/league-of-legends/events/';
 for(const [event,league] of [['lpl-2027-spring-placements','LPL'],['pcs-2027-split-1-seeding','PCS'],['lcp-2027-season-1-play-ins','LCP'],['vcs-2027-grand-finals','VCS']]){
  assert.ok(validEssUrl(root+event+'/',league));
  assert.ok(!validEssUrl(root+event+'/',league==='LEC'?'VCS':'LEC'));
 }
 assert.ok(!validEssUrl(root+'lpl-2027-academy/','LPL'));
});

test('elapsed supplemental fixture is visible as unconfirmed across Taipei midnight, never live or scored',()=>{
 const at=Date.parse('2027-01-16T05:00:00Z'),secondary={regions:{LEC:{...region,matches:[],state:'unavailable'}},fixtureLedger:[g]};
 const merged=withLolSecondary({matches:[],archivedFinals:[]},secondary,at);
 assert.equal(merged.matches.length,1);assert.equal(merged.matches[0].status,'unconfirmed');assert.equal(merged.matches[0].aScore,null);
 assert.equal(merged.matches[0].date,'2027-01-16');assert.equal(merged.secondaryCoverage.LEC.elapsedPending,1);
 assert.equal(lolBoardRows(merged,at)[0].kind,'pending');assert.equal(lolMatchDetail(merged,g.id,at).completedGames,null);
 assert.equal(withLolSecondary({matches:[]},secondary,at+8*86400000).matches.length,0);
 assert.equal(withLolSecondary({matches:[],archivedFinals:[{...p.matches[0],status:'final'}]},secondary,at).matches.length,0);
 assert.equal(withLolSecondary({matches:[]},{...secondary,quarantinedFixtureIds:[g.id]},at).matches.length,0);
});
