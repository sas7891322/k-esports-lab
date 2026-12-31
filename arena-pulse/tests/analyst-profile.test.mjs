import test from 'node:test';
import assert from 'node:assert/strict';
import {profileOverview,publicPerson} from '../public/analyst-profile-core.mjs';
import {performance} from '../public/analyst-directory-core.mjs';
const now='2026-12-30T04:00:00.000Z',author='author-1',people=[{id:author,name:'暱稱'},{id:'author-2',name:'其他'},{id:'qa-fixture',name:'合成'}];
function row(id,date,dirs,extra={}){
 return {key:'NBA:'+id,analystId:author,visible:true,publishedAt:'2026-11-01T00:00:00.000Z',sport:'NBA',match:{date,startAt:date+'T01:00:00.000Z',id},directions:dirs.map(([market,state])=>({market,state,label:'不應重建下架方向'})),...extra};
}
const base={valid:true,directComplete:true,errors:[],people};
const scope={analystId:author,sport:'all',period:'all',market:'all'};
const rows=[
 row('old','2026-11-20',[['winner','miss']]),
 row('hidden','2026-12-29',[['winner','hit'],['total','push']],{hidden:true,historyOnly:true,title:'不應公開'}),
 row('new','2026-12-30',[['total','hit'],['winner','pending']]),
 row('other','2026-12-30',[['winner','miss']],{analystId:'author-2'}),
 row('qa','2026-12-30',[['winner','hit']],{performanceExcluded:true}),
 row('draft','2026-12-30',[['winner','hit']],{visible:false}),
 row('later','2026-12-31',[['winner','pending']])
];
test('profile uses the stable public ID, only eligible history, and no hidden article text',()=>{
 const r=profileOverview({...base,rows:[],performanceRows:rows},scope,now);
 assert.equal(r.available,true);
 assert.deepEqual(r.stats,{articles:3,hit:2,miss:1,push:1,pending:1,decided:3,rate:2/3,decidedMatches:3});
 assert.equal(r.hiddenArticles,1);
 assert.deepEqual(r.recent.map(x=>x.state),['hit','hit','push','miss']);
 assert.ok(r.recent.every(x=>!Object.hasOwn(x,'label')&&!Object.hasOwn(x,'title')));
 assert.equal(JSON.stringify(r).includes('不應'),false);
 assert.equal(performance([rows[2],rows[4]],scope,now).decidedMatches,1);
 assert.deepEqual(profileOverview({...base,people:[{id:author,name:'改過暱稱'}],performanceRows:rows},scope,now),r);
});
test('sport, market and Taipei date filters match recent outcomes and population',()=>{
 const ranged=profileOverview({...base,performanceRows:rows},{...scope,sport:'NBA',period:'7',market:'winner'},now);
 assert.equal(ranged.stats.hit,1);assert.equal(ranged.stats.miss,0);assert.equal(ranged.stats.pending,1);assert.equal(ranged.stats.decidedMatches,1);
 assert.deepEqual(ranged.recent.map(x=>[x.date,x.market,x.state]),[['2026-12-29','winner','hit']]);
 const total=profileOverview({...base,performanceRows:rows},{...scope,market:'total'},now);
 assert.deepEqual(total.recent.map(x=>x.state),['hit','push']);
});
test('zero settled uses null rate; incomplete, invalid, unsupported and QA profiles do not present zero as a result',()=>{
 const empty=profileOverview({...base,performanceRows:[]},scope,now);
 assert.equal(empty.available,true);assert.equal(empty.stats.rate,null);
 for(const model of [{...base,directComplete:false},{...base,valid:false},{...base,errors:['NBA']}])assert.equal(profileOverview(model,scope,now).stats,null);
 for(const id of ['unknown','qa-fixture'])assert.equal(profileOverview({...base,performanceRows:rows},{...scope,analystId:id},now).available,false);
 assert.equal(profileOverview({...base,performanceRows:rows},{...scope,sport:'MLB'},now).available,false);
 assert.equal(publicPerson(people[2]),false);
});
test('recent results are capped at ten, newest first, no pending rows',()=>{
 const entries=Array.from({length:12},(_,i)=>row('r'+i,'2026-12-'+String(i+10).padStart(2,'0'),[['winner','miss']]));
 const r=profileOverview({...base,performanceRows:entries},scope,now);
 assert.equal(r.recent.length,10);assert.equal(r.recent[0].date,'2026-12-21');assert.equal(r.recent.at(-1).date,'2026-12-12');
});
