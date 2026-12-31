import test from 'node:test';import assert from 'node:assert/strict';
import {buildLogoIndex,teamVisual,nbaTeamDirectory} from '../public/team-visual.mjs';
import {nbaDirectLogoUrl} from '../public/nba-direct-logo-sources.mjs';
import {approvedTeamLogos} from '../public/team-logo-registry.mjs';
import {selectMatches,nbaSnapshotDates,taipeiDate} from '../public/model.mjs';
import {readFileSync,existsSync} from 'node:fs';
const m={sport:'basketball',league:'NBA',source:'bdl-nba',demo:false,home:'波士頓塞爾提克',homeId:'nba-team-BOS'};
const row={sport:'basketball',league:'NBA',teamId:'nba-team-BOS',teamName:'波士頓塞爾提克',path:'/team-logos/nba/bos.png',sourceUrl:'https://example.invalid/authorized-source',permissionRef:'TEST FIXTURE ONLY',usage:'web-display'};
test('all 30 official NBA identities mapped, direct source separate from approved marks',()=>{
 assert.equal(nbaTeamDirectory.length,30);assert.equal(new Set(nbaTeamDirectory.map(x=>x.teamId)).size,30);assert.equal(approvedTeamLogos.length,0);
 for(const t of nbaTeamDirectory)assert.deepEqual(teamVisual({...m,home:t.zhTW,homeId:t.teamId},'home'),{kind:'direct',text:t.abbreviation,src:nbaDirectLogoUrl(t.abbreviation)});
});
test('all archived NBA team identities resolve exactly; only fixed official source references',()=>{
 for(const date of nbaSnapshotDates)for(const game of selectMatches({sport:'basketball',date})){
  for(const side of ['home','away']){const v=teamVisual(game,side);assert.equal(v.kind,'direct');assert.equal(v.src,nbaDirectLogoUrl(v.text));assert.match(v.text,/^[A-Z]{3}$/)}
 }
});
test('every fictional sport fixture is isolated from true image assets',()=>{
 const idx=buildLogoIndex([row]);
 for(const sport of ['baseball','lol'])for(const game of selectMatches({sport,date:taipeiDate()}))for(const side of ['home','away'])assert.equal(teamVisual(game,side,idx).kind,'demo');
 for(const suspect of [{...m,demo:true},{...m,source:'demo'},{...m,demo:undefined}])assert.equal(teamVisual(suspect,'home',idx).src,null);
});
test('approved asset selection requires exact sport, league, id, identity and source; no external URL',()=>{
 const idx=buildLogoIndex([row]);assert.deepEqual(teamVisual(m,'home',idx),{kind:'official',text:'BOS',src:row.path});
 for(const x of [{...m,home:'不明隊'},{...m,source:'unknown'},{...m,homeId:'nba-team-LAL'},{...m,sport:'football',league:'英超'}])assert.equal(teamVisual(x,'home',idx).src,null);
});
test('manifest rejects unreviewed or invalid local paths, duplicate, wrong ID, scope and metadata',()=>{
 for(const change of [{path:'https://example.invalid/logo.png'},{path:'/team-logos/nba/../bos.png'},{path:'/team-logos/nba/bos.svg'},{permissionRef:''},{usage:'unknown'},{sourceUrl:'http://example.invalid'},{teamName:'錯誤隊名'},{league:'MLB'}])assert.throws(()=>buildLogoIndex([{...row,...change}]));
 assert.throws(()=>buildLogoIndex([row,row]),/LOGO_DUPLICATE/);
 for(const r of approvedTeamLogos)assert.ok(existsSync(new URL('../public'+r.path,import.meta.url)));
});
test('source page discloses unconfirmed authorization and exact CDN scope',()=>{
 const app=readFileSync(new URL('../public/app.mjs',import.meta.url),'utf8'),cfg=readFileSync(new URL('../vercel.json',import.meta.url),'utf8');
 assert.match(app,/公開或商業使用權尚未確認/);assert.match(cfg,/img-src 'self' data: https:\/\/cdn\.nba\.com\/logos\/nba\/ /);assert.match(app,/teamDetail\(m(?:,clock)?\)/);assert.match(app,/teamDirectory\(\)/);
});
test('all match cards and details use team marks across four sports, NBA and vetted football source images',async()=>{
 const loc={hash:'#home'},app={innerHTML:'',handlers:{},addEventListener(k,f){this.handlers[k]=f},querySelector(){return null}},nav={innerHTML:''},listeners={};globalThis.document={querySelector:s=>s==='#app'?app:nav};globalThis.location=loc;globalThis.window={addEventListener(k,f){listeners[k]=f},scrollTo(){},history:{replaceState(_a,_b,h){loc.hash=h}}};
 const go=h=>{loc.hash=h;listeners.hashchange();return app.innerHTML};
 try{await import('../public/app.mjs?beta34a');for(const sport of ['baseball','football','lol','basketball']){
  const date=sport==='basketball'?nbaSnapshotDates[0]:sport==='football'?'2026-12-26':taipeiDate();const html=go('#'+sport+'?date='+date+'&status=all');assert.match(html,/team-mark/);if(sport==='basketball')assert.match(html,/class="team-mark direct nba-logo"/);else assert.doesNotMatch(html,/class="team-mark [^"]*nba-logo/);if(sport==='basketball')assert.match(html,/<img src="https:\/\/cdn\.nba\.com\/logos\/nba\//);else if(sport==='football')assert.match(html.slice(html.indexOf('<h2>賽事中心')),/<img /);else assert.doesNotMatch(html.slice(html.indexOf('<h2>賽事中心')),/<img /);
  const game=selectMatches({sport,date})[0];const detail=go('#match/'+game.id);assert.match(detail,/team-detail-marks/);if(sport==='basketball')assert.equal((detail.match(/class="team-mark direct nba-logo"/g)||[]).length,2);else assert.doesNotMatch(detail,/class="team-mark [^"]*nba-logo/);if(sport==='basketball')assert.match(detail,/<img src="https:\/\/cdn\.nba\.com\/logos\/nba\//);else if(sport==='football')assert.match(detail,/<img /);else assert.doesNotMatch(detail,/<img /);
 }
 const failedImage={hidden:false,matches:s=>s==='.team-mark img'};app.handlers.error({target:failedImage});assert.equal(failedImage.hidden,true);
 const html=go('#basketball');assert.equal((html.match(/class="team-directory-row"/g)||[]).length,30);assert.equal((html.match(/class="team-directory-row"><span class="team-mark direct nba-logo"/g)||[]).length,30);assert.ok(html.includes('referrerpolicy="no-referrer"'));for(const t of nbaTeamDirectory)assert.ok(html.includes(nbaDirectLogoUrl(t.abbreviation)));
 }finally{delete globalThis.document;delete globalThis.location;delete globalThis.window}
});

test('NBA transparent image styling is scoped and fallback only hides after a successful load',()=>{
 const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
 assert.ok(css.includes('.team-mark.nba-logo img{background:transparent;'));
 assert.ok(css.includes('.team-mark.nba-logo:has(>img.logo-ready:not([hidden])){background:transparent;border-color:transparent;'));
 assert.ok(css.includes('.team-mark.nba-logo:has(>img.logo-ready:not([hidden]))>span:first-child{visibility:hidden}'));
 assert.ok(css.includes('.team-mark.direct img{background:#f4f7fa;'));
});
