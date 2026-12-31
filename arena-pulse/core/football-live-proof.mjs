// Server/operator only. No browser token, redirects, new service, or arbitrary URL.
import {createHash} from 'node:crypto';
import {confirmFootballPublication,footballVisibleArticles} from '../public/football-analysis-core.mjs';
const fail=c=>{throw Error(c)};
const hash=b=>createHash('sha256').update(b).digest('hex');
const deploymentId=/^dpl_[A-Za-z0-9]{8,100}$/;
const hostPattern=/^arena-pulse-[a-z0-9-]+\.vercel\.app$/;
const alias='arena-pulse-omega.vercel.app';
const maxBytes=16_000_000;
function deployedArticles(raw){
 // Never execute remote JavaScript. The editor writes JSON-only exports.
 const match=/^\/\/[^\n]*\nexport const footballArticles=(?:Object\.freeze\((\[\])\)|(\[[\s\S]*?\]));\nexport const footballLedger=/.exec(raw);
 if(!match)fail('DEPLOYED_ARCHIVE_FORMAT');
 return JSON.parse(match[1]??match[2]);
}
async function boundedText(response){
 if(!response.ok||!response.body)fail('DEPLOYMENT_READ_FAILED');
 const reader=response.body.getReader();let total=0;const chunks=[];
 try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>maxBytes)fail('DEPLOYMENT_RESPONSE_LIMIT');chunks.push(value)}}finally{await reader.cancel().catch(()=>{})}
 return Buffer.concat(chunks).toString('utf8');
}
export async function verifyLiveFootballPublication({articleId,deploymentRef,articles,events,token,teamId,request=fetch,clock=()=>new Date().toISOString()}){
 const a=articles.find(x=>x.id===articleId),first=clock();
 if(!a||a.proof!==null||first>=a.matchStartAt||!deploymentId.test(deploymentRef)||!token||!/^team_[A-Za-z0-9]+$/.test(teamId??''))fail('LIVE_PROOF_PRECONDITION');
 const get=(url,headers={})=>request(url,{headers,redirect:'error',signal:AbortSignal.timeout(15000),cache:'no-store'});
 const endpoint='https://api.vercel.com/v13/deployments/'+deploymentRef+'?teamId='+teamId;
 const meta=JSON.parse(await boundedText(await get(endpoint,{Authorization:'Bearer '+token})));
 if(meta.id!==deploymentRef||meta.name!=='arena-pulse'||meta.team?.id!==teamId||meta.readyState!=='READY'||meta.readySubstate!=='PROMOTED'||meta.target!=='production'||meta.deleted||meta.meta?.githubCommitOrg!=='sas7891322'||meta.meta?.githubCommitRepo!=='arena-pulse'||meta.meta?.githubCommitRef!=='main'||!(/^[a-f0-9]{40}$/.test(meta.meta?.githubCommitSha??''))||!hostPattern.test(meta.url??'')||!Array.isArray(meta.alias)||!meta.alias.includes(alias)||!Number.isSafeInteger(meta.ready)||meta.ready<Date.parse(a.approvedAt)||meta.ready>=Date.parse(a.matchStartAt))fail('DEPLOYMENT_SCOPE_OR_STATE');
 const suffix='/football-analysis-data.mjs',immutable=await boundedText(await get('https://'+meta.url+suffix)),live=await boundedText(await get('https://'+alias+suffix));
 if(hash(immutable)!==hash(live))fail('LIVE_ALIAS_MISMATCH');
 const deployed=deployedArticles(live),actual=deployed.find(x=>x.id===articleId);
 if(JSON.stringify(actual)!==JSON.stringify(a))fail('LIVE_ARTICLE_MISMATCH');
 const observedAt=clock();
 if(observedAt<first||observedAt>=a.matchStartAt||!footballVisibleArticles(deployed,events,observedAt).some(x=>x.id===articleId))fail('LIVE_PRE_GAME_EXPIRED');
 const proof={observedAt,deploymentRef,digest:a.digest,commit:meta.meta.githubCommitSha,contentSha256:hash(live),deploymentHost:meta.url,alias,method:'vercel-live-v1'};
 return {archive:confirmFootballPublication(articles,articleId,proof,events,observedAt),evidence:{articleId,...proof}};
}
