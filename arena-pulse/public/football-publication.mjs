import {footballSnapshotGames as games,footballSnapshotById,footballTimeLabel} from './football-snapshot.mjs';
import {footballArticles as articles,footballLedger as ledger} from './football-analysis-data.mjs';
import {previewEvents,previewMeta,activeReview} from './openfootball-preview-core.mjs';
import {footballAdminContext,footballAdminReturn} from './football-history-navigation.mjs';
import {scenarios} from './member-core.mjs';
import {publicationAccess,requirePublicationAccess,eligibleFootballMatches,footballDraftHandoff,readFootballDraftHandoff,confirmedDraftExport,makeScoreHandoff,confirmedScoreExport,publicationRows,checkPublicationProof,publicationLimit} from './football-publication-core.mjs';
import {readFootballBatch,confirmedBatchExport,batchBytes} from './football-batch-core.mjs';
const $=id=>document.getElementById(id),now=()=>new Date().toISOString();
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const opt=(v,label)=>{const o=node('option',label);o.value=v;return o};
const label=m=>m.date+' '+(m.time??'時間未提供')+'｜'+m.league+'｜'+m.home+' vs '+m.away;
const direction={home:'主勝',draw:'和局',away:'客勝'};
const states={'proof-pending':'待賽前發布證明','result-pending':'待完賽／賽果核對','review-pending':'待結果人工核准','revision-pending':'版本變更，待重新核對',hit:'命中',miss:'未中'};
const context=footballAdminContext(location.search);
const access=()=>{try{return publicationAccess(sessionStorage)}catch{return {id:'guest',edit:false,review:false,inspect:false}}};
let batchRaw=null,batchExpected=null,batchToken=0;
let role='',draftExpected=null,scoreExpected=null,token=0,lastIdentity=null;
const draftFields=['draft-id','draft-match','draft-title','draft-summary','draft-body','draft-direction'];
const scoreFields=['score-date','score-match','local-date','local-time','home-score','away-score','references'];
const errorText={NO_CHANGE:'官方事實與現行審核紀錄完全相同，無需新版本。',DENIED:'目前示範身份不允許此操作。',INVALID_FOOTBALL_ANALYSIS:'文章欄位不完整或格式無效。',PRE_GAME_OFFICIAL_KICKOFF_REQUIRED:'僅可交接具官方開球時間、尚未開賽且無比分的賽事。',DUPLICATE_ARTICLE_OR_MATCH:'此文章或賽事已有核准紀錄。',UNVERIFIED_REVIEW_REFERENCE:'官方依據網址不符合此聯賽的來源規格。',VERIFIED_FIELD_REMOVED:'不能移除之前已核對的欄位。',NOT_PAST_MATCH:'候選開球時間尚未滿 90 分鐘，不能確認完賽。',DATE_ONLY_NOT_PAST:'缺開球時間的當日賽果須等待另行核對。',STALE_PREVIEW:'內容已變更或日期已跨日，請重新預覽。',CONFIRM_REQUIRED:'請先確認預覽。',IMPORT_SIZE:'匯入上限為 64 KB。',INVALID_BATCH:'批次格式錯誤或超過十篇。',BATCH_SIZE:'批次檔案超過 256 KB。',DUPLICATE_BATCH:'批次內有重複文章 ID 或賽事。'};
function msg(id,text,err=false){$(id).textContent=text;$(id).classList.toggle('error',err)}
function error(id,e){msg(id,errorText[e?.message]??'驗證未通過：請核對欄位、賽事狀態及版本。',true)}
function invalidateDraft(){token++;draftExpected=null;$('draft-confirm').checked=false;$('draft-confirm').disabled=true;$('draft-export').disabled=true;$('draft-view').replaceChildren(node('p','尚未驗證；請重新預覽。'))}
function invalidateScore(){scoreExpected=null;$('score-confirm').checked=false;$('score-confirm').disabled=true;$('score-export').disabled=true;$('score-view').replaceChildren(node('p','尚未驗證；請重新預覽。'))}
function clearDraft(){for(const f of draftFields)$(f).value='';$('draft-file').value='';invalidateDraft()}
function clearScore(){for(const f of scoreFields.slice(2))$(f).value='';invalidateScore()}
function draftMatches(){const prior=$('draft-match').value,list=eligibleFootballMatches(games,articles,$('league').value,now());$('draft-match').replaceChildren(opt('','請選擇已核對的未開賽賽事'),...list.map(m=>opt(m.id,label(m))));if(list.some(m=>m.id===prior))$('draft-match').value=prior;$('draft-match-info').textContent=list.length+' 場可交接；賽程非即時，匯出時會再次驗證。'}
function readDraft(){return {id:$('draft-id').value,matchId:$('draft-match').value,source:'analysis-center',title:$('draft-title').value,summary:$('draft-summary').value,body:$('draft-body').value,direction:$('draft-direction').value}}
function setDraft(d){const m=footballSnapshotById(d.matchId);$('league').value=m.league;draftMatches();for(const [id,key] of [['draft-id','id'],['draft-match','matchId'],['draft-title','title'],['draft-summary','summary'],['draft-body','body'],['draft-direction','direction']])$(id).value=d[key];renderArchive();setScoreMatches()}
function scoreMatches(){const day=$('score-date').value,l=$('league').value;return games.filter(m=>m.date===day&&(l==='all'||m.league===l))}
function setScoreMatches(){const old=$('score-match').value,list=scoreMatches();$('score-match').replaceChildren(opt('','選擇賽事'),...list.map(m=>opt(m.id,label(m))));if(list.some(m=>m.id===old))$('score-match').value=old;clearScore();const m=footballSnapshotById($('score-match').value);$('score-info').textContent=m?'現有比分 '+(m.homeScore??'—')+' : '+(m.awayScore??'—')+'｜'+(m.scoreChecked?'已官方核對':'待核對'):'本日 '+list.length+' 場；請選賽事。'}
function scoreInfo(){clearScore();const m=footballSnapshotById($('score-match').value);if(!m){$('score-info').textContent='請選擇賽事。';return}
 $('score-info').textContent='原始來源 '+m.sourceDate+' '+(m.sourceTime??'時間缺漏')+'｜現有比分 '+(m.homeScore??'—')+' : '+(m.awayScore??'—')+' ('+(m.scoreChecked?'已核對':'待核對')+')';
 if(m.review){$('local-date').value=m.review.localDate;$('local-time').value=m.review.localTime??'';if(m.review.ft){$('home-score').value=m.review.ft[0];$('away-score').value=m.review.ft[1]}$('references').value=m.review.refs.join('\n')}
}
function readScore(){return {id:$('score-match').value,localDate:$('local-date').value,localTime:$('local-time').value||null,ft:['home-score','away-score'].map(k=>$(k).value===''?NaN:Number($(k).value)),refs:$('references').value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)}}
function download(raw,name){const url=URL.createObjectURL(new Blob([raw],{type:'application/json'})),a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function renderArchive(){
 const league=$('league').value,rows=publicationRows(articles,ledger,games,league,now()),hit=rows.filter(r=>r.state==='hit').length,miss=rows.filter(r=>r.state==='miss').length;
 const subset=games.filter(m=>league==='all'||m.league===league);
 $('summary').textContent=subset.length+' 場來源賽事｜'+subset.filter(m=>m.scoreChecked).length+' 場官方核對完賽｜版本 '+activeReview.version;
 $('performance-summary').textContent='文章 '+rows.length+' 篇｜有效樣本 '+(hit+miss)+'｜待核對 '+(rows.length-hit-miss)+'｜命中率 '+(hit+miss?(100*hit/(hit+miss)).toFixed(1)+'%':'—');
 $('archive').replaceChildren(...(rows.length?rows.map(r=>{const a=r.article,m=footballSnapshotById(a.matchId),d=node('article',undefined,'pub-record');d.append(node('h3',a.title),node('p',label(m)),node('p','分析方向 '+direction[a.direction]+'｜'+states[r.state]),node('p','賽前證明：'+(a.proof?a.proof.observedAt+' / '+a.proof.deploymentRef:'尚未確認')));
 if(r.candidate){d.append(node('p','官方比分 '+r.candidate.score.join(' : ')+'｜候選結果 '+states[r.candidate.outcome]));if(role==='review'&&['review-pending','revision-pending'].includes(r.state))d.append(node('p','由操作者執行 football:editor -- result-stage '+a.id+'，核對後再 result-approve SHA256。'))}return d}):[node('p','目前沒有獨立分析中心的正式文章；有效樣本為零。')]));
 $('proof-article').replaceChildren(opt('','請選擇未附證明文章'),...rows.filter(r=>!r.article.proof).map(r=>opt(r.article.id,r.article.title)));$('proof-view').textContent='';
}
function render(){
 const a=access(),identity=a.id;
 if(lastIdentity!==identity){clearBatch();clearDraft();clearScore();$('proof-time').value='';$('proof-ref').value='';$('proof-confirm').checked=false;lastIdentity=identity;}
 role=a.edit?'edit':a.review?'review':a.inspect?'inspect':'';
 $('identity').textContent=(scenarios[identity]?.label??'訪客')+' · 示範身份';
 $('denied').hidden=!!role;$('workspace').hidden=!role;$('draft-panel').hidden=!['edit','review'].includes(role);$('batch-panel').hidden=!['edit','review'].includes(role);$('score-panel').hidden=role!=='review';$('proof-panel').hidden=role!=='review';
 if(!role)return;
 $('draft-mode').textContent=role==='edit'?'編輯：輸入或匯入中心稿件，核對後匯出。':'審核：匯入待審核稿件，核對原文，不在審核身份直接修改。';
 for(const k of draftFields)$(k).disabled=role!=='edit';
 draftMatches();setScoreMatches();renderArchive();
}
$('return-football').href=footballAdminReturn(location.search);
$('league').value=context.league;$('score-date').value=context.date;
$('league').addEventListener('change',()=>{invalidateDraft();draftMatches();setScoreMatches();renderArchive()});
for(const k of draftFields)$(k).addEventListener('input',invalidateDraft);
for(const k of scoreFields.slice(2))$(k).addEventListener('input',invalidateScore);
$('score-date').addEventListener('change',setScoreMatches);$('score-match').addEventListener('change',scoreInfo);
$('draft-clear').addEventListener('click',()=>{clearDraft();msg('draft-feedback','草稿已清空。')});
$('draft-file').addEventListener('change',async()=>{invalidateDraft();const t=token,selectedRole=role;try{if(!['edit','review'].includes(selectedRole))throw Error('DENIED');requirePublicationAccess(sessionStorage,selectedRole);const f=$('draft-file').files[0];if(!f)return;if(f.size>publicationLimit)throw Error('IMPORT_SIZE');const raw=await f.text();if(t!==token||role!==selectedRole)return;requirePublicationAccess(sessionStorage,selectedRole);const d=readFootballDraftHandoff(raw,games,articles,now());setDraft(d);msg('draft-feedback','已匯入候選；請驗證並預覽。')}catch(e){if(t===token)error('draft-feedback',e)}});
$('draft-preview').addEventListener('click',()=>{invalidateDraft();try{if(!['edit','review'].includes(role))throw Error('DENIED');requirePublicationAccess(sessionStorage,role);const d=readDraft(),raw=footballDraftHandoff(d,games,articles,now()),m=footballSnapshotById(d.matchId);draftExpected=raw;$('draft-view').replaceChildren(node('h3',d.title),node('p',label(m)),node('p',d.summary),node('p',d.body),node('p','方向：'+direction[d.direction]));$('draft-confirm').disabled=false;msg('draft-feedback','格式及賽前時間通過；未核准、未發布。')}catch(e){error('draft-feedback',e)}});
$('draft-confirm').addEventListener('change',()=>{$('draft-export').disabled=!draftExpected||!$('draft-confirm').checked});
$('draft-export').addEventListener('click',()=>{try{if(!['edit','review'].includes(role))throw Error('DENIED');const raw=confirmedDraftExport(sessionStorage,role,readDraft(),draftExpected,$('draft-confirm').checked,games,articles,now());download(raw,JSON.parse(raw).id+'.json');msg('draft-feedback','已要求下載待審核 JSON；沒有發布。')}catch(e){invalidateDraft();error('draft-feedback',e)}});
$('score-preview').addEventListener('click',()=>{invalidateScore();try{requirePublicationAccess(sessionStorage,'review');const r=makeScoreHandoff(readScore(),previewEvents,activeReview,previewMeta,now());scoreExpected=r.raw;const b=r.previous,n=r.next;$('score-view').replaceChildren(node('h3',n.home.zhTW+' vs '+n.away.zhTW),node('p','現行 '+b.displayDate+' '+(b.time??'—')+'｜'+(b.ft?.join(' : ')??'比分缺漏')),node('p','候選 '+n.displayDate+' '+(n.time??'—')+'｜'+n.ft.join(' : ')),node('p','版本 '+activeReview.version+' → '+JSON.parse(r.raw).version+'（待審核）'));for(const ref of n.review.refs){const a=node('a','官方依據 ›');a.href=ref;$('score-view').append(a)}$('score-confirm').disabled=false;msg('score-feedback','候選版本驗證完成；未發布。')}catch(e){error('score-feedback',e)}});
$('score-confirm').addEventListener('change',()=>{$('score-export').disabled=!scoreExpected||!$('score-confirm').checked});
$('score-export').addEventListener('click',()=>{try{const raw=confirmedScoreExport(sessionStorage,readScore(),scoreExpected,$('score-confirm').checked,previewEvents,activeReview,previewMeta,now());download(raw,JSON.parse(raw).version+'.json');msg('score-feedback','已要求下載賽果候選；未修改來源及比分。')}catch(e){invalidateScore();error('score-feedback',e)}});
for(const k of ['proof-article','proof-time','proof-ref','proof-confirm'])$(k).addEventListener('input',()=>{$('proof-view').textContent='';msg('proof-feedback','')});
$('proof-preview').addEventListener('click',()=>{try{const p=checkPublicationProof(sessionStorage,articles,games,{articleId:$('proof-article').value,observedAt:$('proof-time').value,deploymentRef:$('proof-ref').value,attested:$('proof-confirm').checked},now());$('proof-view').textContent=JSON.stringify(p,null,2);msg('proof-feedback','僅通過格式及時間驗證；請由操作者執行 confirm-live 實際查核，不能手動登錄。')}catch(e){$('proof-view').textContent='';error('proof-feedback',e)}});
function invalidateBatch(){batchExpected=null;$('batch-confirm').checked=false;$('batch-confirm').disabled=true;$('batch-export').disabled=true;$('batch-view').replaceChildren(node('p','尚未驗證整批。'))}
function clearBatch(){batchToken++;batchRaw=null;invalidateBatch();$('batch-file').value='';$('batch-preview').disabled=true;msg('batch-feedback','')}
$('batch-clear').addEventListener('click',clearBatch);
$('batch-file').addEventListener('change',async()=>{const t=++batchToken,selectedRole=role;batchRaw=null;invalidateBatch();$('batch-preview').disabled=true;try{requirePublicationAccess(sessionStorage,selectedRole);if(!['edit','review'].includes(selectedRole))throw Error('DENIED');const f=$('batch-file').files[0];if(!f)return;if(f.size>batchBytes)throw Error('BATCH_SIZE');const raw=await f.text();if(t!==batchToken||role!==selectedRole)return;requirePublicationAccess(sessionStorage,selectedRole);batchRaw=raw;$('batch-preview').disabled=false;msg('batch-feedback','檔案已載入，請驗證整批。')}catch(e){if(t===batchToken)error('batch-feedback',e)}});
$('batch-preview').addEventListener('click',()=>{invalidateBatch();try{requirePublicationAccess(sessionStorage,role);if(!['edit','review'].includes(role))throw Error('DENIED');const b=readFootballBatch(batchRaw,games,articles,now());batchExpected=JSON.stringify(b,null,2)+'\n';$('batch-view').replaceChildren(...b.articles.map(d=>{const el=node('article',undefined,'pub-record');el.append(node('h3',d.title),node('p',label(footballSnapshotById(d.matchId))),node('p',d.summary),node('p',d.body),node('p','方向：'+direction[d.direction]));return el}));$('batch-confirm').disabled=false;msg('batch-feedback',b.articles.length+' 篇整批通過；未核准、未發布。')}catch(e){error('batch-feedback',e)}});
$('batch-confirm').addEventListener('change',()=>{$('batch-export').disabled=!batchExpected||!$('batch-confirm').checked});
$('batch-export').addEventListener('click',()=>{try{const raw=confirmedBatchExport(sessionStorage,role,batchRaw,batchExpected,$('batch-confirm').checked,games,articles,now());download(raw,'football-batch.json');msg('batch-feedback','已要求下載整批候選；沒有發布。')}catch(e){invalidateBatch();error('batch-feedback',e)}});
render();window.addEventListener('pageshow',render);
