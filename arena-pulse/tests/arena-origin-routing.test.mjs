import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Only the previously shared Arena Pulse alias redirects to the existing Worker-approved test origin',()=>{
 const config=JSON.parse(read('vercel.json'));
 const redirects=config.redirects;
 assert.equal(redirects.length,1);
 const r=redirects[0];assert.equal(r.source,'/:path*');assert.equal(r.destination,'https://arena-pulse-omega.vercel.app/:path*');assert.equal(r.permanent,false);
 assert.deepEqual(r.has,[{type:'host',value:'arena-pulse-zk98\\.vercel\\.app'}]);
 const host=new RegExp('^(?:'+r.has[0].value+')$');
 assert.ok(host.test('arena-pulse-zk98.vercel.app'));
 for(const h of ['arena-pulse-omega.vercel.app','arena-pulse-beta.vercel.app','wrguide.com','xarena-pulse-zk98.vercel.app','arena-pulse-zk98.vercel.app.evil.example'])assert.equal(host.test(h),false);
 assert.equal(config.buildCommand,'npm test');assert.equal(config.outputDirectory,'public');
 assert.ok(config.headers.every(v=>v.headers.some(x=>x.key==='X-Robots-Tag'&&x.value==='noindex, nofollow, noarchive')));
});
test('Public schedule links reflect actually released historical coverage',()=>{
 assert.match(read('public/baseball-schedule.html'),/MLB／早期大聯盟 1871–2026 歷史賽果/);
 assert.match(read('public/baseball-schedule.html'),/CPBL 歷史賽果（2025 起）/);
 assert.match(read('public/football-schedule.html'),/查詢歷史賽果（英超自 2000–01 起）/);
});
