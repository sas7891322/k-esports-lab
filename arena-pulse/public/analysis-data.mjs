// Only approved public articles. No draft, paid content or test fixture is published.
// Any settlement audit must be explicitly reviewed before persistence.
export {publishedArticles} from './article-data.mjs';
import {publishedArticles} from './article-data.mjs';
export {settlementAudit,settlementReviewLog} from './settlement-data.mjs';
// Compatibility: the previously empty Beta 9 list is no longer a separate input.
// Derive eligible records from articles and verified publication evidence instead.
import {eligibleAnalyses} from './article-core.mjs';
import {nbaHistory} from './nba-archive-data.mjs';
import {validateHistory} from './nba-archive.mjs';
let eligible=[];
try{eligible=eligibleAnalyses(publishedArticles,validateHistory(nbaHistory).flatMap(s=>s.events))}catch{/* Invalid archive fails closed. */}
export const approvedAnalyses=Object.freeze(eligible);
