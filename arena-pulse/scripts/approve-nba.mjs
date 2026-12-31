// Local-only review. Never commits, deploys, reads keys, or requests data.
import {open,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mergeHistory} from '../public/nba-archive.mjs';
const [digest,flag,reason,...extra]=process.argv.slice(2);
const lock=resolve('.nba-sync.lock'),path=resolve('public/nba-archive-data.mjs'),tmp=path+'.tmp';
let claim;
try{
 if(!/^[a-f0-9]{64}$/.test(digest??'')||extra.length||(flag!==undefined&&(flag!=='--final-correction'||!reason?.trim())))throw Error('REVIEW_DIGEST_REQUIRED');
 claim=await open(lock,'wx');
 const raw=await readFile('.nba-candidate.json');
 if(createHash('sha256').update(raw).digest('hex')!==digest)throw Error('CANDIDATE_DIGEST_MISMATCH');
 const candidate=JSON.parse(raw),{nbaHistory}=await import(pathToFileURL(path));
 const history=mergeHistory(nbaHistory,candidate,{allowFinalCorrection:flag==='--final-correction'});
 await writeFile(tmp,'// Reviewed NBA archive; no credentials. Review history in Git.\nexport const nbaHistory='+JSON.stringify(history,null,2)+';\n',{mode:0o644});
 await rename(tmp,path);
 console.log('Reviewed candidate merged locally:',candidate.date,'dates:',history.length,'sha256:',digest);
 if(flag)console.log('Final-score correction explicitly reviewed; record the reason in the Git change review before publishing.');
 console.log('Run npm test and review changes before committing. Nothing published automatically.');
}catch(e){
 const allowed=['REVIEW_DIGEST_REQUIRED','CANDIDATE_DIGEST_MISMATCH','STALE_SNAPSHOT','SAME_TIME_CONFLICT','MISSING_PREVIOUS_EVENT','TEAM_IDENTITY_CHANGED','STALE_EVENT','FINAL_STATUS_REGRESSION','LIVE_STATUS_REGRESSION','FINAL_CORRECTION_REQUIRES_REVIEW','CROSS_DATE_EVENT','UNKNOWN_TEAM'];
 console.error('Approval stopped:',allowed.includes(e?.message)?e.message:'VALIDATION_OR_LOCK_FAILED');process.exitCode=1;
}finally{if(claim){await claim.close();await unlink(lock).catch(()=>{});await unlink(tmp).catch(()=>{})}}
