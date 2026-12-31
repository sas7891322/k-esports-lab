// Source-only sampling evidence: compares two validated, real provider snapshots.
// Not proof of an official result, and not a promise of continuous live coverage.
export function stagePeriod(stage){
 if(stage==='中場休息')return 2;
 const p=/^第 ([1-4]) 節(?: · |$)/.exec(stage??'');
 if(p)return Number(p[1]);
 const ot=/^延長賽 ([1-9][0-9]?)(?: · |$)/.exec(stage??'');
 return ot?4+Number(ot[1]):null;
}
const hasClock=e=>e.status==='live'&&stagePeriod(e.stage)!==null&&/ · [0-9]{1,2}:[0-5][0-9](?:\.[0-9]{1,2})?$/.test(e.stage);
export function summarizeNbaObservation(previous,packet){
 const old=new Map(previous.flatMap(s=>s.events).map(e=>[e.id,e]));
 const rows=packet.snapshots.flatMap(s=>s.events);
 const live=rows.filter(e=>e.status==='live'),final=rows.filter(e=>e.status==='final');
 const comparable=e=>{const p=old.get(e.id);return p&&p.updatedAt<e.updatedAt&&p.status==='live'&&p.homeId===e.homeId&&p.awayId===e.awayId&&p.startAt===e.startAt?p:null};
 return Object.freeze({observedAt:packet.observedAt,requestedGames:rows.length,live:live.length,
  liveWithPeriod:live.filter(e=>stagePeriod(e.stage)!==null).length,
  liveWithClock:live.filter(hasClock).length,
  liveScoreChanged:live.filter(e=>{const p=comparable(e);return p&&(e.homeScore!==p.homeScore||e.awayScore!==p.awayScore)}).length,
  liveStageChanged:live.filter(e=>{const p=comparable(e);return p&&e.stage!==p.stage}).length,
  final:final.length,finalAfterLive:final.filter(e=>comparable(e)).length});
}
