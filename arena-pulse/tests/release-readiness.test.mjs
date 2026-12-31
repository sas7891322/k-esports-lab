import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {config} from '../server/analyst-neon-adapter.mjs';
const read=p=>readFileSync(p,'utf8');
test('member hub preserves mock reader entitlements and routes authorized analysts to actual login',()=>{
 const a=read('public/account.html');
 assert.match(a,/href="\/analyst-members\.html"/);
 assert.match(a,/一般讀者會員、訂閱及付款目前尚未開放/);
 for(const id of ['scenario','apply-scenario','reset-scenario','entitlements','sport-access'])assert.ok(a.includes('id="'+id+'"'));
 assert.doesNotMatch(a,/<form|type="password"|type="email"|https?:\/\//);
});
test('main performance navigation points to the history-backed analyst ranking and preserves legacy route',()=>{
 const a=read('public/app.mjs'),b=read('public/analysts.html');
 assert.ok(a.includes("id==='performance'?'/analysts.html?view=rank'"));
 assert.ok(a.includes('function performanceBlock()'));
 assert.ok(b.includes('href="/#performance"'));
 assert.match(b,/30 筆有效方向及 20 場不同賽事/);
});
test('source fallbacks are explicit and do not provide unlicensed native live data',()=>{
 const cpbl=read('public/baseball-schedule.html'),lol=read('public/lol-schedule.html');
 assert.match(cpbl,/CPBL 即時比分尚無已確認授權的免費原生來源/);
 assert.match(cpbl,/https:\/\/www\.cpbl\.com\.tw\/schedule/);
 assert.match(lol,/ReadyCheck 比分元件（每 3 分鐘刷新）/);
 assert.match(lol,/並非 5 分鐘即時/);
});
test('production and arbitrary previews cannot enable isolated analyst member configuration',()=>{
 const environment={AP_MEMBER_ENABLED:'true',AP_MEMBER_AUTH_URL:'https://test.neonauth.us-east-1.aws.neon.tech/auth',AP_MEMBER_DATA_URL:'https://test.apirest.us-east-1.aws.neon.tech/rest/v1',AP_MEMBER_ORIGIN:'https://arena-pulse-git-analyst-center-development-zk98.vercel.app'};
 assert.equal(config({...environment,VERCEL_ENV:'production',VERCEL_GIT_COMMIT_REF:'analyst-center-development'}),null);
 assert.equal(config({...environment,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'main'}),null);
 assert.ok(config({...environment,VERCEL_ENV:'preview',VERCEL_GIT_COMMIT_REF:'analyst-center-development'}));
});
