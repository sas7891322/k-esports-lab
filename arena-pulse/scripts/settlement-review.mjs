// Local-only review and atomic persistence. Never commits or calls external APIs.
import {open,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';import {pathToFileURL} from 'node:url';import {createHash} from 'node:crypto';
import {validateHistory} from '../public/nba-archive.mjs';
import {settlementProposal,verifyReviewLog} from '../public/settlement-review-core.mjs';
const [mode,arg,...extra]=process.argv.slice(2),target=resolve('public/settlement-data.mjs'),candidate='.settlement-candidate.json';
const sha=x=>createHash('sha256').update(x).digest('hex'),json=x=>JSON.stringify(x,null,2)+'\n',locks=[];
async function atomic(path,data,mode){await writeFile(path+'.tmp',data,{mode});await rename(path+'.tmp',path)}
try{
 if(extra.length||!['stage','approve'].includes(mode)||mode==='approve'&&!/^[a-f0-9]{64}$/.test(arg??''))throw Error('USAGE: stage [corrections.json] | approve <sha256>');
 for(const path of ['.nba-sync.lock','.analysis-review.lock','.settlement-review.lock'])locks.push([path,await open(path,'wx')]);
 const {nbaHistory}=await import(pathToFileURL(resolve('public/nba-archive-data.mjs')));
 const events=validateHistory(nbaHistory).flatMap(s=>s.events);
 const {publishedArticles}=await import(pathToFileURL(resolve('public/article-data.mjs')));
 const {settlementAudit,settlementReviewLog}=await import(pathToFileURL(target));
 const baseDigest=sha(json({nbaHistory,publishedArticles,settlementAudit,settlementReviewLog}));
 const now=new Date().toISOString();
 let corrections=[],raw,prior;
 if(mode==='approve'){
  raw=await readFile(candidate);if(sha(raw)!==arg)throw Error('CANDIDATE_DIGEST_MISMATCH');
  prior=JSON.parse(raw);if(prior.baseDigest!==baseDigest)throw Error('STALE_CANDIDATE');corrections=prior.proposal.corrections;
 }else if(arg){const file=await readFile(arg);if(file.length>262144)throw Error('CORRECTION_FILE_TOO_LARGE');corrections=JSON.parse(file);}
 const proposal=settlementProposal(publishedArticles,events,settlementAudit,settlementReviewLog,corrections,now);
 const next=json({schemaVersion:1,baseDigest,proposal});
 if(mode==='stage'){
  await atomic(candidate,next,0o600);console.log('Private candidate staged. New rows:',proposal.added.length,'held:',proposal.held.length,'SHA-256:',sha(next));
 }else{
  if(next!==raw.toString('utf8'))throw Error('CANDIDATE_CHANGED');
  if(!proposal.added.length){console.log('No new settlements; archive unchanged.');}
  else{
   const log=[...settlementReviewLog,{previousCount:proposal.previousCount,newCount:proposal.newCount,candidateDigest:arg,approvedAt:now,corrections:proposal.corrections}];
   verifyReviewLog(proposal.audit,log,now);
   await atomic(target,'// Reviewed public editorial settlement history; no private data.\nexport const settlementAudit='+JSON.stringify(proposal.audit,null,2)+';\nexport const settlementReviewLog='+JSON.stringify(log,null,2)+';\n',0o644);
   console.log('Saved locally:',proposal.added.length,'reviewed rows. Inspect changes and test; no deployment.');
  }
 }
}catch(e){console.error('Settlement review stopped:',e?.message?.startsWith('USAGE:')?e.message:'REVIEW_OR_VALIDATION_FAILED');process.exitCode=1}
finally{if(locks.length===3){await unlink(candidate+'.tmp').catch(()=>{});await unlink(target+'.tmp').catch(()=>{})}for(const [path,fd] of locks.reverse()){await fd.close();await unlink(path).catch(()=>{})}}
