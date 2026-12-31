// Presentation only. Never send these projected rows back to the provider cache
// or settlement engine: source archive and reviewed result evidence stay separate.
import {teamLabel} from './nba-season-core.mjs';
import {validateHistory} from './nba-archive.mjs';
import {nbaHistory} from './nba-archive-data.mjs';
import {resultFacts} from './nba-settlement.mjs';
import {officialReviewedResult} from './nba-official-review-data.mjs';

export function reviewedSeasonView(archive,{history=nbaHistory,now=Date.now()}={}){
 const reviews=new Map(),identityHolds=new Set();
 if(!archive)return {view:archive,reviews,identityHolds};
 let events;
 try{events=validateHistory(history).flatMap(s=>s.events)}catch{return {view:archive,reviews,identityHolds}}
 const finals=new Map();
 for(const e of events){
  try{
   const facts=resultFacts(e);
   if(facts&&Date.parse(e.updatedAt)<=now&&e.externalId===e.id.slice('bdl-nba:'.length))finals.set(e.id,e);
  }catch{/* No usable reviewed result. */}
 }
 const games=archive.games.map(row=>{
  const e=finals.get('bdl-nba:'+row.id);
  if(!e)return row;
  const home=teamLabel(row.home),away=teamLabel(row.away);
  if(!home.known||!away.known||'nba-team-'+home.abbreviation!==e.homeId||'nba-team-'+away.abbreviation!==e.awayId||!row.startAt||row.startAt!==e.startAt){
   identityHolds.add(row.id);return row;
  }
  const official=officialReviewedResult(e);
  const differs=row.status!=='final'||row.homeScore!==e.homeScore||row.awayScore!==e.awayScore;
  reviews.set(row.id,{official:!!official,checkedAt:e.updatedAt,sourceObservedAt:row.observedAt,differs,
   sourceFinalConflict:row.status==='final'&&differs});
  // Keep original source observation time separate from the review timestamp.
  // Do not fabricate a final period or a live clock from an older observation.
  return {...row,status:'final',homeScore:e.homeScore,awayScore:e.awayScore,period:null,clock:null};
 });
 return {view:{...archive,games},reviews,identityHolds};
}
