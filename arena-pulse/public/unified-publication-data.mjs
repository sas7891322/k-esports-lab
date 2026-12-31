// Immutable data adapters only. No local demo fixtures, no network, no new storage.
import {nbaHistory} from './nba-archive-data.mjs';
import {validateHistory} from './nba-archive.mjs';
import {publishedArticles,settlementAudit,settlementReviewLog} from './analysis-data.mjs';
import {footballArticles,footballLedger} from './football-analysis-data.mjs';
import {footballSnapshotGames,footballSnapshotMeta} from './football-snapshot.mjs';
import {activeReview} from './openfootball-preview-core.mjs';
export function unifiedData(){
 let nbaEvents=[];try{nbaEvents=validateHistory(nbaHistory).flatMap(s=>s.events)}catch{}
 return {nbaHistory,nbaEvents,nbaArticles:publishedArticles,nbaAudit:settlementAudit,nbaReviewLog:settlementReviewLog,footballEvents:footballSnapshotGames,footballArticles,footballLedger,footballObservedAt:footballSnapshotMeta.observedDate,footballRevision:activeReview.version};
}
