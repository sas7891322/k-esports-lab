import {convertLocal} from './openfootball-time.mjs';
import {validateDate} from './contract.mjs';
const zones={'英超':'Europe/London','西甲':'Europe/Madrid','德甲':'Europe/Berlin','義甲':'Europe/Rome','法甲':'Europe/Paris'};
const hosts={'英超':['www.premierleague.com','www.chelseafc.com'],'西甲':['www.laliga.com','iaas-public-front-pro.laliga.com'],'德甲':['www.bundesliga.com','products.bundesliga.com'],'義甲':['www.legaseriea.it','images.legaseriea.it'],'法甲':['ligue1.com']};
const score=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isSafeInteger(n)&&n>=0&&n<=99);
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function applyOfficialReview(events,checks){
 const base=new Map(events.map(x=>[x.id,x])),found=new Map();
 for(const c of checks){
  const m=base.get(c.id);if(!m||found.has(c.id)||!Array.isArray(c.refs)||!c.refs.length||c.refs.some(url=>{try{const u=new URL(url);return u.protocol!=='https:'||u.username||u.password||u.port||!hosts[m.league]?.includes(u.hostname)}catch{return true}}))throw Error('UNVERIFIED_REVIEW_REFERENCE');
  validateDate(c.checked);validateDate(c.localDate);if(c.localDate<'2026-08-01'||c.localDate>'2027-06-30'||c.checked<'2026-12-26'||c.ft!==null&&(!score(c.ft)||c.localDate>c.checked))throw Error('BAD_REVIEW_FACT');
  const localTime=c.localTime===null?(c.localDate===m.sourceDate?m.sourceTime:null):c.localTime;
  const t=localTime===null?null:convertLocal(c.localDate,localTime,zones[m.league]);
  if(c.localTime!==null&&!t)throw Error('BAD_OFFICIAL_TIME');
  const ft=c.ft??m.ft;
  const ht=c.ft!==null&&!equal(c.ft,m.ft)?null:m.ht;
  const status=ft?'source-result':m.status;
  const changes=[];
  if(c.localDate!==m.sourceDate)changes.push('date');
  if(localTime!==m.sourceTime)changes.push(m.sourceTime===null?'time-filled':'time-changed');
  if(c.ft!==null&&!equal(c.ft,m.ft))changes.push(m.ft===null?'score-filled':'score-corrected');
  const review=Object.freeze({...c,changes:Object.freeze(changes),kickoffChecked:c.localTime!==null,scoreChecked:c.ft!==null});
  found.set(m.id,Object.freeze({...m,date:t?.taipeiDate??null,time:t?.taipeiTime??null,displayDate:t?.taipeiDate??c.localDate,ft,ht,status,review,provisional:true,settlementAllowed:false}));
 }
 return Object.freeze(events.map(m=>found.get(m.id)??m));
}
export function reviewSummary(events){
 const reviewed=events.filter(x=>x.review),changed=reviewed.filter(x=>x.review.changes.length);
 return Object.freeze({checks:reviewed.length,changed:changed.length,confirmed:reviewed.length-changed.length,dateChanged:reviewed.filter(x=>x.review.changes.includes('date')).length,timeFilled:reviewed.filter(x=>x.review.changes.includes('time-filled')).length,timeChanged:reviewed.filter(x=>x.review.changes.includes('time-changed')).length,scoreFilled:reviewed.filter(x=>x.review.changes.includes('score-filled')).length,scoreCorrected:reviewed.filter(x=>x.review.changes.includes('score-corrected')).length});
}
