// Validate proposed official facts against active source/revision. No publication or network.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {previewEvents,activeReview,previewMeta} from '../public/openfootball-preview-core.mjs';
import {stageOfficialRevision} from '../public/openfootball-revision-core.mjs';
try{
 const [mode,file,digest]=process.argv.slice(2);
 if(!['stage','verify'].includes(mode)||!file||mode==='verify'&&!digest)throw Error('USAGE stage FILE | verify FILE SHA256');
 const raw=await readFile(file);if(raw.length>256000)throw Error('BATCH_TOO_LARGE');
 const hash=createHash('sha256').update(raw).digest('hex');
 if(mode==='verify'&&hash!==digest)throw Error('DIGEST_MISMATCH');
 const r=stageOfficialRevision(previewEvents,activeReview.checks,JSON.parse(raw),{sourceCommit:previewMeta.upstreamCommit,revision:activeReview.version});
 console.log(JSON.stringify({revision:r.version,parent:r.parent,digest:hash,changes:r.changes,summary:r.summary,readyForOperatorRelease:mode==='verify',published:false,settlementAllowed:false},null,2));
}catch(e){console.error('Score review stopped:',e.message);process.exitCode=1}
