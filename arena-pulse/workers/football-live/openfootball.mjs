// Daily independent second-source capture. Same pinned license/hash/league parser as existing Actions.
import {baselineManifest,buildOpenFootballRows} from '../../core/openfootball-parser.mjs';
import {boundedJson} from '../../public/nba-feed-core.mjs';
import {taipeiDate} from '../../public/contract.mjs';
const api='https://api.github.com/repos/openfootball/football.json/';
const hex=bytes=>[...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,'0')).join('');
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
async function read(fetcher,path){
 const result=await fetcher(api+path,{redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000),headers:{Accept:'application/vnd.github+json','User-Agent':'ARENA-PULSE-football-source-check','X-GitHub-Api-Version':'2022-11-28'}});
 if(!result.ok)throw Error('OPENFOOTBALL_HTTP_'+result.status);
 return boundedJson(result,2000000);
}
export async function edgeGitBlobHash(data){
 const header=encoder.encode('blob '+data.length+'\0'),bytes=new Uint8Array(header.length+data.length);
 bytes.set(header);bytes.set(data,header.length);return hex(await crypto.subtle.digest('SHA-1',bytes));
}
async function pinned(fetcher,path,sha){
 const d=await read(fetcher,'contents/'+path+'?ref='+sha);
 if(d.type!=='file'||d.encoding!=='base64'||typeof d.content!=='string'||!Number.isSafeInteger(d.size)||d.size<0||d.size>1500000||d.path!==path||! /^[a-f0-9]{40}$/.test(d.sha))throw Error('OPENFOOTBALL_FILE');
 const raw=Uint8Array.from(atob(d.content),c=>c.charCodeAt(0));
 if(raw.length!==d.size||await edgeGitBlobHash(raw)!==d.sha)throw Error('OPENFOOTBALL_HASH');
 return {raw,sha:d.sha};
}
export async function collectOpenFootball({fetcher=fetch,now=Date.now(),prior=null}={}){
 const head=await read(fetcher,'commits/master'),sha=head.sha;
 if(!/^[a-f0-9]{40}$/.test(sha??''))throw Error('OPENFOOTBALL_HEAD');
 // Reuse the previous complete hash/rights-checked revision when unchanged.
 if(prior?.commit===sha)return {...prior,checkedAt:new Date(now).toISOString()};
 const license=await pinned(fetcher,'LICENSE.md',sha);
 if(license.sha!==baselineManifest.licenseHash)throw Error('OPENFOOTBALL_LICENSE');
 const files=new Map(),hashes={};
 for(const code of Object.keys(baselineManifest.hashes)){
  const f=await pinned(fetcher,'2026-27/'+code+'.1.json',sha);
  files.set(code,JSON.parse(decoder.decode(f.raw)));hashes[code]=f.sha;
 }
 const snapshot=buildOpenFootballRows(code=>files.get(code),{commit:sha,licenseHash:license.sha,hashes,observedDate:taipeiDate(new Date(now))});
 return {commit:sha,checkedAt:new Date(now).toISOString(),observedAt:new Date(now).toISOString(),rows:snapshot.rows};
}
