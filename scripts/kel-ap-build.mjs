import {cpSync,renameSync,readdirSync,readFileSync,writeFileSync,mkdirSync,rmSync,existsSync,statSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
const root=process.cwd(),ap=join(root,'arena-pulse','public'),dst=join(root,'dist');
assert.equal(root,resolve(root));assert.ok(existsSync(join(ap,'index.html')));assert.ok(existsSync(join(root,'payment-result.html')));
const v=spawnSync(process.execPath,['scripts/kel-ap-verify.mjs'],{cwd:root,env:{PATH:process.env.PATH||'',TZ:'UTC',LANG:'C.UTF-8',NODE_ENV:'test'},stdio:'inherit',timeout:230000});
if(v.status!==0)throw Error('CANDIDATE_VERIFICATION_FAILED');
rmSync(dst,{recursive:true,force:true});mkdirSync(dst);cpSync(ap,dst,{recursive:true});
renameSync(join(dst,'admin.html'),join(dst,'ap-admin.html'));
function walk(dir){return readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(join(dir,x.name)):[join(dir,x.name)]);}
for(const p of walk(dst)){if(!/\.(html|mjs|js)$/.test(p))continue;const a=readFileSync(p,'utf8'),b=a.replaceAll('/admin.html','/ap-admin.html');if(a!==b)writeFileSync(p,b);}
const legacy=['about.html','admin-login.html','admin.html','contact.html','digital-content.html','index.html','league.html','match.html','matches.html','payment-result.html','recover-purchase.html','purchase-recovery-admin.html','premium.html','privacy.html','results.html','teams.html','terms.html','manifest.webmanifest','sw.js'];
for(const p of legacy){const name=p==='index.html'?'kel-legacy.html':p;assert.equal(existsSync(join(dst,name)),false,'legacy collision '+name);cpSync(join(root,p),join(dst,name));assert.deepEqual(readFileSync(join(dst,name)),readFileSync(join(root,p)));}
for(const src of walk(join(root,'assets'))){const rel=src.slice(root.length+1),out=join(dst,rel);assert.equal(existsSync(out),false,'legacy asset collision '+rel);mkdirSync(join(out,'..'),{recursive:true});cpSync(src,out);assert.deepEqual(readFileSync(out),readFileSync(src));}
const links='<p><a href="/premium.html">既有 K Premium 購買內容</a> · <a href="/recover-purchase.html">找回購買權益</a> · <a href="/kel-legacy.html">KEL 舊站入口</a> · <a href="/privacy.html">隱私權</a> · <a href="/terms.html">使用條款</a></p>';
for(const filename of ['index.html','account.html']){const path=join(dst,filename),txt=readFileSync(path,'utf8');assert.ok(txt.includes('</footer>'));writeFileSync(path,txt.replace('</footer>',links+'</footer>'));}
for(const f of ['index.html','kel-legacy.html','premium.html','payment-result.html','recover-purchase.html','purchase-recovery-admin.html','admin.html','ap-admin.html','analyst-members.html','analyst-accounts.html','app.mjs'])assert.ok(statSync(join(dst,f)).size>0);
console.log('KEL_AP_STATIC_SPLICE_PASS: '+walk(dst).length+' files; old payment/rights/asset paths preserved; AP demo admin renamed');
