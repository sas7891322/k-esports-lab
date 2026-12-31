import {checkLatestFootball} from '../core/openfootball-sync.mjs';
import {openFootballPreview} from '../public/openfootball-preview-data.mjs';
import {activeReview} from '../public/openfootball-preview-core.mjs';
import {taipeiDate} from '../public/contract.mjs';
const args=process.argv.slice(2);
if(args.length!==0)throw Error('usage: OPENFOOTBALL_FREE_CONFIRMED=yes npm run football:check');
const result=await checkLatestFootball({previous:openFootballPreview,officialChecks:activeReview.checks,observedDate:taipeiDate(),freeConfirmed:process.env.OPENFOOTBALL_FREE_CONFIRMED==='yes'});
console.log(JSON.stringify(result,null,2));
