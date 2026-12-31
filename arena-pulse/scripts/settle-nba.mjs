// Read-only report: reviewed results separated from proposed results.
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {validateHistory} from '../public/nba-archive.mjs';
import {publishedArticles,settlementAudit,settlementReviewLog} from '../public/analysis-data.mjs';
import {resultFacts} from '../public/nba-settlement.mjs';
import {reviewedPerformance,settlementProposal} from '../public/settlement-review-core.mjs';
const events=validateHistory(nbaHistory).flatMap(s=>s.events),now=new Date().toISOString(),ready=events.filter(resultFacts).length;
const p=reviewedPerformance(publishedArticles,events,settlementAudit,settlementReviewLog,now);
const proposed=settlementProposal(publishedArticles,events,settlementAudit,settlementReviewLog,[],now);
console.log(JSON.stringify({mode:'read-only',events:events.length,ready,waiting:events.length-ready,approved:p.approved,settled:p.current.length,held:p.held.length,pendingReview:proposed.added.length,auditCount:p.auditCount,summary:p.summary,byMarket:p.byMarket,byCategory:p.byCategory},null,2));
