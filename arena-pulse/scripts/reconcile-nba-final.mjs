// Generate reviewed archive locally only; operator supplies separately checked source evidence.
import {readFile,writeFile,rename,open,unlink} from 'node:fs/promises';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {reconcileFinalPreview} from '../core/nba-final-reconcile.mjs';
const [file,...rest]=process.argv.slice(2);let lock;
try{
 if(!file||rest.length)throw Error('REVIEW_FILE_REQUIRED');
 lock=await open('.nba-sync.lock','wx',0o600);
 const evidence=JSON.parse(await readFile(file,'utf8')),r=reconcileFinalPreview(nbaHistory,evidence);
 await writeFile('public/nba-archive-data.mjs.tmp','// Reviewed NBA archive; no credentials. Review history in Git.\nexport const nbaHistory='+JSON.stringify(r.history,null,2)+';\n',{mode:0o644});
 await rename('public/nba-archive-data.mjs.tmp','public/nba-archive-data.mjs');
 console.log(JSON.stringify({date:r.date,final:r.count,observedAt:r.observedAt,autoSettlement:false}));
}catch(e){console.error('Review stopped:',/^[A-Z_]+$/.test(e?.message??'')?e.message:'VALIDATION_OR_LOCK_FAILED');process.exitCode=1}
finally{if(lock){await lock.close();await unlink('.nba-sync.lock').catch(()=>{});await unlink('public/nba-archive-data.mjs.tmp').catch(()=>{})}}
