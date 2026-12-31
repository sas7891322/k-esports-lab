// Analysis-center content only. Read-only published archive and reviewed performance.
// No financial settlement, no prediction generation, no browser writes.
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const exact=(a,keys)=>a&&typeof a==='object'&&!Array.isArray(a)&&Object.keys(a).length===keys.length&&keys.every(k=>Object.hasOwn(a,k));
const iso=t=>typeof t==='string'&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const sha=t=>typeof t==='string'&&/^[0-9a-f]{64}$/.test(t);
const id=t=>typeof t==='string'&&/^[a-z0-9_-]{1,64}$/.test(t);
const text=(t,n)=>typeof t==='string'&&t.trim()===t&&t.length>0&&t.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(t);
const fields=['id','matchId','source','title','summary','body','direction'];
const fail=c=>{throw Error(c)};
function eventFor(id,events){
 const m=events.find(m=>m.id===id);
 if(!m||m.demo!==false||m.sport!=='football'||m.source!=='openfootball')fail('UNVERIFIED_FOOTBALL_MATCH');
 return m;
}
function kickoff(m){return m.kickoffChecked===true&&m.startAt&&Number.isFinite(Date.parse(m.startAt))?new Date(m.startAt).toISOString():null}
export function validateFootballDraft(d,events){
 if(!exact(d,fields)||!id(d.id)||typeof d.matchId!=='string'||d.source!=='analysis-center'||!text(d.title,100)||!text(d.summary,300)||!text(d.body,12000)||!['home','draw','away'].includes(d.direction))fail('INVALID_FOOTBALL_ANALYSIS');
 eventFor(d.matchId,events);
 return Object.freeze({...d});
}
export function prepareFootballDraft(d,events,now){
 const a=validateFootballDraft(d,events),m=eventFor(a.matchId,events),start=kickoff(m);
 if(!iso(now)||!start||m.status!=='scheduled'||m.homeScore!==null||m.awayScore!==null||now>=start)fail('PRE_GAME_OFFICIAL_KICKOFF_REQUIRED');
 return a;
}
export function approveFootballDraft(d,events,now,digest){
 const a=prepareFootballDraft(d,events,now);if(!sha(digest))fail('DIGEST_REQUIRED');
 return Object.freeze({...a,approvedAt:now,matchStartAt:kickoff(eventFor(a.matchId,events)),digest,proof:null});
}
function validProofShape(p){
 if(exact(p,['observedAt','deploymentRef','digest']))return true; // legacy fixture/format compatibility
 return exact(p,['observedAt','deploymentRef','digest','commit','contentSha256','deploymentHost','alias','method'])&&p.method==='vercel-live-v1'&&/^[a-f0-9]{40}$/.test(p.commit)&&sha(p.contentSha256)&&/^arena-pulse-[a-z0-9-]+\.vercel\.app$/.test(p.deploymentHost)&&p.alias==='arena-pulse-omega.vercel.app';
}
export function validateFootballArticles(raw,events){
 if(!Array.isArray(raw)||raw.length>500)fail('INVALID_ARTICLE_ARCHIVE');
 const ids=new Set(),matches=new Set();
 return Object.freeze(raw.map(a=>{
  if(!exact(a,[...fields,'approvedAt','matchStartAt','digest','proof']))fail('INVALID_APPROVAL');
  const d=validateFootballDraft(Object.fromEntries(fields.map(k=>[k,a[k]])),events);
  if(ids.has(a.id)||matches.has(a.matchId)||!iso(a.approvedAt)||!iso(a.matchStartAt)||a.approvedAt>=a.matchStartAt||!sha(a.digest))fail('INVALID_APPROVAL');
  ids.add(a.id);matches.add(a.matchId);
  const p=a.proof;
  if(p!==null&&(!validProofShape(p)||!iso(p.observedAt)||p.observedAt<a.approvedAt||p.observedAt>=a.matchStartAt||p.digest!==a.digest||typeof p.deploymentRef!=='string'||!/^dpl_[A-Za-z0-9]{8,100}$/.test(p.deploymentRef)))fail('INVALID_PRE_GAME_PROOF');
  return Object.freeze({...d,approvedAt:a.approvedAt,matchStartAt:a.matchStartAt,digest:a.digest,proof:p?Object.freeze({...p}):null});
 }));
}
export function confirmFootballPublication(raw,articleId,proof,events,now){
 const archive=validateFootballArticles(raw,events),a=archive.find(x=>x.id===articleId);
 if(!a||a.proof!==null||!iso(now)||!iso(proof?.observedAt)||proof.observedAt>now||kickoff(eventFor(a.matchId,events))!==a.matchStartAt)fail('PUBLICATION_CONFIRMATION_REJECTED');
 return validateFootballArticles(archive.map(x=>x.id===articleId?{...x,proof}:x),events);
}
// Unproven local approval is visible only before verified kickoff. Never a performance sample.
export function footballVisibleArticles(raw,events,now){
 if(!iso(now))fail('INVALID_CLOCK');
 return validateFootballArticles(raw,events).filter(a=>a.approvedAt<=now&&(a.proof&&a.proof.observedAt<=now||(!a.proof&&now<a.matchStartAt&&kickoff(eventFor(a.matchId,events))===a.matchStartAt&&eventFor(a.matchId,events).status==='scheduled')));
}
// On a corrected kickoff/result, or an unverified/abnormal status, hold the sample.
export function footballOutcomeCandidate(a,m,now){
 if(!a.proof||a.proof.observedAt>now||!iso(now)||kickoff(m)!==a.matchStartAt||!m.scoreChecked||m.status!=='final'||m.review?.scoreChecked!==true||!Array.isArray(m.review.ft)||m.review.ft.length!==2||!m.review.ft.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99)||!eq(m.review.ft,[m.homeScore,m.awayScore])||Date.parse(now)<=Date.parse(a.matchStartAt)||typeof m.review.checked!=='string'||m.review.checked>now.slice(0,10))return null;
 const [h,v]=m.review.ft,actual=h===v?'draw':h>v?'home':'away';
 return {articleId:a.id,matchId:a.matchId,digest:a.digest,proof:a.proof,matchStartAt:a.matchStartAt,score:[h,v],checked:m.review.checked,refs:[...m.review.refs],actual,outcome:a.direction===actual?'hit':'miss'};
}
export function footballPerformance(raw,ledger,events,now){
 if(!iso(now)||!Array.isArray(ledger)||ledger.length>500)fail('INVALID_LEDGER');
 const articles=validateFootballArticles(raw,events),byId=new Map();
 for(const r of ledger){if(!exact(r,['candidate','approvedAt'])||!iso(r.approvedAt)||!r.candidate||typeof r.candidate.articleId!=='string'||byId.has(r.candidate.articleId)||!articles.some(a=>a.id===r.candidate.articleId))fail('INVALID_LEDGER');byId.set(r.candidate.articleId,r);}
 const rows=articles.map(a=>{
  const m=eventFor(a.matchId,events),c=footballOutcomeCandidate(a,m,now),approved=byId.get(a.id);
  const state=!a.proof?'proof-pending':!c?'result-pending':!approved?'review-pending':!eq(approved.candidate,c)||approved.approvedAt<a.proof.observedAt||approved.approvedAt.slice(0,10)<c.checked||approved.approvedAt>now?'revision-pending':c.outcome;
  return {article:a,league:m.league,state,candidate:c};
 });
 const summarize=rs=>{const hit=rs.filter(r=>r.state==='hit').length,miss=rs.filter(r=>r.state==='miss').length;return {hit,miss,decided:hit+miss,pending:rs.length-hit-miss,rate:hit+miss?hit/(hit+miss):null}};
 return {rows,overall:summarize(rows),leagues:Object.fromEntries(['英超','西甲','德甲','義甲','法甲'].map(l=>[l,summarize(rows.filter(r=>r.league===l))]))};
}
