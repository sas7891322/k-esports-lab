// Protected publication never enters the public Neon direct-feed ledger or static Git assets.
import {neon} from '@neondatabase/serverless';
import {productionCommunityConfig} from './community-core.mjs';
import {staffSubject} from './community-unified-auth.mjs';
import {publicationAuthor,reject} from './analyst-member-core.mjs';
import {directEligibility} from './analyst-direct-eligibility.mjs';
import {directionText} from '../public/analyst-center-core.mjs';
import {directSettlement} from '../public/analyst-direct-settlement.mjs';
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
 const rows=await q`SELECT p.article_id,p.analyst_id,p.sport,p.request,p.match_snapshot,p.settlement,a.published_at,a.room_id FROM ap_community.paid_articles p JOIN ap_community.articles a ON a.id=p.article_id WHERE a.published_at<now() AND (p.settled_at IS NULL OR p.settled_at>now()-interval '7 days') ORDER BY p.settled_at NULLS FIRST,a.published_at LIMIT 100`;
 let written=0,held=0;for(const p of rows){
  const d=p.request?.payload?.draft;if(!d)continue;
  const result=directSettlement({sport:p.sport,author:p.analyst_id,draft:d,snapshot:p.match_snapshot,publishedAt:new Date(p.published_at).toISOString(),now,group:p.sport==='NBA'?data.nba:data.football});
  if(result.settlement.state!=='settled'){held++;continue;}
  if(p.settlement?.settlement?.state==='settled'){
   if(JSON.stringify(p.settlement.finalScore)!==JSON.stringify(result.finalScore)||JSON.stringify(p.settlement.states)!==JSON.stringify(result.states)){
    await q`UPDATE ap_community.rooms r SET settlement_state='hold' WHERE r.id=${p.room_id} AND NOT EXISTS(SELECT 1 FROM ap_community.articles a WHERE a.room_id=r.id AND a.access='public')`;held++;continue;
   }
  }else{
   const [saved]=await q`UPDATE ap_community.paid_articles SET settlement=${JSON.stringify(result)}::jsonb,settled_at=now() WHERE article_id=${p.article_id} AND settlement IS NULL RETURNING article_id`;
   if(!saved)continue;written++;
  }
  const [home,away]=result.finalScore,evidence={recordedAt:now,score:result.finalScore,source:result.settlement.source,sequence:1},score={home,away,status:'final',observedAt:now,source:result.settlement.source};
  await q`UPDATE ap_community.rooms r SET settlement_state='verified',finished_at=COALESCE(finished_at,now()),result_evidence=${JSON.stringify(evidence)}::jsonb,score_snapshot=${JSON.stringify(score)}::jsonb WHERE r.id=${p.room_id} AND r.settlement_state='unverified' AND NOT EXISTS(SELECT 1 FROM ap_community.articles a WHERE a.room_id=r.id AND a.access='public')`;
 }
 return {available:true,written,held};
}
