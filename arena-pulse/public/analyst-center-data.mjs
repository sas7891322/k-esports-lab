import {nbaHistory} from './nba-archive-data.mjs';
import {validateHistory} from './nba-archive.mjs';
import {publishedArticles} from './article-data.mjs';
import {settlementAudit,settlementReviewLog} from './settlement-data.mjs';
import {footballSnapshotGames} from './football-snapshot.mjs';
import {footballArticles,footballLedger} from './football-analysis-data.mjs';
export function loadCenterData(){
 let nba=null;try{nba={events:validateHistory(nbaHistory).flatMap(s=>s.events),articles:publishedArticles,audit:settlementAudit,reviewLog:settlementReviewLog};}catch{}
 return {nba,football:{events:footballSnapshotGames,articles:footballArticles,ledger:footballLedger}};
}

export async function readPreparationFeed(){const {fetchFeed}=await import('./nba-feed-core.mjs');return fetchFeed();}
