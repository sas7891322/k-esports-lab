// Manual bounded public GitHub Contents REST update probe: 1 head + 6 files max,
// no key, retry, background job, writes or automatic acceptance.
import {baselineManifest,buildOpenFootballSnapshot,gitBlobHash} from './openfootball-import.mjs';
import {compareOpenFootballRevisions} from './openfootball-update.mjs';
import {validateDate} from '../public/contract.mjs';
const api='https://api.github.com/repos/openfootball/football.json/';
const cap=2_000_000;
async function boundedJSON(fetcher,path){
 const res=await fetcher(api+path,{redirect:'error',signal:AbortSignal.timeout(15000),headers:{Accept:'application/vnd.github+json','User-Agent':'ARENA-PULSE-Beta40','X-GitHub-Api-Version':'2022-11-28'}});
 if(!res.ok)throw Error('SOURCE_HTTP_'+res.status);
 const reader=res.body.getReader();let n=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>cap)throw Error('SOURCE_SIZE_CAP');chunks.push(Buffer.from(value))}}finally{await reader.cancel().catch(()=>{})}
 return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
async function readPinned(fetcher,path,sha){
 const doc=await boundedJSON(fetcher,'contents/'+path+'?ref='+sha);
 if(doc.type!=='file'||doc.encoding!=='base64'||typeof doc.content!=='string'||!Number.isSafeInteger(doc.size)||doc.size<0||doc.size>cap||doc.path!==path)throw Error('INVALID_GITHUB_CONTENT');
 const bytes=Buffer.from(doc.content,'base64');
 if(bytes.length!==doc.size||gitBlobHash(bytes)!==doc.sha)throw Error('CONTENT_HASH_MISMATCH');
 return {bytes,hash:doc.sha};
}
export async function checkLatestFootball({previous,officialChecks=[],observedDate,freeConfirmed=false,fetcher=fetch,includeSnapshot=false}){
 if(freeConfirmed!==true)throw Error('FREE_CONFIRMATION_REQUIRED');
 validateDate(observedDate);if(observedDate<previous.observedDate)throw Error('STALE_REVISION');
 const head=await boundedJSON(fetcher,'commits/master');
 const sha=head.sha;if(typeof sha!=='string'||!/^[0-9a-f]{40}$/.test(sha))throw Error('INVALID_HEAD');
 const license=await readPinned(fetcher,'LICENSE.md',sha);if(license.hash!==baselineManifest.licenseHash)throw Error('LICENSE_CHANGED');
 const files=new Map(),hashes={};
 for(const code of Object.keys(baselineManifest.hashes)){const file=await readPinned(fetcher,'2026-27/'+code+'.1.json',sha);files.set(code,file.bytes);hashes[code]=file.hash;}
 const manifest={commit:sha,observedDate,licenseHash:license.hash,hashes};
 const candidate=buildOpenFootballSnapshot(code=>files.get(code),manifest),diff=compareOpenFootballRevisions(previous,candidate);
 const evidence=new Set(officialChecks.map(c=>c.id));
 return { ...(includeSnapshot?{snapshot:candidate}:{}),manifest,requestCount:7,records:candidate.rows.length,licenseVerified:true,...diff,reviewedConflicts:diff.changes.filter(c=>evidence.has(c.id)).map(c=>c.id),mode:'latest-free-manual',requiresManualReview:true,publishable:false,settlementAllowed:false};
}
