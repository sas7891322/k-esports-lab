// Restore the exact validated candidate from a private Actions report, outside public.
import {open,readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateSnapshot} from '../public/snapshot.mjs';
const lock='.nba-sync.lock',path='.nba-candidate.json',tmp=path+'.tmp';
let claim;
try{
 if(process.argv.length!==3)throw Error('REPORT_FILE_REQUIRED');
 claim=await open(lock,'wx');
 const report=JSON.parse(await readFile(process.argv[2],'utf8'));
 const snapshot=validateSnapshot(report.candidate);
 if(!snapshot)throw Error('INVALID_CANDIDATE');
 const raw=JSON.stringify(snapshot,null,2)+'\n';
 if(createHash('sha256').update(raw).digest('hex')!==report.sha256)throw Error('CANDIDATE_DIGEST_MISMATCH');
 await writeFile(tmp,raw,{mode:0o600});await rename(tmp,path);
 console.log('Candidate staged for local review:',snapshot.date,report.sha256);
}catch(e){console.error('Staging stopped:',e?.message==='CANDIDATE_DIGEST_MISMATCH'?'CANDIDATE_DIGEST_MISMATCH':'INVALID_REPORT_OR_LOCK');process.exitCode=1}
finally{if(claim){await claim.close();await unlink(lock).catch(()=>{});await unlink(tmp).catch(()=>{})}}
