import test from 'node:test';
import assert from 'node:assert/strict';
import {groupMatchAnalyses,matchDay,authorDates,optionalArticleText,analysisHref} from '../public/analyst-match-groups.mjs';
import {makeRequest} from '../public/analyst-management-core.mjs';
const start='2027-01-01T17:00:00.000Z',now='2027-01-01T12:00:00.000Z',match={id:'bdl-nba:123',home:'Home',away:'Away',league:'NBA',startAt:start};
const direction=(market,label,state='pending')=>({market,label,state});
const row=(key,sport,analystId,dirs,extra={})=>({key,sport,analystId,visible:true,publishedAt:now,match,directions:dirs,...extra});
test('Taipei date, sports and match IDs are consistent; no cross-sport leakage',()=>{
 assert.equal(matchDay(start),'2027-01-02');
 assert.deepEqual(authorDates([{...match,sport:'NBA'},{...match,sport:'football',startAt:'2027-01-02T20:00:00Z'}],'NBA'),['2027-01-02']);
 const rows=[row('NBA:a','NBA','alice',[direction('winner','Home ML'),direction('total','大 220.5')]),row('NBA:b','NBA','bob',[direction('winner','Away ML')]),row('football:a','football','alice',[direction('football','主勝')]),row('NBA:hidden','NBA','alice',[direction('spread','+5')],{visible:false}),row('NBA:qa','NBA','qa',[direction('spread','+8')],{performanceExcluded:true})];
 const g=groupMatchAnalyses(rows,{sport:'NBA',date:'2027-01-02',match:match.id});
 assert.equal(g.length,1);assert.equal(g[0].articleCount,2);assert.deepEqual(g[0].markets.map(m=>[m.market,m.entries.length]),[['winner',2],['total',1]]);
 assert.equal(groupMatchAnalyses(rows,{sport:'football'})[0].markets[0].market,'football');
 assert.equal(groupMatchAnalyses(rows,{date:'2027-01-01'}).length,0);
 assert.equal(groupMatchAnalyses(rows,{market:'total'})[0].articleCount,1);
 assert.equal(groupMatchAnalyses(rows,{state:'hit'}).length,0);
 assert.equal(groupMatchAnalyses(rows,{match:'different'}).length,0);
});
test('baseball category excludes other sports, legacy text-only analysis remains visible',()=>{
 const rows=[row('MLB:a','MLB','alice',[direction('winner','Home')]),row('CPBL:b','CPBL','bob',[direction('winner','Away')]),row('NBA:c','NBA','alice',[])];
 assert.deepEqual(groupMatchAnalyses(rows,{sport:'baseball'}).map(g=>g.sport),['MLB','CPBL']);
 assert.equal(groupMatchAnalyses(rows,{sport:'NBA'})[0].markets[0].market,'text');
});
test('optional title and body use only explicitly selected directions and remain API-compatible',()=>{
 const fields=optionalArticleText({match,labels:['Home 獨贏','全場小 220.5']});
 assert.deepEqual(fields,{title:'Away vs Home',summary:'Home 獨贏；全場小 220.5',body:'Home 獨贏；全場小 220.5'});
 const request=makeRequest('article',{sport:'NBA',analystId:'editorial-desk',matchStartAt:start,preparationOnly:false,draft:{schemaVersion:1,id:'fixture-optional',matchId:match.id,source:'analysis-center',category:'general',audience:'public',...fields,directions:[{market:'winner',side:'home'},{market:'total',direction:'under',line:220.5}]}},now);
 assert.equal(request.payload.draft.directions.length,2);
 assert.equal(optionalArticleText({title:'  自訂標題 ',body:'  自訂內容 ',match,labels:['Home']}).body,'自訂內容');
 assert.equal(analysisHref({sport:'NBA',date:'2027-01-02',match:match.id}),'/analysts.html?sport=NBA&date=2027-01-02&match=bdl-nba%3A123');
});
