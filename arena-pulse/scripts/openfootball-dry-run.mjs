// Pull only fixed public CC0 GitHub revision, no token and no retry. No promotion/writes.
import {readFileSync} from 'node:fs';
import {buildOpenFootballSnapshot,baselineManifest,validateRevisionManifest,gitBlobHash} from '../core/openfootball-import.mjs';
import {compareOpenFootballRevisions} from '../core/openfootball-update.mjs';
import {openFootballPreview} from '../public/openfootball-preview-data.mjs';
const args=process.argv.slice(2),remote=args[0]==='--remote';
if(!['--local','--remote'].includes(args[0])||args.length>2)throw Error('usage: openfootball-dry-run.mjs --local|--remote [reviewed-manifest.json]');
const revision=validateRevisionManifest(args[1]?JSON.parse(readFileSync(args[1],'utf8')):baselineManifest);
if(revision.commit!==baselineManifest.commit&&revision.observedDate<baselineManifest.observedDate)throw Error('STALE_REVISION');
const codes=Object.keys(baselineManifest.hashes);
const cap=2_000_000;
async function pinnedRead(path){
 const url='https://api.github.com/repos/openfootball/football.json/contents/'+path+'?ref='+revision.commit;
 const res=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json','User-Agent':'ARENA-PULSE-Beta38','X-GitHub-Api-Version':'2022-11-28'}});
 if(!res.ok)throw Error('SOURCE_HTTP_'+res.status);
 const reader=res.body.getReader();let n=0;const parts=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>cap)throw Error('SOURCE_SIZE_CAP');parts.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 const doc=JSON.parse(Buffer.concat(parts).toString('utf8'));
 if(doc.type!=='file'||doc.encoding!=='base64'||typeof doc.content!=='string'||!Number.isSafeInteger(doc.size)||doc.size<0||doc.size>cap||doc.path!==path)throw Error('INVALID_GITHUB_CONTENT');
 const bytes=Buffer.from(doc.content,'base64');if(bytes.length!==doc.size||gitBlobHash(bytes)!==doc.sha)throw Error('CONTENT_HASH_MISMATCH');return bytes;
}
const files=new Map();
if(remote){
 if(process.env.OPENFOOTBALL_FREE_CONFIRMED!=='yes')throw Error('FREE_CONFIRMATION_REQUIRED');
 const license=await pinnedRead('LICENSE.md');if(gitBlobHash(license)!==revision.licenseHash)throw Error('LICENSE_CHANGED');
 for(const code of codes)files.set(code,await pinnedRead('2026-27/'+code+'.1.json'));
}else{
 if(args[1])throw Error('LOCAL_MODE_BASELINE_ONLY');
 const license=readFileSync(new URL('../data/openfootball/LICENSE.md',import.meta.url));if(gitBlobHash(license)!==revision.licenseHash)throw Error('LICENSE_CHANGED');
 for(const code of codes)files.set(code,readFileSync(new URL('../data/openfootball/'+code+'.1.json',import.meta.url)));
}
const candidate=buildOpenFootballSnapshot(code=>files.get(code),revision);
const result=compareOpenFootballRevisions(openFootballPreview,candidate);
console.log(JSON.stringify({mode:remote?'pinned-remote-free':'local',sourceFiles:files.size,licenseVerified:true,records:candidate.rows.length,...result},null,2));
