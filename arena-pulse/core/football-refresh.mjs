// Daily read-only candidate report. No writes to source data, public snapshots or settlement stores.
import {checkLatestFootball} from './openfootball-sync.mjs';
import {openFootballPreview} from '../public/openfootball-preview-data.mjs';
import {activeReview} from '../public/openfootball-preview-core.mjs';
import {validateDate} from '../public/contract.mjs';
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function summarizeRefresh(result,officialChecks=activeReview.checks){
 if(result?.licenseVerified!==true||result.publishable!==false||result.settlementAllowed!==false||result.requestCount!==7||!Array.isArray(result.changes)||result.held!==result.changes.length)throw Error('INVALID_REFRESH_RESULT');
 const refs=new Map(officialChecks.map(c=>[c.id,c]));
 const changes=result.changes.map(c=>{
  if(c.hold!==true)throw Error('UNHELD_CHANGE');
  const fact=refs.get(c.id),scoreChange=c.flags.some(f=>f.startsWith('score-'));
  const classification=!c.after?'missing-record':c.flags.includes('score-removed')?'score-removed':scoreChange&&fact?.ft!==null&&fact?.ft!==undefined?(equal(c.after[9],fact.ft)?'official-score-agrees':'official-score-conflict'):scoreChange?'score-needs-official-review':fact?'reviewed-event-changed':'schedule-needs-review';
  return {id:c.id,flags:c.flags,classification,before:c.before,after:c.after,hold:true};
 });
 return {checkedDate:result.manifest.observedDate,sourceCommit:result.manifest.commit,baselineCommit:result.previous,records:result.records,unchanged:result.unchanged,held:changes.length,requestCount:result.requestCount,licenseVerified:true,scoreCandidates:changes.filter(c=>c.flags.some(f=>f.startsWith('score-'))).length,conflicts:changes.filter(c=>c.classification==='official-score-conflict'||c.classification==='score-removed'||c.classification==='missing-record').length,status:changes.length?'review-required':'no-row-changes',changes,publishable:false,settlementAllowed:false};
}
export async function refreshFootball({observedDate,freeConfirmed=false,fetcher=fetch}){
 validateDate(observedDate);
 if(observedDate>'2027-06-30')return {checkedDate:observedDate,status:'season-ended',requestCount:0,publishable:false,settlementAllowed:false};
 const result=await checkLatestFootball({previous:openFootballPreview,officialChecks:activeReview.checks,observedDate,freeConfirmed,fetcher});
 return summarizeRefresh(result);
}
export function refreshSummary(report){
 return ['## 足球來源定時檢查（只讀）','台灣日期：'+report.checkedDate,'完成時間（UTC）：'+(report.checkedAt??'—'),'狀態：'+report.status,'來源提交：'+(report.sourceCommit??'—'),'本次請求：'+report.requestCount,'待審核：'+(report.held??0)+' 場；比分異動 '+(report.scoreCandidates??0)+' 場；疑似衝突 '+(report.conflicts??0)+' 場','所有異動皆為候選；沒有變更公開比分、賽事狀態、文章績效或會員交易。','詳細前後值請見本次執行紀錄。'].join('\n\n')+'\n';
}
