// Authorized editor CLI. Review then apply a digest-bound append only; no deployment.
import {readFileSync,writeFileSync,renameSync,unlinkSync,openSync,closeSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {validateRequest,managementKind} from '../public/analyst-management-core.mjs';
import {analystDirectory} from '../public/analyst-directory-data.mjs';
import {loadCenterData} from '../public/analyst-center-data.mjs';
import {projectCenter} from '../public/analyst-center-core.mjs';
import {registerPerson,updatePerson,assignPerson,projectDirectory} from '../public/analyst-directory-core.mjs';
const root=fileURLToPath(new URL('..',import.meta.url)),target=resolve(root,'public/analyst-directory-data.mjs'),lock=resolve(root,'.analyst-directory-review.lock');
const hash=x=>createHash('sha256').update(x).digest('hex');
const [action,operation,file,expected,...extra]=process.argv.slice(2);
let fd=null,temp=null;
try{
 if(!['review','apply'].includes(action)||!['register','update','assign'].includes(operation)||!file||extra.length||action==='review'&&expected!==undefined||action==='apply'&&!/^[a-f0-9]{64}$/.test(expected??''))throw Error('USAGE: node scripts/analyst-directory-review.mjs review register|update|assign <request.json> | apply register|update|assign <request.json> <sha256>');
 const input=readFileSync(resolve(file),'utf8');if(Buffer.byteLength(input)>16384)throw Error('REQUEST_TOO_LARGE');
 const parsed=JSON.parse(input),now=new Date().toISOString(),data=loadCenterData(),proj=projectCenter(data,now);
 const envelope=parsed?.kind===managementKind?validateRequest(parsed,now):null;if(envelope&&envelope.operation!==operation)throw Error('OPERATION_MISMATCH');const req=envelope?envelope.payload:parsed;
 const mutate=(project,at)=>operation==='register'?registerPerson(analystDirectory,req,at):operation==='update'?updatePerson(analystDirectory,req,at):assignPerson(analystDirectory,project,req,at);
 const baseText=readFileSync(target,'utf8'),baseHash=hash(baseText);
 if(!projectDirectory(analystDirectory,proj,now).valid)throw Error('INVALID_EXISTING_DIRECTORY');
 const row=operation==='assign'?proj.rows.find(r=>r.key===req.sport+':'+req.articleId)??null:null;
 const binding=row?{key:row.key,match:row.match,approvedAt:row.approvedAt,publishedAt:row.publishedAt,digest:row.reviewDigest}:null;
 const reviewHash=hash(JSON.stringify({operation,baseHash,input,binding}));
 const next=mutate(proj,now);
 if(!projectDirectory(next,proj,now).valid)throw Error('INVALID_CANDIDATE');
 if(action==='review'){console.log(JSON.stringify({operation,request:req,article:binding,reviewDigest:reviewHash,notice:'核對公開身份及作者歸屬後，再執行 apply；不會寫入或發布。'},null,2));}
 else{
  if(expected!==reviewHash)throw Error('REVIEW_DIGEST_MISMATCH');
  if(execFileSync('git',['symbolic-ref','--short','HEAD'],{cwd:root,encoding:'utf8'}).trim()!=='analyst-center-development')throw Error('DEVELOPMENT_BRANCH_REQUIRED');
  fd=openSync(lock,'wx');
  if(hash(readFileSync(target,'utf8'))!==baseHash)throw Error('STALE_DIRECTORY');
  // Revalidate with actual approval time, including the pregame gate.
  const at=new Date().toISOString(),fresh=projectCenter(loadCenterData(),at),updated=mutate(fresh,at);
  if(!projectDirectory(updated,fresh,at).valid)throw Error('INVALID_CANDIDATE');
  temp=target+'.tmp-'+process.pid;
  writeFileSync(temp,'// Public editorial registry; changes are reviewed in Git.\nexport const analystDirectory=Object.freeze('+JSON.stringify(updated,null,2)+');\n',{flag:'wx'});
  renameSync(temp,target);temp=null;console.log('已更新本機公開作者名冊；請核對 Git 差異，只提交到分析師開發分支。未發布網站。');
 }
}catch(e){console.error(e.message);process.exitCode=1;}finally{if(temp)try{unlinkSync(temp)}catch{}if(fd!==null){closeSync(fd);unlinkSync(lock);}}
