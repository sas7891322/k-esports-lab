// Offline parser only; not a network client. No API key or real data.
import {normalizeEvent} from '../public/contract.mjs';
import {assertSourceAllowed} from '../public/sources.mjs';
const states=Object.freeze({scheduled:'scheduled',in_progress:'live',final:'final',postponed:'postponed',canceled:'cancelled',cancelled:'cancelled',delayed:'delayed',suspended:'suspended',abandoned:'abandoned',unknown:'unknown'});
function classify(game){
 if(game.postponed===true)return 'postponed';
 if(typeof game.status_state==='string'&&Object.hasOwn(states,game.status_state))return states[game.status_state];
 const s=String(game.status??'').trim();
 if(/^final(?:\s|\/|$)/i.test(s))return 'final';
 if(/^(?:\d(?:st|nd|rd|th) Qtr|Halftime|\d*OT)$/i.test(s))return 'live';
 if(/^\d{1,2}:\d{2}\s*(?:am|pm)\s+ET$/i.test(s))return 'scheduled';
 if(/^(?:postponed|canceled|cancelled|delayed|suspended|abandoned)$/i.test(s))return states[s.toLowerCase()];
 return 'unknown';
}
function identifier(v){if(!Number.isSafeInteger(v)||v<=0)throw new TypeError('invalid provider numeric ID');return String(v)}
export function adaptNbaPage(payload,{observedAt,mode='offline-test'}={}){
 assertSourceAllowed('bdl-nba',mode);
 if(!Array.isArray(payload?.data))throw new TypeError('invalid NBA page');
 const events=payload.data.map(g=>{
  const status=classify(g);
  return normalizeEvent({source:'bdl-nba',externalId:identifier(g.id),sport:'basketball',league:'NBA',homeId:identifier(g.home_team?.id),awayId:identifier(g.visitor_team?.id),home:g.home_team?.full_name,away:g.visitor_team?.full_name,startAt:g.datetime,updatedAt:observedAt,status,homeScore:status==='scheduled'?null:g.home_team_score??null,awayScore:status==='scheduled'?null:g.visitor_team_score??null,stage:status==='live'?(String(g.status||'進行中')):g.postseason?'季後賽':'例行賽',demo:true});
 });
 const nextCursor=payload.meta?.next_cursor??null;
 if(nextCursor!==null&&(!Number.isSafeInteger(nextCursor)||nextCursor<0))throw new TypeError('invalid cursor');
 return {events,nextCursor};
}
