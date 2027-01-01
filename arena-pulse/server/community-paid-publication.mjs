// Protected publication never enters the public Neon direct-feed ledger or static Git assets.
import {neon} from '@neondatabase/serverless';
import {productionCommunityConfig} from './community-core.mjs';
import {staffSubject} from './community-unified-auth.mjs';
import {publicationAuthor,reject} from './analyst-member-core.mjs';
import {directEligibility} from './analyst-direct-eligibility.mjs';
import {directionText} from '../public/analyst-center-core.mjs';
import {directSettlement,validDirectSettlementRow,qaAuthor} from '../public/analyst-direct-settlement.mjs';
import {validateRequest} from '../public/analyst-management-core.mjs';
import {outcomesFor} from './analyst-direct-history.mjs';
import {validateDate} from '../public/contract.mjs';
const iso=x=>new Date(x).toISOString();
// The only public payload is this explicit allowlist. Never copy the request or
// settlement object (it contains the private picks and detailed evidence).
export function projectPaidPerformance(p,now){
 const req=validateRequest(p.request,now),d=req.payload.draft,m=p.match_snapshot,t=iso(p.published_at),sport=p.sport,author=p.analyst_id;
 if(req.operation!=='article'||req.payload.preparationOnly||req.payload.sport!==sport||req.payload.analystId!==author||req.payload.matchStartAt!==m.startAt||m.status!=='scheduled'||d.matchId!==m.id||t>=m.startAt||t>now||validateDate(m.date)!==m.date||!['NBA','football'].includes(sport)||!/^[a-f0-9-]{36}$/.test(p.article_id))throw Error('PAID_HISTORY_INVALID');
 const rules=sport==='NBA'?d.directions:[{market:'football'}],old=p.settlement;
 let state=qaAuthor(author)?'pending':p.performance_hold?'review':'pending',states=rules.map(()=>state);
 if(old&&(!p.settled_at||iso(p.settled_at)<=now)){
  const recorded=iso(p.settled_at),check={sport,analystId:author,match:{...m,status:'final'},directions:rules.map((r,i)=>({market:r.market,label:'方向',state:old.states?.[i],candidate:null})),finalScore:old.finalScore,settlement:old.settlement,performanceExcluded:old.performanceExcluded};
  if(!p.settled_at||recorded<=m.startAt||recorded>now||typeof old.settlement?.observedAt==='string'&&old.settlement.observedAt.includes('T')&&old.settlement.observedAt>recorded||old.settlement?.state!=='settled'||!validDirectSettlementRow(check,now)||JSON.stringify(outcomesFor(sport,d,old.finalScore))!==JSON.stringify(old.states))throw Error('PAID_HISTORY_INVALID');
  if(!p.performance_hold){state='settled';states=old.states;}
 }
 return {key:sport+':paid-'+p.article_id,id:'paid-'+p.article_id,sport,analystId:author,match:{id:m.id,date:m.date,startAt:m.startAt,status:state==='settled'?'final':'scheduled'},publishedAt:t,visible:true,publicationKind:'paid',historyOnly:true,performanceExcluded:qaAuthor(author),settlement:{state},directions:rules.map((r,i)=>({market:r.market,state:states[i],label:'付費方向',candidate:null}))};
}
export async function readPaidPerformance({env=process.env,now,q}){
 const db=productionCommunityConfig(env);if(!q&&!db)return [];
 q??=neon(db,{fetchOptions:{signal:AbortSignal.timeout(8000)}});
 const rows=await q`SELECT p.article_id,p.analyst_id,p.sport,p.request,p.match_snapshot,p.settlement,p.settled_at,p.performance_hold,a.published_at FROM ap_community.paid_articles p JOIN ap_community.articles a ON a.id=p.article_id WHERE NOT a.preview_fixture AND a.access='locked' AND a.published_at<=${now}::timestamptz ORDER BY a.published_at,p.article_id LIMIT 10001`;
 if(rows.length>10000)reject('PAID_HISTORY_LIMIT',503);
 return rows.map(p=>projectPaidPerformance(p,now));
}
export async function publishPaid({member,store,body,now,data,registry,env=process.env}){
 const db=productionCommunityConfig(env);if(!db)reject('PAID_UNAVAILABLE',503);
 const author=await publicationAuthor(member,store);if(!author||body?.request?.payload?.analystId!==author||Object.keys(body).join(',')!=='request')reject('DIRECT_FORBIDDEN',403);
 const checked=directEligibility(body.request,now,data,registry);if(!checked)reject('DIRECT_NOT_READY',409);
 const p=checked.request.payload,d=p.draft,rules=p.sport==='NBA'?d.directions:[{market:'football',direction:d.direction}];
 const privateBody=[d.title,d.summary,d.body,...rules.map(r=>directionText(r,checked.match))].filter(Boolean).join('\n\n');
 if(privateBody.length>16000)reject('INVALID_PUBLIC_REQUEST',400);
 const q=neon(db,{fetchOptions:{signal:AbortSignal.timeout(8000)}});
 const result=(await q`SELECT ap_community.publish_paid(${staffSubject(member.user_id)},${author},${p.sport},${JSON.stringify(checked.request)}::jsonb,${JSON.stringify(checked.match)}::jsonb,${privateBody}) AS id`)[0];
 if(!result?.id)reject('DIRECT_DUPLICATE',409);
 return {published:true,id:result.id,room:p.sport+':'+checked.match.id};
}
// Runs within the already-authorized automatic result pass, using its reviewed data.
export async function settlePaidArticles({env=process.env,now,data}){
 const db=productionCommunityConfig(env);if(!db)return {available:false,written:0};
 const q=neon(db,{fetchOptions:{signal:AbortSignal.timeout(8000)}});
 const rows=await q`SELECT p.article_id,p.analyst_id,p.sport,p.request,p.match_snapshot,p.settlement,p.performance_hold,a.published_at,a.room_id FROM ap_community.paid_articles p JOIN ap_community.articles a ON a.id=p.article_id WHERE a.published_at<now() AND (p.match_snapshot->>'startAt')::timestamptz<now() AND (p.settled_at IS NULL OR p.settled_at>now()-interval '7 days' OR p.performance_hold) ORDER BY p.performance_checked_at NULLS FIRST,a.published_at LIMIT 100`;
 let written=0,held=0;for(const p of rows){
  const d=p.request?.payload?.draft;if(!d)continue;
  await q`UPDATE ap_community.paid_articles SET performance_checked_at=now() WHERE article_id=${p.article_id}`;
  const result=directSettlement({sport:p.sport,author:p.analyst_id,draft:d,snapshot:p.match_snapshot,publishedAt:new Date(p.published_at).toISOString(),now,group:p.sport==='NBA'?data.nba:data.football});
  if(result.settlement.state!=='settled'){if(p.settlement?.settlement?.state==='settled'&&!['MATCH_MISSING','SOURCE_UNAVAILABLE','NOT_FINAL'].includes(result.settlement.reason))await q`UPDATE ap_community.paid_articles SET performance_hold=true WHERE article_id=${p.article_id}`;held++;continue;}
  if(p.settlement?.settlement?.state==='settled'){
   if(JSON.stringify(p.settlement.finalScore)!==JSON.stringify(result.finalScore)||JSON.stringify(p.settlement.states)!==JSON.stringify(result.states)){
    await q`UPDATE ap_community.paid_articles SET performance_hold=true WHERE article_id=${p.article_id}`;
    await q`UPDATE ap_community.rooms r SET settlement_state='hold' WHERE r.id=${p.room_id} AND NOT EXISTS(SELECT 1 FROM ap_community.articles a WHERE a.room_id=r.id AND a.access='public')`;held++;continue;
   }
   if(p.performance_hold)await q`UPDATE ap_community.paid_articles SET performance_hold=false WHERE article_id=${p.article_id}`;
  }else{
   const [saved]=await q`UPDATE ap_community.paid_articles SET settlement=${JSON.stringify(result)}::jsonb,settled_at=now() WHERE article_id=${p.article_id} AND settlement IS NULL RETURNING article_id`;
   if(!saved)continue;written++;
  }
  const [home,away]=result.finalScore,evidence={recordedAt:now,score:result.finalScore,source:result.settlement.source,sequence:1},score={home,away,status:'final',observedAt:now,source:result.settlement.source};
  await q`UPDATE ap_community.rooms r SET settlement_state='verified',finished_at=COALESCE(finished_at,now()),result_evidence=${JSON.stringify(evidence)}::jsonb,score_snapshot=${JSON.stringify(score)}::jsonb WHERE r.id=${p.room_id} AND r.settlement_state='unverified' AND NOT EXISTS(SELECT 1 FROM ap_community.articles a WHERE a.room_id=r.id AND a.access='public')`;
 }
 return {available:true,written,held};
}
