// Only prior-authorized permanent Free account. Never prints provider response or key.
import {probeNbaLive} from '../core/nba-live-probe.mjs';
import {open,readFile,writeFile,unlink} from 'node:fs/promises';
const lock='.nba-sync.lock',last='.nba-last-request';let claim;
try{
 if(process.env.NBA_FREE_PLAN_CONFIRMED!=='yes'||!process.env.BALLDONTLIE_API_KEY)throw Error('FREE_PLAN_AND_KEY_REQUIRED');
 claim=await open(lock,'wx',0o600);
 let previous=0;try{previous=Number(await readFile(last,'utf8'));if(!Number.isSafeInteger(previous)||previous<=0)throw Error('INVALID_COOLDOWN_LEDGER')}catch(e){if(e.code!=='ENOENT')throw e}
 if(Date.now()-previous<60000)throw Error('LOCAL_COOLDOWN');
 const r=await probeNbaLive({key:process.env.BALLDONTLIE_API_KEY,confirmedFree:true,includePreview:process.argv.includes('--preview'),fetcher:async(...args)=>{await writeFile(last,String(Date.now()),{mode:0o600});return fetch(...args)}});
 const {preview,...summary}=r;console.log(JSON.stringify(summary,null,2));
 if(preview)console.log('NBA_PREVIEW_JSON '+JSON.stringify(preview));
 // Conflicting input isn't a source pass; no active game is a valid connection test but NOT live verification.
 if(r.status==='review-required')process.exitCode=1;
}catch(e){
 const allowed=['FREE_PLAN_AND_KEY_REQUIRED','LOCAL_COOLDOWN','INVALID_COOLDOWN_LEDGER','INVALID_CLOCK','CLOCK_ROLLBACK','FREE_INTERVAL_NOT_MET','CURRENT_TAIPEI_DATE_REQUIRED','TAIPEI_DAY_CHANGED','NETWORK_ERROR','RATE_LIMIT','AUTH_OR_PLAN_DENIED','UPSTREAM_HTTP_ERROR','INVALID_JSON','INCOMPLETE_PAGE','DUPLICATE_EVENT','INVALID_PREVIEW_PACKET'];
 console.error('NBA live probe stopped:',allowed.includes(e?.message)?e.message:'VALIDATION_OR_LOCK_FAILED');process.exitCode=1;
}finally{if(claim){await claim.close();await unlink(lock).catch(()=>{})}}
