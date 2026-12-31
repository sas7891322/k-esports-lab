// Server-only cross-repository writer. Fixed public repository, file, branch.
// The scoped credential is never included in a content body or returned result.
import {createFeed,checkFeed,boundedJson,MAX_FEED_BYTES} from '../public/nba-feed-core.mjs';
import {reconcileAutoHistory} from '../public/nba-auto-core.mjs';
import {summarizeNbaObservation} from '../public/nba-feed-evidence.mjs';
export const FEED_WRITE_URL='https://api.github.com/repos/sas7891322/arena-pulse-nba-feed/contents/nba-scores.json';
export async function publishFeed({packet,token,baseline,reviewed,fetcher=globalThis.fetch,now=Date.now()}={}){
 if(packet?.schema!=='nba-auto-provider-v1'||packet.requests!==1||!Array.isArray(packet.snapshots)||packet.snapshots.length!==3||packet.snapshots.some(s=>s.syncedAt!==packet.observedAt))throw Error('INVALID_PROVIDER_PACKET');
 const incoming=packet.undatedRows>0?packet.snapshots.filter(s=>s.events.length):packet.snapshots;
 return publishSnapshots({incoming,packet,token,baseline,reviewed,fetcher,now});
}
// The mirror receives a validated display-only Worker packet, NOT a new provider
// request. Keep original timestamps, identity guards and independent review.
export async function publishWorkerFeed({feed,token,baseline,reviewed,fetcher=globalThis.fetch,now=Date.now()}={}){
 const incoming=checkFeed(feed,{now}).snapshots;
 return publishSnapshots({incoming,packet:null,token,baseline,reviewed,fetcher,now});
}
async function publishSnapshots({incoming,packet,token,baseline,reviewed,fetcher,now}){

 if(typeof token!=='string'||!token.trim())throw Error('FEED_WRITE_TOKEN_REQUIRED');

 const headers={Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'};
 const request=(method,body)=>fetcher(FEED_WRITE_URL+(method==='GET'?'?ref=main':''),{method,headers:{...headers,...(body?{'Content-Type':'application/json'}:{})},redirect:'error',signal:AbortSignal.timeout(12000),...(body?{body:JSON.stringify(body)}:{})});
 const old=await boundedJson(await request('GET'),MAX_FEED_BYTES*2);
 if(old?.type!=='file'||old.name!=='nba-scores.json'||old.path!=='nba-scores.json'||old.encoding!=='base64'||!/^[a-f0-9]{40}$/.test(old.sha??'')||typeof old.content!=='string')throw Error('FEED_FILE_INVALID');
 const input=Buffer.from(old.content,'base64');if(input.length>MAX_FEED_BYTES)throw Error('FEED_TOO_LARGE');
 const prior=checkFeed(JSON.parse(input.toString('utf8')),{now});
 // Preserve built-in independently checked archive and any newer public revisions.
 const previous=reconcileAutoHistory(baseline,prior.snapshots,reviewed).history;
 const {history:merged,conflicts,missing}=reconcileAutoHistory(previous,incoming,reviewed);
 const evidence=packet?summarizeNbaObservation(prior.snapshots,packet):null;
 const reconciliation={conflicts:conflicts.length,missing:missing.length,undated:packet?.undatedRows??0};
 const feed=checkFeed(createFeed(merged),{now});
 const data=JSON.stringify(feed,null,2)+'\n';if(Buffer.byteLength(data)>MAX_FEED_BYTES)throw Error('FEED_TOO_LARGE');
 if(JSON.stringify(feed)===JSON.stringify(prior))return {state:'unchanged',observedAt:feed.observedAt,evidence,reconciliation};
 const result=await request('PUT',{message:'Update NBA display-only scores',content:Buffer.from(data).toString('base64'),sha:old.sha,branch:'main'});
 if(!result.ok)throw Error('FEED_WRITE_FAILED');
 const receipt=await boundedJson(result,MAX_FEED_BYTES);
 if(receipt?.content?.path!=='nba-scores.json'||!/^[a-f0-9]{40}$/.test(receipt.commit?.sha??''))throw Error('FEED_RECEIPT_INVALID');
 return {state:'published',observedAt:feed.observedAt,commit:receipt.commit.sha,evidence,reconciliation};
}
