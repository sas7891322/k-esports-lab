import test from 'node:test';
import assert from 'node:assert/strict';
import {followedPeople,followedPublicRows,latestFollowedGroups} from '../public/analyst-following-core.mjs';
import {groupMatchAnalyses} from '../public/analyst-match-groups.mjs';

const people=[{id:'author-a',name:'甲'},{id:'author-b',name:'乙'},{id:'qa-test',name:'測試帳號'}];
function row(key,id,time,match='game-1',other={}){
 return {key:'NBA:'+key,id:key,sport:'NBA',analystId:id,visible:true,publishedAt:time,match:{id:match,startAt:'2026-12-30T01:00:00.000Z',date:'2026-12-30',home:'主隊',away:'客隊',league:'NBA'},title:'分析',directions:[{market:'winner',label: key,state:'pending'}],...other};
}
const t='2026-12-29T02:00:00.000Z';
const rows=[row('a','author-a',t),row('b','author-b',t),row('hidden','author-a',t,'game-2',{hidden:true}),row('draft','author-a',null,'game-3',{visible:false}),row('qa','qa-test',t),row('history','author-a',t,'game-4',{historyOnly:true}),row('excluded','author-a',t,'game-5',{performanceExcluded:true}),row('unknown','unknown',t)];
const model={valid:true,people,rows,performanceRows:[...rows,row('archive','author-a',t)]};
test('follow feed isolates reviewed public authors and public article rows; never history/draft/hidden/QA',()=>{
 assert.deepEqual(followedPeople(model,['author-a','author-a','qa-test','unknown']).map(p=>p.id),['author-a']);
 assert.deepEqual(followedPublicRows(model,['author-a','qa-test','unknown']).map(r=>r.id),['a']);
 assert.deepEqual(followedPublicRows(model,['author-a','author-b'],'author-b').map(r=>r.id),['b']);
 assert.deepEqual(followedPublicRows(model,['author-a'],'author-b'),[]);
 assert.deepEqual(followedPublicRows(model,[]),[]);
 assert.deepEqual(followedPublicRows({...model,valid:false},['author-a']),[]);
});
test('follow uses stable ID after nickname changes and works with verified partial public rows',()=>{
 const renamed={...model,people:[{...people[0],name:'改名後'},people[1]],directComplete:false};
 assert.deepEqual(followedPublicRows(renamed,['author-a']).map(r=>r.id),['a']);
 assert.deepEqual(followedPeople(renamed,['author-a']).map(p=>p.name),['改名後']);
});
test('latest published match first, uses only displayed picks and preserves grouping across multiple authors',()=>{
 const groups=groupMatchAnalyses([
  row('older','author-a','2026-12-28T10:00:00.000Z','game-z'),
  row('newer','author-a','2026-12-29T11:00:00.000Z','game-a'),
  row('most-recent','author-b','2026-12-29T12:00:00.000Z','game-z'),
  row('unfollowed','author-b','2026-12-29T23:00:00.000Z','game-q')
 ]);
 const ordered=latestFollowedGroups(groups);
 assert.deepEqual(ordered.map(g=>g.match.id),['game-q','game-z','game-a']);
 assert.equal(ordered[1].articleCount,2);
 const only=groupMatchAnalyses(followedPublicRows({...model,rows:[row('older','author-a','2026-12-28T10:00:00.000Z','game-z'),row('newer','author-a','2026-12-29T11:00:00.000Z','game-a'),row('most-recent','author-b','2026-12-29T12:00:00.000Z','game-z')]},['author-a']));
 assert.deepEqual(latestFollowedGroups(only).map(g=>g.match.id),['game-a','game-z']);
});
