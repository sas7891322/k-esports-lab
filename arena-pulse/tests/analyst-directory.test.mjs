import test from 'node:test';import assert from 'node:assert/strict';
import {validateDirectory,registerPerson,assignPerson,projectDirectory,editorialId,periodBounds,scopePublic,performance,leaderboard,parseFollows,toggleFollow,minDecided,minMatches} from '../public/analyst-directory-core.mjs';
import {projectCenter} from '../public/analyst-center-core.mjs';
import {approveDraft,confirmPublication} from '../public/article-core.mjs';
import {gradeAnalysis} from '../public/nba-settlement.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
const registered='2026-01-01T00:00:00.000Z',approvedAt='2026-01-01T01:00:00.000Z',assignedAt='2026-01-01T02:00:00.000Z',proofAt='2026-01-01T03:00:00.000Z',start='2026-01-02T02:00:00.000Z',end='2026-01-02T05:00:00.000Z',now='2026-01-03T00:00:00.000Z',digest='a'.repeat(64);
const p={id:'test-author',name:'測試作者甲',initials:'A',bio:'測試用公開資料',sports:['NBA']},q={...p,id:'other-author',name:'測試作者乙',initials:'B'};
const dir=registerPerson(registerPerson(analystDirectory,p,registered),q,registered);
const game={id:'bdl-nba:123',source:'bdl-nba',externalId:'123',sport:'basketball',league:'NBA',home:'洛杉磯湖人',away:'金州勇士',homeId:'nba-team-LAL',awayId:'nba-team-GSW',startAt:start,updatedAt:registered,date:'2026-01-02',time:'10:00',status:'scheduled',homeScore:null,awayScore:null,stage:'例行賽',demo:false};
const final={...game,status:'final',homeScore:110,awayScore:100,updatedAt:end};
const draft={schemaVersion:1,id:'test-nba',matchId:game.id,source:'analysis-center',category:'general',audience:'public',title:'測試文章',summary:'測試摘要',body:'測試正文',directions:[{market:'winner',side:'home'},{market:'total',direction:'under',line:209.5}]};
const approved=approveDraft(draft,[game],{reviewDigest:digest,now:approvedAt});
const published=confirmPublication([approved],approved.id,{observedAt:proofAt,deploymentRef:'a'.repeat(40)},[game],proofAt)[0];
const audit=draft.directions.map((rule,i)=>({...gradeAnalysis({...rule,id:draft.id+'-'+(i+1),matchId:game.id,approved:true,publishedAt:proofAt},final),sequence:1}));
const log=[{previousCount:0,newCount:audit.length,candidateDigest:digest,approvedAt:now,corrections:[]}];
const projection=(articles=[],events=[game],audit=[],reviewLog=[],at=now)=>projectCenter({nba:{articles,events,audit,reviewLog},football:{articles:[],events:[],ledger:[]}},at);
const req={sport:'NBA',articleId:draft.id,analystId:p.id};
const assigned=assignPerson(dir,projection([approved],[game],[],[],assignedAt),req,assignedAt);
test('live registry has only the editorial desk, no fabricated people or records',()=>{const d=projectDirectory(analystDirectory,projection(),now);assert.equal(d.valid,true);assert.deepEqual(d.people.map(x=>x.id),[editorialId]);assert.equal(leaderboard(d,{},now).ranked.length,0);assert.equal(performance(d.rows,{},now).rate,null);});
test('registration only accepts bounded public fields; rejects identity collisions',()=>{assert.throws(()=>registerPerson(dir,{...p,id:'new-person',name:'新作者',email:'not-public'},now));assert.throws(()=>registerPerson(dir,{...p,id:'new-person'},now));assert.throws(()=>registerPerson(dir,{...p,id:'new-person',name:'競技脈動編輯室'},now));assert.throws(()=>registerPerson(dir,{...p,id:'new-person',name:'<img>'},now));assert.throws(()=>registerPerson(dir,{...p,id:editorialId,name:'新作者'},now));});
test('unassigned legacy articles stay with the desk; pregame assignment attaches true reviewed digest',()=>{
 const legacy=projectDirectory(dir,projection([published],[final],audit,log),now);assert.equal(legacy.rows[0].analystId,editorialId);
 const d=projectDirectory(assigned,projection([published],[final],audit,log),now);assert.equal(d.valid,true);assert.equal(d.rows[0].analystId,p.id);
 assert.equal(performance(d.rows,{analystId:p.id},now).rate,.5);assert.equal(performance(d.rows,{analystId:q.id},now).rate,null);assert.equal(performance(d.rows,{analystId:editorialId},now).rate,null);
 assert.equal(performance(d.rows,{analystId:p.id,market:'winner'},now).rate,1);assert.equal(performance(d.rows,{analystId:p.id,market:'total'},now).rate,0);
});
test('no reassignment, mismatched digest, post-publication or post-start author assignment',()=>{
 assert.throws(()=>assignPerson(dir,projection([published],[game],[],[],proofAt),req,proofAt),/PREPUBLICATION/);
 assert.throws(()=>assignPerson(dir,projection([approved],[final],[],[],now),req,now),/PREPUBLICATION/);
 assert.throws(()=>assignPerson(assigned,projection([approved],[game],[],[],assignedAt),{...req,analystId:q.id},assignedAt),/ATTRIBUTION/);
 const forged={...assigned,assignments:[{...assigned.assignments[0],articleDigest:'b'.repeat(64)}]};
 assert.equal(projectDirectory(forged,projection([published],[final],audit,log),now).valid,false);
 const late={...assigned,assignments:[{...assigned.assignments[0],attributedAt:end}]};assert.equal(projectDirectory(late,projection([published],[final],audit,log),now).valid,false);
 const duplicate={...assigned,assignments:[...assigned.assignments,{...assigned.assignments[0],articleId:'second-article'}]};assert.throws(()=>validateDirectory(duplicate,now));
});
test('only real proof and reviewed outcomes count; pending candidates do not change rank',()=>{
 const unproven=projectDirectory(assigned,projection([approved],[final]),now);assert.equal(performance(unproven.rows,{analystId:p.id},now).articles,0);
 const pending=projectDirectory(assigned,projection([published],[final]),now);const stats=performance(pending.rows,{analystId:p.id},now);assert.equal(stats.pending,2);assert.equal(stats.rate,null);assert.equal(leaderboard(pending,{},now).ranked.length,0);
});
test('Taipei inclusive 7/30 days and future article access use match date',()=>{
 const at='2026-01-30T16:00:00.000Z';
 assert.deepEqual(periodBounds('7',at),{start:'2026-01-25',end:'2026-01-31'});
 assert.deepEqual(periodBounds('30',at),{start:'2026-01-02',end:'2026-01-31'});
 const base={sport:'NBA',analystId:p.id,visible:true,publishedAt:proofAt,directions:[{market:'winner',state:'hit'}]};
 const dates=['2026-01-24','2026-01-25','2026-01-31','2026-02-01'];
 const rows=dates.map((date,i)=>({...base,match:{id:String(i),date}}));
 assert.equal(scopePublic(rows,{period:'7'},at).length,2);assert.equal(scopePublic(rows,{period:'all'},at).length,3);
 assert.equal(scopePublic(rows,{period:'7',includeUpcoming:true},at).length,3);
});
const person=(id,name)=>({id,name,kind:'person',sports:['NBA']});
const author1=person('alpha','甲'),author2=person('beta','乙'),author3=person('gamma','丙');
const rowsFor=(author,matches,hits,perMatch=2)=>Array.from({length:matches},(_,i)=>({sport:'NBA',analystId:author.id,visible:true,publishedAt:proofAt,match:{id:author.id+'-'+i,date:'2026-01-02'},directions:Array.from({length:perMatch},(_,j)=>({market:j===0?'winner':'total',state:i*perMatch+j<hits?'hit':'miss'}))}));
test('rank minimum 30 decided directions AND 20 distinct matches; unranked until qualified',()=>{
 const model={valid:true,errors:[],people:[author1,author2,author3,{...author1,id:editorialId,kind:'editorial'}],rows:[...rowsFor(author1,20,29),...rowsFor(author2,15,30),...rowsFor(author3,20,25),...rowsFor({id:editorialId},20,40)]};
 const rank=leaderboard(model,{},now);
 assert.equal(minDecided,30);assert.equal(minMatches,20);
 assert.deepEqual(rank.ranked.map(x=>[x.person.id,x.rank]),[['alpha',1],['gamma',2]]);
 assert.deepEqual(rank.unranked.map(x=>x.person.id),['beta']);
 assert.equal(leaderboard(model,{market:'winner'},now).ranked.length,0);
 assert.equal(leaderboard(model,{sport:'LoL'},now).available,false);
 assert.equal(leaderboard({...model,errors:['football']},{sport:'all'},now).available,false);
 assert.equal(leaderboard({...model,errors:['football']},{sport:'NBA'},now).available,true);
});
test('ties share rank only with equal exact rate and sample sizes; pushes and pending are separate',()=>{
 const model={valid:true,errors:[],people:[author1,author2,author3],rows:[...rowsFor(author1,20,30),...rowsFor(author2,20,30),...rowsFor(author3,22,33)]};
 assert.deepEqual(leaderboard(model,{},now).ranked.map(x=>[x.person.id,x.rank]),[['gamma',1],['alpha',2],['beta',2]]);
 const extras={sport:'NBA',analystId:author1.id,visible:true,publishedAt:proofAt,match:{id:'extra',date:'2026-01-02'},directions:[{market:'winner',state:'push'},{market:'winner',state:'review'}]};
 const stats=performance([...model.rows,extras],{analystId:author1.id},now);assert.equal(stats.push,1);assert.equal(stats.pending,1);assert.equal(stats.decided,40);assert.equal(stats.rate,.75);assert.equal(stats.decidedMatches,20);
});
test('local follow parsing is isolated and tolerates malformed or stale storage',()=>{
 const people=[author1,author2];assert.deepEqual(parseFollows('not json',people),[]);assert.deepEqual(parseFollows('["alpha","alpha","unknown",3]',people),['alpha']);
 assert.deepEqual(toggleFollow(['alpha'],'beta',people),['alpha','beta']);assert.deepEqual(toggleFollow(['alpha'],'alpha',people),[]);assert.throws(()=>toggleFollow([],'unknown',people));
});
test('primary and secondary role filters never label legacy articles',()=>{
 const base={id:'nba-public-20260102-123',analystId:p.id,sport:'NBA',visible:true,publishedAt:proofAt,match:{id:game.id,date:game.date},directions:[{market:'winner',state:'hit'},{market:'total',state:'miss'}]};
 const legacy={...base,id:'old-manual'};
 assert.equal(performance([base,legacy],{market:'primary'},now).rate,1);
 assert.equal(performance([base,legacy],{market:'secondary'},now).rate,0);
 assert.equal(performance([base,legacy],{market:'primary'},now).decided,1);
 assert.equal(performance([legacy],{market:'primary'},now).rate,null);
});
