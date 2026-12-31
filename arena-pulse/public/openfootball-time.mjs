import {validateDate,taipeiDate,taipeiTime} from './contract.mjs';
// Source time has no offset. Interpret it as league-local wall time for this test only.
// Match candidate UTC instants by IANA rules, including daylight saving; ambiguous/gap => unresolved.
export function convertLocal(date,time,zone){
 validateDate(date);if(time===undefined)return null;
 if(typeof time!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw Error('BAD_TIME');
 const nominal=Date.parse(date+'T'+time+':00Z');
 const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const matches=[0,1,2].map(n=>new Date(nominal-n*3600000)).filter(d=>fmt.format(d).replace(' ','T')===date+'T'+time);
 if(matches.length!==1)return null;
 return {startAt:matches[0].toISOString(),taipeiDate:taipeiDate(matches[0]),taipeiTime:taipeiTime(matches[0])};
}
