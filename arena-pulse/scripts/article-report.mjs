// Read-only report of actual editorial/publication and settlement state.
import {nbaHistory} from '../public/nba-archive-data.mjs';
import {validateHistory} from '../public/nba-archive.mjs';
import {publishedArticles,settlementAudit,settlementReviewLog} from '../public/analysis-data.mjs';
import {publicationReport} from '../public/handoff-core.mjs';
const events=validateHistory(nbaHistory).flatMap(s=>s.events);
console.log(JSON.stringify({mode:'read-only',...publicationReport(publishedArticles,events,settlementAudit,new Date().toISOString(),settlementReviewLog)},null,2));
