// Shared, environment-independent event contract. No network or credentials.
export const leagueScope=Object.freeze({
 basketball:Object.freeze(['NBA']), baseball:Object.freeze(['MLB','CPBL']),
 football:Object.freeze(['英超','西甲','德甲','義甲','法甲']),
 lol:Object.freeze(['LCK','LPL','LEC','LCS','LCP','PCS','國際賽'])
});
export const eventStatuses=Object.freeze(['scheduled','live','final','postponed','cancelled','delayed','suspended','abandoned','unknown']);
export const taipeiDate=(now=new Date())=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
export const taipeiTime=now=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
const text=(v,field,max=120)=>{if(typeof v!=='string'||!v.trim()||v.length>max)throw new TypeError('invalid '+field);return v.trim()};
const id=(v,field)=>{if(typeof v!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(v))throw new TypeError('invalid '+field);return v};
const instant=(v,field)=>{if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)||!Number.isFinite(Date.parse(v)))throw new TypeError('invalid '+field);validateDate(v.slice(0,10));if(Number(v.slice(11,13))>23||Number(v.slice(14,16))>59||Number(v.slice(17,19))>59)throw new TypeError('invalid '+field);return new Date(v).toISOString()};
const score=(v,field)=>{if(v===null)return null;if(!Number.isSafeInteger(v)||v<0)throw new TypeError('invalid '+field);return v};
export function canonicalId(source,externalId){const provider=id(source,'source'),external=id(externalId,'externalId');return provider==='demo'?'demo-'+external:provider+':'+external}
export function normalizeEvent(row){
 if(!row||typeof row!=='object')throw new TypeError('invalid event');
 const source=id(row.source,'source'),externalId=id(row.externalId,'externalId');
 if(!Object.hasOwn(leagueScope,row.sport)||!leagueScope[row.sport].includes(row.league))throw new TypeError('out of scope');
 if(!eventStatuses.includes(row.status))throw new TypeError('invalid status');
 const startAt=instant(row.startAt,'startAt'),updatedAt=instant(row.updatedAt,'updatedAt');
 const home=text(row.home,'home'),away=text(row.away,'away');
 const homeId=id(row.homeId,'homeId'),awayId=id(row.awayId,'awayId');if(homeId===awayId)throw new TypeError('same teams');
 if(typeof row.demo!=='boolean'||(source==='demo'&&!row.demo))throw new TypeError('invalid demo flag');
 let homeScore=score(row.homeScore,'homeScore'),awayScore=score(row.awayScore,'awayScore');
 if(row.status==='scheduled'){homeScore=null;awayScore=null}
 if(row.status==='final'&&(homeScore===null||awayScore===null))throw new TypeError('final score incomplete');
 return Object.freeze({id:canonicalId(source,externalId),source,externalId,sport:row.sport,league:row.league,home,away,homeId,awayId,startAt,date:taipeiDate(new Date(startAt)),time:taipeiTime(new Date(startAt)),status:row.status,homeScore,awayScore,stage:text(row.stage||'—','stage'),updatedAt,demo:row.demo});
}
// Deduplicate only by provider namespace + event ID, never guess cross-provider identity.
export function dedupeEvents(rows){
 const seen=new Map();
 for(const row of rows){const event=normalizeEvent(row),old=seen.get(event.id);
  if(!old||event.updatedAt>old.updatedAt)seen.set(event.id,event);
  else if(event.updatedAt===old.updatedAt&&JSON.stringify(event)!==JSON.stringify(old))throw new Error('conflicting equal revision: '+event.id);
 }
 return [...seen.values()].sort((a,b)=>a.startAt.localeCompare(b.startAt)||a.id.localeCompare(b.id));
}
export function validateDate(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value+'T00:00:00Z'))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)throw new TypeError('invalid date');return value}
