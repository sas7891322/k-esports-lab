// Manual local-only execution, opt-in. No cron, CI or public endpoint. Never print secret.
import {collectNbaDay} from '../core/nba-client.mjs';
import {validateSnapshot} from '../public/snapshot.mjs';
import {taipeiDate} from '../public/contract.mjs';
import {open,readFile,rename,unlink,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const date=process.argv[2]||taipeiDate();
const path=resolve('.nba-candidate.json');
const lock=resolve('.nba-sync.lock');
const last=resolve('.nba-last-request');
let claim;
try{
 if(process.env.NBA_FREE_PLAN_CONFIRMED!=='yes'||!process.env.BALLDONTLIE_API_KEY)throw new Error('FREE_PLAN_AND_KEY_REQUIRED');
 claim=await open(lock,'wx');
 let previous=0;try{previous=Number(await readFile(last,'utf8'));if(!Number.isSafeInteger(previous)||previous<=0)throw Error('INVALID_COOLDOWN_LEDGER')}catch(e){if(e.code!=='ENOENT')throw e}
 if(Date.now()-previous<60000)throw new Error('LOCAL_COOLDOWN');
 const result=await collectNbaDay({date,key:process.env.BALLDONTLIE_API_KEY,confirmedFree:true,fetcher:async(...args)=>{await writeFile(last,String(Date.now()),{mode:0o600});return fetch(...args)}});
 const snapshot=validateSnapshot(result);
 console.log('NBA free request count:',result.requests);
 const tmp=path+'.tmp';
 await writeFile(tmp,JSON.stringify(snapshot,null,2)+'\n',{mode:0o600});await rename(tmp,path);
 console.log('NBA candidate saved outside public:',snapshot.date,snapshot.events.length,'games. Review with npm run report:nba before approval.');
}catch(e){const allowed=['FREE_PLAN_AND_KEY_REQUIRED','LOCAL_COOLDOWN','PAGE_BUDGET_EXCEEDED','CURSOR_LOOP','NETWORK_ERROR','RATE_LIMIT','AUTH_OR_PLAN_DENIED','UPSTREAM_HTTP_ERROR','INVALID_JSON','INCOMPLETE_PAGINATION','INVALID_COOLDOWN_LEDGER','INVALID_CLOCK','CLOCK_ROLLBACK','FREE_INTERVAL_NOT_MET'];console.error('NBA sync stopped:',allowed.includes(e?.message)?e.message:'VALIDATION_OR_LOCK_FAILED');process.exitCode=1}
finally{if(claim){await claim.close();await unlink(lock).catch(()=>{})}}
