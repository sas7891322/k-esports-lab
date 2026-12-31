// Match detail is matched by exact provider ID, never by fuzzy team/date.
import {confirmedSeries,lolSourceLeagues} from './lol-schedule-core.mjs';
import {seriesDisplayState,seriesProgress,seriesSnapshotStale,seriesBrowseDate} from './lol-series-core.mjs';
const independentlyVerified=confirmedSeries[0];
const verifiedId='trix:900269';
export const validLolMatchId=id=>typeof id==='string'&&(id===independentlyVerified.id||/^trix:\d{1,12}$/.test(id)||/^ess:[a-f0-9]{32}$/.test(id));
const verifiedResult=g=>g?.id===verifiedId&&g.status==='final'&&g.a==='Gen.G Esports'&&g.b==='Bilibili Gaming'&&g.aScore===1&&g.bScore===3;
export function lolMatchDetail(packet,id,now=Date.now(),verifiedMaps=null){
 if(!validLolMatchId(id)||!packet)return null;
 const all=[...(packet.archivedFinals||[]),...(packet.matches||[])];
 let game=all.find(g=>g.id===id),check=null;
 if(id===independentlyVerified.id){
  game=all.find(verifiedResult)??{...independentlyVerified,status:'final',bestOf:5,time:null};
  check=independentlyVerified;
 }else if(verifiedResult(game))check=independentlyVerified;
 if(!game)return null;
 const state=seriesDisplayState(game,now);
 const publication=game.id===independentlyVerified.id||game.id.startsWith("ess:")||game.finalViaSecondary?null:game.sourcePublishedAt??(game.status==='live'||game.status==='final'?packet.sourceResultsModified:packet.sourceUpcomingModified)??null;
 const stale=state==='live'&&seriesSnapshotStale(publication??game.liveObservedAt??packet.checkedAt,now);
 const count=[game.aScore,game.bScore].every(n=>Number.isInteger(n)&&n>=0&&n<=4)?game.aScore+game.bScore:null;
 const hasFinal=state==='final'&&count!==null&&game.aScore!==game.bScore;
 const browse=seriesBrowseDate(game,verifiedMaps);
 return {game,check,state,stale,publication,checkedAt:game.finalViaSecondary?game.secondaryFinalEvidence?.observedAt??null:game.id.startsWith("ess:")?game.secondaryObservedAt??null:packet.nativeCheckedAt??packet.checkedAt??null,
  date:check?.date??browse.date,dateBasis:check?'independent':browse.basis,sourceDate:game.sourceDate??null,time:game.time??null,
  bestOf:check?5:[1,3,5,7].includes(game.bestOf)?game.bestOf:null,
  completedGames:state==='live'&&!stale||hasFinal?count:null,
  winner:hasFinal?(game.aScore>game.bScore?game.a:game.b):null,
  progress:stale?'上次比分｜目前局數待更新':check?'BO5 · 最終勝局':seriesProgress(game,now)};
}
const modes=new Set(['today','recent','future','published','archive','saved']);
function parameters({mode,league,date}={}){
 const q=new URLSearchParams();
 if(modes.has(mode))q.set('mode',mode);
 if(lolSourceLeagues.includes(league))q.set('league',league);
 if(typeof date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date)q.set('date',date);
 return q;
}
export function lolMatchHref(id,context={}){
 if(!validLolMatchId(id))return '/lol-schedule.html';
 const q=parameters(context);q.set('match',id);
 return '/lol-schedule.html?'+q;
}
export function lolMatchListHref(detail,context={}){
 const q=parameters(context);
 if(!q.has('league')&&detail)q.set('league',detail.game.league);
 if(!q.has('date')&&!q.has('mode')){
  if(detail?.date)q.set('date',detail.date);else q.set('mode','saved');
 }
 // An archived source-date-only match belongs in the saved list, not a guessed Taiwan day.
 if(detail&&!detail.date){q.delete('date');q.set('mode','saved')}
 return '/lol-schedule.html'+(q.size?'?'+q:'');
}
