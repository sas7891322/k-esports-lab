// Beta 11: local-only authoring. Never creates approvedAt or publicationProof.
import {prepareDraft,validateArticles,eligibleAnalyses} from './article-core.mjs';
export const markets=Object.freeze({
 winner:{label:'獨贏',fields:['side']},
 spread:{label:'讓分',fields:['side','line']},
 total:{label:'全場大小分',fields:['direction','line']},
 team_total:{label:'單隊大小分',fields:['side','direction','line']},
 margin:{label:'球隊淨勝分',fields:['side','min','max']}
});
export function availableMatches(events,now=new Date().toISOString()){
 if(!Number.isFinite(Date.parse(now)))throw Error('INVALID_CLOCK');
 return events.filter(m=>!m.demo&&m.source==='bdl-nba'&&m.league==='NBA'&&m.status==='scheduled'&&Date.parse(m.startAt)>Date.parse(now)).sort((a,b)=>a.startAt.localeCompare(b.startAt));
}
export function localCandidate(raw,events,archive,now=new Date().toISOString()){
 const d=prepareDraft(raw,events,now);
 if(validateArticles(archive,events).some(a=>a.id===d.id))throw Error('DUPLICATE_ARTICLE');
 return d;
}
export function parseCandidate(text,events,archive,now){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>64000)throw Error('DRAFT_TOO_LARGE');
 return localCandidate(JSON.parse(text),events,archive,now);
}
export function serializeCandidate(raw,events,archive,now){
 return JSON.stringify(localCandidate(raw,events,archive,now),null,2)+'\n';
}
export function archiveRows(archive,events,now=new Date().toISOString()){
 const eligible=new Set(eligibleAnalyses(archive,events,now).map(a=>a.matchId+'|'+a.id));
 return validateArticles(archive,events).map(a=>({
 id:a.id,title:a.title,category:a.category,matchId:a.matchId,
 status:a.publicationProof&&a.publicationProof.observedAt<=now?'已核對賽前發布':now>=a.matchStartAt?'未具有效賽前發布證明':'已核准・發布證明待核對',
 eligible:a.directions.filter((_,i)=>eligible.has(a.matchId+'|'+a.id+'-'+(i+1))).length
 }));
}
