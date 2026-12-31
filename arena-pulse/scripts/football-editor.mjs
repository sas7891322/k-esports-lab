// Explicit operator review; no commit, deploy or payment. Only confirm-live reads remote deployment using an existing local read token.
import {readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {footballSnapshotGames as events} from '../public/football-snapshot.mjs';
import {prepareFootballDraft,approveFootballDraft,validateFootballArticles,footballPerformance} from '../public/football-analysis-core.mjs';
import {prepareFootballBatch,approveFootballBatch,pendingFootballResults,approveFootballResults,batchBytes} from '../public/football-batch-core.mjs';
import {verifyLiveFootballPublication} from '../core/football-live-proof.mjs';
const [mode,...args]=process.argv.slice(2),lock='.football-editor.lock',candidate='.football-editor-candidate.json',target='public/football-analysis-data.mjs';
const now=()=>new Date().toISOString(),sha=s=>createHash('sha256').update(s).digest('hex');
const encode=x=>JSON.stringify(x,null,2)+'\n';
const read=async p=>{const b=await readFile(p);if(b.length>batchBytes+64000)throw Error('INPUT_TOO_LARGE');return b};
async function atomic(p,data,perm){await writeFile(p+'.tmp',data,{mode:perm,flag:'wx'});await rename(p+'.tmp',p)}
async function stage(x){const s=encode(x);if(Buffer.byteLength(s)>batchBytes+64000)throw Error('CANDIDATE_TOO_LARGE');await atomic(candidate,s,0o600);console.log('Private candidate SHA-256:',sha(s));}
async function exactCandidate(digest,kind){const b=await read(candidate);if(sha(b)!==digest)throw Error('DIGEST_MISMATCH');const x=JSON.parse(b);if(x.kind!==kind)throw Error('WRONG_CANDIDATE');return x}
async function save(a,l){validateFootballArticles(a,events);if(a.some(x=>x.proof&&x.proof.method!=='vercel-live-v1'))throw Error('UNVERIFIED_LEGACY_PROOF');footballPerformance(a,l,events,now());await atomic(target,'// Explicitly reviewed local content.\nexport const footballArticles='+encode(a).trim()+';\nexport const footballLedger='+encode(l).trim()+';\n',0o644);console.log('Local reviewed file only. Inspect diff and run tests; not deployed.')}
let claim;
try{
 claim=await open(lock,'wx',0o600);
 const {footballArticles:articles,footballLedger:ledger}=await import('../public/football-analysis-data.mjs');
 if(mode==='stage'&&args.length===1){const draft=prepareFootballDraft(JSON.parse(await read(args[0])),events,now());await stage({kind:'article',draft});}
 else if(mode==='approve'&&args.length===1){const {draft}=await exactCandidate(args[0],'article');const a=approveFootballDraft(draft,events,now(),args[0]);await save([...articles,a],ledger);}
 else if(mode==='batch-stage'&&args.length===1){const batch=prepareFootballBatch(JSON.parse(await read(args[0])),events,articles,now());await stage({kind:'article-batch',batch});}
 else if(mode==='batch-approve'&&args.length===1){const {batch}=await exactCandidate(args[0],'article-batch');const digests=batch.articles.map(d=>sha(encode({batchDigest:args[0],draft:d})));await save(approveFootballBatch(batch,events,articles,now(),digests),ledger);}
 else if(mode==='confirm')throw Error('MANUAL_PROOF_DISABLED_USE_CONFIRM_LIVE');
 else if(mode==='confirm-live'&&args.length===3&&args[2]==='VERIFY_FREE_READ_ONLY'){const verified=await verifyLiveFootballPublication({articleId:args[0],deploymentRef:args[1],articles,events,token:process.env.VERCEL_TOKEN,teamId:process.env.VERCEL_TEAM_ID});await save(verified.archive,ledger);console.log(JSON.stringify(verified.evidence));}
 else if(mode==='result-batch-stage'&&args.length>0){await stage({kind:'result-batch',candidates:pendingFootballResults(args,articles,ledger,events,now())});}
 else if(mode==='result-batch-approve'&&args.length===1){const x=await exactCandidate(args[0],'result-batch');await save(articles,approveFootballResults(x.candidates,articles,ledger,events,now()));}
 else if(mode==='result-stage'&&args.length===1){const row=footballPerformance(articles,ledger,events,now()).rows.find(r=>r.article.id===args[0]);if(!row?.candidate||!['review-pending','revision-pending'].includes(row.state))throw Error('RESULT_NOT_READY');await stage({kind:'result',candidate:row.candidate});}
 else if(mode==='result-approve'&&args.length===1){const x=await exactCandidate(args[0],'result'),row=footballPerformance(articles,ledger,events,now()).rows.find(r=>r.article.id===x.candidate.articleId);if(!row?.candidate||encode(row.candidate)!==encode(x.candidate)||!['review-pending','revision-pending'].includes(row.state))throw Error('STALE_RESULT');await save(articles,[...ledger.filter(r=>r.candidate.articleId!==row.article.id),{candidate:row.candidate,approvedAt:now()}]);}
 else throw Error('USAGE stage FILE | approve SHA | batch-stage FILE | batch-approve SHA | confirm-live ID DEPLOYMENT_REF VERIFY_FREE_READ_ONLY | result-batch-stage ID... | result-batch-approve SHA | result-stage ID | result-approve SHA');
}catch(e){console.error('Football editor stopped:',e.message);process.exitCode=1}
finally{if(claim){await claim.close();await unlink(lock);for(const p of [candidate,target])await unlink(p+'.tmp').catch(()=>{})}}
