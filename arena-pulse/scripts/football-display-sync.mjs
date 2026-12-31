// Runs inside the existing daily Free workflow. Writes only a generated public source-display module.
import {writeFileSync,renameSync} from 'node:fs';
import {checkLatestFootball} from '../core/openfootball-sync.mjs';
import {openFootballPreview} from '../public/openfootball-preview-data.mjs';
import {activeReview} from '../public/openfootball-preview-core.mjs';
import {footballDisplayRevision} from '../public/football-display-data.mjs';
import {mergeFootballRevision} from '../public/football-display-core.mjs';
import {taipeiDate} from '../public/contract.mjs';
const at=new Date().toISOString(),day=taipeiDate(new Date(at));
try{
 if(day>'2027-06-30'){console.log('FOOTBALL_DISPLAY_SEASON_ENDED');process.exit(0)}
 const result=await checkLatestFootball({previous:openFootballPreview,officialChecks:activeReview.checks,observedDate:day,freeConfirmed:process.env.OPENFOOTBALL_FREE_CONFIRMED==='yes',includeSnapshot:true});
 const next=mergeFootballRevision(footballDisplayRevision,result.snapshot,at);
 if(next!==footballDisplayRevision){
  const file=new URL('../public/football-display-data.mjs',import.meta.url),temp=new URL('../public/football-display-data.tmp',import.meta.url);
  writeFileSync(temp,'// Generated only by the bounded existing daily OpenFootball check.\nexport const footballDisplayRevision='+JSON.stringify(next)+';\n');renameSync(temp,file);
 }
 console.log(JSON.stringify({sourceCommit:result.manifest.commit,checkedAt:at,requests:result.requestCount,records:result.records,displayRows:next?.rows.length??0,held:next?.held.length??0,changed:next!==footballDisplayRevision,settlementAllowed:false}));
}catch(e){console.error('FOOTBALL_DISPLAY_SYNC_FAILED',e.message);process.exitCode=1}
