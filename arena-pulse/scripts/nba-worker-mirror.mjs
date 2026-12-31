import {mirrorWorker} from '../core/nba-worker-mirror.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
try{
 const receipt=await mirrorWorker({token:process.env.NBA_FEED_WRITE_TOKEN,baseline:nbaAutoHistory,reviewed:nbaHistory});
 console.log('NBA_WORKER_MIRROR_RECEIPT '+JSON.stringify(receipt));
 if(receipt.board.state==='held'||receipt.historyBackup.state==='held'||receipt.archives.some(x=>x.state==='held'))process.exitCode=1;
}catch(e){console.error('NBA_WORKER_MIRROR_STOP',/^[A-Z_]+$/.test(e.message)?e.message:'VALIDATION_ERROR');process.exitCode=1}
