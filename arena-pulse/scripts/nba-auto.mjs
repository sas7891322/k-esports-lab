import {seasonStore,persistDailySeasonRows} from '../core/nba-season-store.mjs';
import {publishFeed} from '../core/nba-feed-publisher.mjs';
import {collectAuto} from '../core/nba-auto-client.mjs';
import {updateAutoHistory} from '../public/nba-auto-core.mjs';
import {nbaAutoHistory} from '../public/nba-auto-data.mjs';
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {readFileSync,writeFileSync,renameSync,appendFileSync} from 'node:fs';
const dest=new URL('../public/nba-auto-data.mjs',import.meta.url);
try{
 if(process.argv[2]==='--import'){
  const packet=JSON.parse(readFileSync(process.argv[3],'utf8'));
  if(packet.schema!=='nba-auto-provider-v1'||packet.requests!==1||packet.snapshots?.length!==3||packet.snapshots.some(s=>s.syncedAt!==packet.observedAt))throw Error('INVALID_PACKET');
  const next=updateAutoHistory(nbaAutoHistory,packet.snapshots,nbaHistory);
  const temp=new URL(dest.href+'.tmp');writeFileSync(temp,'// Display-only provider snapshots. Official archive and settlement remain separate.\nexport const nbaAutoHistory='+JSON.stringify(next,null,2)+';\n');renameSync(temp,dest);
  console.log('DISPLAY_ONLY_IMPORT_OK',next.length);
 }else{
  const {seasonRows,rejectedSeasonRows,...packet}=await collectAuto({key:process.env.BALLDONTLIE_API_KEY,confirmedFree:process.env.NBA_FREE_PLAN_CONFIRMED==='yes',includeSeasonRows:true});
  // Only the validated provider response unlocks the subsequent bounded archive step.
  // The original step can still fail visibly if publishing or persistence fails.
  if(process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'provider_ok=true\n');
  console.log('NBA_AUTO_PACKET '+JSON.stringify(packet));
  if(process.env.NBA_FEED_WRITE_TOKEN){
   const receipt=await publishFeed({packet,token:process.env.NBA_FEED_WRITE_TOKEN,baseline:nbaAutoHistory,reviewed:nbaHistory});
   console.log('NBA_PUBLIC_FEED_RECEIPT '+JSON.stringify(receipt));
   const archive=await persistDailySeasonRows({store:seasonStore(process.env.NBA_FEED_WRITE_TOKEN),rows:seasonRows,observedAt:packet.observedAt});
   console.log('NBA_DAILY_SEASON_RECEIPT '+JSON.stringify({archive,rejectedSeasonRows}));
  }else console.log('CANDIDATE_ONLY_NO_DEPLOY_NO_SETTLEMENT');
 }
}catch(e){console.error('NBA_AUTO_STOP',/^[A-Z_]+$/.test(e.message)?e.message:'VALIDATION_ERROR');process.exitCode=1}
