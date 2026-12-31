import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {boardAnalysisIndex,boardAnalysisForRow,boardAnalysisBadge} from '../public/analyst-board-badges.mjs';
const startAt='2027-01-01T17:00:00.000Z',publishedAt='2027-01-01T12:00:00.000Z',match={id:'bdl-nba:123',startAt,home:'A',away:'B',league:'NBA'};
const make=(key,analystId,directions,extra={})=>({key,sport:'NBA',analystId,directions,visible:true,publishedAt,match,...extra});
const pick=(market,label)=>({market,label,state:'pending'});
const board={id:match.id,sport:'basketball',league:'NBA',date:'2027-01-02',exact:true};
test('homepage badge counts distinct authors and actual directions from visible verified rows only',()=>{
 const rows=[make('NBA:a','alice',[pick('winner','A'),pick('total','Under')]),make('NBA:b','bob',[pick('spread','+3')]),make('NBA:c','alice',[pick('margin','5-9')]),make('NBA:hidden','hidden',[pick('winner','hidden')],{visible:false}),make('NBA:qa','qa',[pick('winner','QA')],{performanceExcluded:true}),make('NBA:draft','draft',[pick('winner','not yet published')],{publishedAt:null})];
 const stats=boardAnalysisForRow(boardAnalysisIndex(rows),board);
 assert.deepEqual(stats,{authors:2,directions:4,articles:3});
 const html=boardAnalysisBadge(stats);
 assert.match(html,/已有分析/);assert.match(html,/2 位分析師 · 4 個推薦方向/);assert.match(html,/查看分析/);
 assert.doesNotMatch(html,/hidden|Under|QA|draft|<a/);
 assert.match(boardAnalysisBadge(stats,true),/至少 2 位分析師/);
});
test('exact match ID, supported sport and Taipei date must agree; no false badges',()=>{
 const nba=make('NBA:a','alice',[pick('winner','A')]),football=make('football:a','bob',[pick('football','主勝')],{sport:'football',match:{...match,league:'英超'}});
 const index=boardAnalysisIndex([nba,football]);
 for(const r of [{...board,id:'different'},{...board,date:'2027-01-01'},{...board,exact:false},{...board,sport:'baseball',league:'MLB'},{...board,sport:'lol',league:'LCK'},{...board,league:'WNBA'}])assert.equal(boardAnalysisForRow(index,r),null);
 assert.deepEqual(boardAnalysisForRow(index,board),{authors:1,directions:1,articles:1});
 assert.deepEqual(boardAnalysisForRow(index,{...board,sport:'football',league:'英超'}),{authors:1,directions:1,articles:1});
 assert.equal(boardAnalysisBadge(null),'');assert.equal(boardAnalysisBadge({authors:0,directions:0,articles:0}),'');
});
test('word-only legacy articles remain discoverable without inventing a direction',()=>{
 const index=boardAnalysisIndex([make('NBA:a','editorial-desk',[])]);
 const stats=boardAnalysisForRow(index,board);assert.deepEqual(stats,{authors:1,directions:0,articles:1});
 assert.match(boardAnalysisBadge(stats),/1 篇分析/);assert.doesNotMatch(boardAnalysisBadge(stats),/推薦方向/);
});
test('board uses a single shared snapshot on navigation and manual refresh, not live-score poll',()=>{
 const s=readFileSync(new URL('../public/scoreboard-ui.mjs',import.meta.url),'utf8');
 assert.match(s,/items\.map\(renderCard\)/);assert.match(s,/boardAnalysisBadge\(analysis,partial\)\+'<\/a>/);assert.match(s,/render\(\);refresh\(\);void loadAnalysis\(\)/);
 assert.match(s,/addEventListener\('click',\(\)=>\{refresh\(\);void loadAnalysis\(true\)\}\)/);
 assert.match(s,/setInterval\(refresh,30000\)/);assert.match(s,/未顯示標記不代表無分析/);
 const css=readFileSync(new URL('../public/scoreboard-shared.css',import.meta.url),'utf8');assert.match(css,/\.sb-analysis-badge\{display:flex/);assert.match(css,/@media\(max-width:800px\)\{\.sb-analysis-badge\{[^}]*min-height:44px/);
});
