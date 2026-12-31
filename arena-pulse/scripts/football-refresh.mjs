import {appendFileSync} from 'node:fs';
import {refreshFootball,refreshSummary} from '../core/football-refresh.mjs';
import {taipeiDate} from '../public/contract.mjs';
const observedDate=taipeiDate();
try{
 const report=await refreshFootball({observedDate,freeConfirmed:process.env.OPENFOOTBALL_FREE_CONFIRMED==='yes'});
 report.checkedAt=new Date().toISOString();
 console.log(JSON.stringify(report,null,2));
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,refreshSummary(report));
}catch(e){
 // No retry or fallback. Existing public snapshot remains unchanged.
 console.error('FOOTBALL_REFRESH_FAILED',e.message);
 if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## 足球來源檢查失敗\n\n台灣日期：'+observedDate+'\n\n保持既有快照；不重試、不發布、不結算。\n');
 process.exitCode=1;
}
