import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {nbaTeamDirectory} from '../public/team-visual.mjs';
import {nbaDirectLogoUrl} from '../public/nba-direct-logo-sources.mjs';
import {approvedTeamLogos} from '../public/team-logo-registry.mjs';
const manifest=JSON.parse(readFileSync(new URL('../docs/nba-official-logo-sources.json',import.meta.url),'utf8'));
test('NBA verified global inventory and primary display references cover every team exactly once',()=>{
 assert.equal(manifest.rows.length,30);
 for(const field of ['teamId','nbaId','sourceUrl'])assert.equal(new Set(manifest.rows.map(r=>r[field])).size,30);
 for(const t of nbaTeamDirectory){
  const r=manifest.rows.find(r=>r.teamId===t.teamId);
  assert.ok(r);
  assert.equal(r.teamName,t.zhTW);
  assert.equal(r.abbreviation,t.abbreviation);
  assert.equal(r.sourceUrl,'https://cdn.nba.com/logos/nba/'+r.nbaId+'/global/L/logo.svg');
  assert.equal(r.officialPageImageLoaded,true);
  assert.equal(nbaDirectLogoUrl(t.abbreviation),'https://cdn.nba.com/logos/nba/'+r.nbaId+'/primary/L/logo.svg');
  assert.notEqual(nbaDirectLogoUrl(t.abbreviation),r.sourceUrl);
 }
});
test('source verification does not grant publication permission',()=>{
 for(const r of manifest.rows){
  assert.equal(r.permissionStatus,'unverified');
  assert.equal(r.publish,false);
  assert.ok(!approvedTeamLogos.some(a=>a.sourceUrl===r.sourceUrl));
 }
});
test('direct source whitelist rejects unknown keys and inherited properties',()=>{
 for(const val of ['__proto__','constructor','LAL/../../other','lal','',null,undefined])assert.equal(nbaDirectLogoUrl(val),null);
});

test('primary display references stay on the existing exact official CDN scope',()=>{
 const urls=nbaTeamDirectory.map(t=>nbaDirectLogoUrl(t.abbreviation));
 assert.equal(new Set(urls).size,30);
 for(const url of urls)assert.match(url,/^https:\/\/cdn\.nba\.com\/logos\/nba\/\d{10}\/primary\/L\/logo\.svg$/);
 assert.equal(nbaDirectLogoUrl('POR'),'https://cdn.nba.com/logos/nba/1610612757/primary/L/logo.svg');
 assert.equal(nbaDirectLogoUrl('WAS'),'https://cdn.nba.com/logos/nba/1610612764/primary/L/logo.svg');
});
