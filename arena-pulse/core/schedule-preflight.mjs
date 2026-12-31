// Offline only. No API, secrets, persistence, publishing, settlement or provider activation.
import {normalizeEvent} from '../public/contract.mjs';
import {readinessSource} from '../public/schedule-readiness.mjs';
import {teamIdentityCandidates} from '../public/team-identity.mjs';
import {getSource} from '../public/sources.mjs';
const seasonPattern=/^\d{4}(?:\/\d{2})?$/;
const idPattern=/^[A-Za-z0-9_-]{1,100}$/;
export function stageSchedulePreflight(batch){
 if(!batch||batch.kind!=='synthetic-offline-review'||!Array.isArray(batch.events)||batch.events.length>100)throw Error('PREFLIGHT_BATCH');
 const {source,sport,league,season,observedAt}=batch;
 const cfg=readinessSource(source);
 if(!cfg||cfg.sport!==sport||!cfg.leagues.includes(league)||getSource(source)?.access!=='disabled'||typeof season!=='string'||!seasonPattern.test(season))throw Error('PREFLIGHT_SCOPE');
 const stamp=normalizeEvent({source,externalId:'review',sport,league,home:'A',away:'B',homeId:'a',awayId:'b',startAt:observedAt,updatedAt:observedAt,status:'scheduled',homeScore:null,awayScore:null,demo:true}).updatedAt;
 const seen=new Set();
 const rows=batch.events.map(r=>{
  if(!r||typeof r.providerEventId!=='string'||!idPattern.test(r.providerEventId)||seen.has(r.providerEventId)||!r.home||!r.away)throw Error('PREFLIGHT_EVENT');
  seen.add(r.providerEventId);
  if(r.status==='scheduled'&&(r.homeScore!==null||r.awayScore!==null))throw Error('PREFLIGHT_SCHEDULED_SCORE');
  const norm=normalizeEvent({source,externalId:r.providerEventId,sport,league,home:r.home.name,away:r.away.name,homeId:r.home.id,awayId:r.away.id,startAt:r.startAt,updatedAt:stamp,status:r.status,homeScore:r.homeScore,awayScore:r.awayScore,demo:true});
  const candidates=name=>teamIdentityCandidates({sport,league,season,name});
  return Object.freeze({event:norm,homeCandidates:Object.freeze(candidates(norm.home)),awayCandidates:Object.freeze(candidates(norm.away)),publishable:false,review:'manual-id-season-rights-required'});
 });
 return Object.freeze({kind:'synthetic-offline-review',source,sport,league,season,observedAt:stamp,rows:Object.freeze(rows),publishable:false,settlementAllowed:false});
}
