// Inspect a mobile handoff against the current reviewed archive. Never writes or deploys.
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {projectCenter} from '../public/analyst-center-core.mjs';
import {inspectRequest,validateRequest} from '../public/analyst-management-core.mjs';
try{
 const [file,...extra]=process.argv.slice(2);if(!file||extra.length)throw Error('USAGE: node scripts/analyst-management-review.mjs <request.json>');
 const text=readFileSync(resolve(file),'utf8');if(Buffer.byteLength(text)>65536)throw Error('REQUEST_TOO_LARGE');
 const now=new Date().toISOString(),data=loadCenterData(),projection=projectCenter(data,now),request=validateRequest(JSON.parse(text),now),result=inspectRequest(request,{registry:analystDirectory,data,projection},now);
 const instructions={register:'以 analyst-directory-review.mjs review register <原交接檔> 取得審核摘要。',update:'以 analyst-directory-review.mjs review update <原交接檔> 取得審核摘要。',assign:'以 analyst-directory-review.mjs review assign <原交接檔> 取得審核摘要。',article:'只在 ready 時將 draft 交原 article/editor 審核流程。若有 assignment，文章核准後、發布前另行審核署名。'};
 console.log(JSON.stringify({...result,instruction:['ready','approved'].includes(result.state)?instructions[request.operation]:'尚不可送正式審核，或已處理。',notice:'此工具不修改名冊、文章或結算，不建立發布證明。'},null,2));
 if(!['ready','approved','verified','published'].includes(result.state))process.exitCode=1;
}catch(e){console.error(e.message);process.exitCode=1;}
