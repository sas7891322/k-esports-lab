import {open,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {validateHistory} from '../public/nba-archive.mjs';
import {prepareDraft,approveDraft,appendArticle,confirmPublication,validateArticles} from '../public/article-core.mjs';
import {parseHandoff,serializeHandoff,MAX_BATCH_BYTES} from '../public/handoff-core.mjs';
const batchCandidate='.analysis-batch-candidate.json';
const [mode,...args]=process.argv.slice(2),lock='.analysis-review.lock',candidate='.analysis-candidate.json',target=resolve('public/article-data.mjs');
const sha=raw=>createHash('sha256').update(raw).digest('hex');
const now=()=>new Date().toISOString();
let claim;
async function writeAtomic(path,data,perm){await writeFile(path+'.tmp',data,{mode:perm});await rename(path+'.tmp',path)}
try{
 claim=await open(lock,'wx');
 const {nbaHistory}=await import(pathToFileURL(resolve('public/nba-archive-data.mjs')));
 const events=validateHistory(nbaHistory).flatMap(s=>s.events);
 if(mode==='stage'&&args.length===1){
  const file=await readFile(args[0]);if(file.length>64000)throw Error('DRAFT_TOO_LARGE');
  const draft=prepareDraft(JSON.parse(file),events,now()),raw=JSON.stringify(draft,null,2)+'\n';
  await writeAtomic(candidate,raw,0o600);
  console.log('Candidate staged outside public. Review exact private candidate. SHA-256:',sha(raw));
 }else if(mode==='approve'&&args.length===1){
  const raw=await readFile(candidate);if(sha(raw)!==args[0])throw Error('DIGEST_MISMATCH');
  const {publishedArticles}=await import(pathToFileURL(target));
  const article=approveDraft(JSON.parse(raw),events,{reviewDigest:args[0],now:now()});
  const archive=appendArticle(publishedArticles,article,events);
  await writeAtomic(target,'// Reviewed public articles only.\nexport const publishedArticles='+JSON.stringify(archive,null,2)+';\n',0o644);
  console.log('Approved locally. Run tests and inspect Git changes before approved deployment. Not proof of publication.');
 }else if(mode==='batch-stage'&&args.length===1){
  const file=await readFile(args[0]);if(file.length>MAX_BATCH_BYTES)throw Error('HANDOFF_TOO_LARGE');
  const {publishedArticles}=await import(pathToFileURL(target));
  const raw=serializeHandoff(parseHandoff(file.toString('utf8'),events,publishedArticles,now()),events,publishedArticles,now());
  await writeAtomic(batchCandidate,raw,0o600);
  console.log('Batch staged privately. Review exact candidate. SHA-256:',sha(raw));
 }else if(mode==='batch-approve'&&args.length===1){
  const raw=await readFile(batchCandidate);if(sha(raw)!==args[0])throw Error('DIGEST_MISMATCH');
  const {publishedArticles}=await import(pathToFileURL(target));
  const time=now(),handoff=parseHandoff(raw.toString('utf8'),events,publishedArticles,time);
  const approved=handoff.articles.map(d=>approveDraft(d,events,{reviewDigest:sha(JSON.stringify(d,null,2)+'\n'),now:time}));
  const archive=validateArticles([...publishedArticles,...approved],events);
  await writeAtomic(target,'// Reviewed public articles only.\nexport const publishedArticles='+JSON.stringify(archive,null,2)+';\n',0o644);
  console.log('Batch approved locally:',approved.length,'articles. Not deployed or publication-proven.');
 }else if(mode==='confirm'&&args.length===3){
  const [articleId,observedAt,deploymentRef]=args;
  const {publishedArticles}=await import(pathToFileURL(target));
  const archive=confirmPublication(publishedArticles,articleId,{observedAt,deploymentRef},events,now());
  await writeAtomic(target,'// Reviewed public articles only.\nexport const publishedArticles='+JSON.stringify(archive,null,2)+';\n',0o644);
  console.log('Operator-confirmed publication evidence recorded locally. Requires independently verified pre-game deployment.');
 }else throw Error('USAGE: stage <file> | approve <sha256> | batch-stage <file> | batch-approve <sha256> | confirm <article-id> <UTC ISO observedAt> <deploymentRef>');
}catch(e){console.error('Article review stopped:',e?.message?.startsWith('USAGE:')?e.message:'INVALID_INPUT_OR_REVIEW');process.exitCode=1}
finally{if(claim){await claim.close();await unlink(lock).catch(()=>{});await unlink(candidate+'.tmp').catch(()=>{});await unlink(batchCandidate+'.tmp').catch(()=>{});await unlink(target+'.tmp').catch(()=>{})}}
