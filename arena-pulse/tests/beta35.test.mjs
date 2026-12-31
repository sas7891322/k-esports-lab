import test from 'node:test';import assert from 'node:assert/strict';
import {teamIdentities,teamIdentity,directoryTeamVisual,teamIdentityCandidates,buildReviewedTeamBindings,resolveReviewedTeamBinding,reviewedTeamVisual,sourceCanDisplayTeam} from '../public/team-identity.mjs';
import {teamVisual,buildLogoIndex} from '../public/team-visual.mjs';
import {selectMatches,nbaSnapshotDates,taipeiDate} from '../public/model.mjs';
import {readFileSync} from 'node:fs';
test('239 canonical teams, unique namespaced IDs, source visuals match the original four sport directories',()=>{
 assert.equal(teamIdentities.length,239);assert.equal(new Set(teamIdentities.map(t=>t.teamId)).size,239);
 for(const [sport,n] of Object.entries({basketball:30,baseball:36,football:96,lol:77}))assert.equal(teamIdentities.filter(t=>t.sport===sport).length,n);
 for(const t of teamIdentities){assert.equal(teamIdentity(t.teamId),t);assert.equal(directoryTeamVisual(t.teamId).src,t.visual.src);assert.ok(t.visual.src.startsWith('https://'));assert.ok(Object.isFrozen(t));assert.ok(Object.isFrozen(t.visual))}
 assert.equal(directoryTeamVisual('__proto__').src,null);
});
test('only exact full names, sport, league and matching season yield review candidates, never fuzzy binding',()=>{
 const request={sport:'football',league:'英超',season:'2026/27',name:'Arsenal'};
 assert.deepEqual(teamIdentityCandidates(request),[{teamId:'football-pl-3',name:'兵工廠',english:'Arsenal',status:'review-required'}]);
 assert.equal(teamIdentityCandidates({...request,name:'兵工廠'}).length,1);
 for(const changes of [{league:'西甲'},{season:'2027/28'},{name:'ARS'},{name:'Arsen'},{name:'Arsenal FC'},{sport:'lol'}])assert.equal(teamIdentityCandidates({...request,...changes}).length,0);
 assert.equal(teamIdentityCandidates({sport:'lol',league:'國際賽',season:'2026',name:'T1'}).length,1);
 assert.equal(teamIdentityCandidates({sport:'lol',league:'PCS',season:'2027',name:'CTBC Flying Oyster'}).length,0);
});
const binding={source:'football-data',sport:'football',league:'英超',season:'2026/27',providerTeamId:'test-arsenal',providerName:'Arsenal FC',teamId:'football-pl-3',reviewRef:'TEST FIXTURE ONLY',status:'reviewed'};
const input={...binding,demo:false};
test('reviewed provider ID + name + exact league + season mapping, no provider image passthrough',()=>{
 const map=buildReviewedTeamBindings([{...binding,sourceUrl:'https://bad.invalid/logo'}]);
 assert.equal(resolveReviewedTeamBinding(input,map).teamId,'football-pl-3');
 assert.equal(Object.hasOwn([...map.values()][0],'sourceUrl'),false);
 for(const changes of [{source:'api-football'},{providerName:'Other'},{providerTeamId:'unknown'},{season:'2027/28'},{sport:'baseball'},{league:'西甲'},{demo:true},{demo:undefined}])assert.equal(resolveReviewedTeamBinding({...input,...changes},map),null);
 for(const changes of [{status:'pending'},{reviewRef:''},{teamId:'football-es-real-madrid'},{source:'pandascore'},{season:'2027/28'}])assert.throws(()=>buildReviewedTeamBindings([{...binding,...changes}]));
 assert.throws(()=>buildReviewedTeamBindings([binding,binding]),/DUPLICATE/);assert.throws(()=>buildReviewedTeamBindings([binding,{...binding,providerTeamId:'another'}]),/DUPLICATE/);
});
test('disabled providers and forged events cannot acquire real marks; current NBA snapshots remain exact',()=>{
 const map=buildReviewedTeamBindings([binding]);assert.equal(reviewedTeamVisual(input,map),null);assert.equal(sourceCanDisplayTeam('football-data','football','英超'),false);
 const approvedLocal={sport:'football',league:'英超',teamId:'football-pl-3',teamName:'兵工廠',path:'/team-logos/football/ars.png',sourceUrl:'https://example.invalid/ars',permissionRef:'TEST ONLY',usage:'web-display'};
 const idx=buildLogoIndex([approvedLocal]);for(const source of ['bdl-nba','football-data','fake'])assert.equal(teamVisual({sport:'football',league:'英超',source,demo:false,home:'兵工廠',homeId:'football-pl-3'},'home',idx).src,null);
 for(const date of nbaSnapshotDates)for(const m of selectMatches({sport:'basketball',date}))for(const side of ['home','away'])assert.equal(teamVisual(m,side).src,directoryTeamVisual(m[side+'Id']).src);
});
test('shared scorecards and detail render correct values, home/away labels and failure fallback survives rerender',async()=>{
 const app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};const date=taipeiDate();
 globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location={hash:'#home'};globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(){}}};
 const go=h=>{location.hash=h;listeners.hashchange();return app.innerHTML};
 try{
  await import('../public/app.mjs?beta35');
  for(const sport of ['basketball','baseball','football','lol']){
   const d=sport==='basketball'?nbaSnapshotDates[0]:date,html=go('#'+sport+'?date='+d+'&status=all'),games=selectMatches({sport,date:d});
   assert.equal((html.match(/class="match-score(?: score-winner)?"/g)||[]).length,games.length*2);
   if(sport==='basketball'){assert.equal((html.match(/class="nba-scoreboard"/g)||[]).length,games.length);assert.match(html,/nba-side-home[\s\S]*nba-score-center[\s\S]*nba-score-colon[\s\S]*nba-side-away/);}
   for(const m of games){const detail=go('#match/'+m.id);const values=[...detail.matchAll(/class="detail-score(?: score-winner)?">([^<]+)<\/strong>/g)].map(x=>x[1]);assert.deepEqual(values,[String(m.homeScore??'—'),String(m.awayScore??'—')]);assert.equal((detail.match(/class="score-winner"/g)||[]).length,0);if(sport==='baseball'||sport==='lol')assert.doesNotMatch(detail,/<img /);if(sport==='football')assert.match(detail,/<img /);}
  }
  const html=go('#basketball'),url=directoryTeamVisual('nba-team-BOS').src;assert.ok(html.includes(url));
  const mark={title:''},img={matches:()=>true,getAttribute:()=>url,hidden:false,closest:()=>mark};app.handlers.error({target:img});assert.equal(img.hidden,true);assert.equal(mark.title,'隊徽暫時無法載入');const later=go('#basketball');assert.ok(!later.includes(url));assert.match(later,/隊徽暫時無法載入/);assert.ok(later.includes('波士頓塞爾提克'));
  let loaded='';app.handlers.load({target:{matches:()=>true,naturalWidth:64,classList:{add:x=>loaded=x}}});assert.equal(loaded,'logo-ready');
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});
test('no additional outbound source or access: only existing CSP images, no external connect',()=>{
 const cfg=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'));const h=Object.fromEntries(cfg.headers[0].headers.map(x=>[x.key,x.value]));assert.match(h['Content-Security-Policy'],/connect-src https:\/\/raw\.githubusercontent\.com\/sas7891322\/arena-pulse-nba-feed\/main\/nba-scores\.json/);assert.match(h['X-Robots-Tag'],/noindex/);
});
