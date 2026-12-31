// Parse only the documented NBA Games time field. Never infer a running clock
// from tipoff, score, wall time, a scheduled time, or arbitrary provider text.
export const CLOCK_KINDS=Object.freeze(['colon','periodClock','decimalSeconds','duration','missing','blank','invalidFormat','outOfRange','invalidPeriod','halftime']);
export const gamePeriod=v=>Number.isSafeInteger(v)&&v>=0&&v<=20?v:null;
export const gameHalftime=g=>typeof g?.status==='string'&&g.status.trim().toLowerCase()==='halftime';
const absent=kind=>({remaining:null,seconds:null,kind});
const periodPattern='(?:Q[1-4]|[1-4]Q|(?:1st|2nd|3rd|4th)(?:\\s+(?:Qtr|Quarter))?|(?:[1-9]\\d?)?OT)';
const clockPattern='(\\d{1,2}):([0-5]?\\d)(?:\\.(\\d{1,3}))?';
const markedClock=new RegExp('^(?:('+periodPattern+')\\s*[-·:–]?\\s*'+clockPattern+'|'+clockPattern+'\\s*[-·:–]?\\s*('+periodPattern+'))$','i');
const onlyPeriod=new RegExp('^'+periodPattern+'$','i');
function markerPeriod(marker){
 const m=marker.toUpperCase();
 if(m.endsWith('OT'))return 4+Number(m.slice(0,-2)||1);
 return Number(m.match(/[1-4]/)?.[0]);
}
// A fixed set of nonreversible categories; no provider strings, digits or secrets.
export const INVALID_SHAPES=Object.freeze(['numericValue','otherType','integerString','periodOnly','explicitClockText','colonLike','durationLike','sentinel','otherString']);
export function invalidClockShape(raw){
 if(typeof raw==='number')return 'numericValue';
 if(typeof raw!=='string')return 'otherType';
 const t=raw.trim();
 if(/^\d+$/.test(t))return 'integerString';
 if(onlyPeriod.test(t))return 'periodOnly';
 if(/^(?:-|—|N\/?A|TBD|Final|Live|End (?:of )?(?:Q[1-4]|[1-4](?:st|nd|rd|th)(?: Qtr| Quarter)?))$/i.test(t))return 'sentinel';
 if(/\d{1,2}:\d{1,2}/.test(t)&&/[A-Za-z]/.test(t))return 'explicitClockText';
 if(t.includes(':'))return 'colonLike';
 if(/^PT/i.test(t))return 'durationLike';
 return 'otherString';
}
export function readGameClock(game,status){
 if(status!=='live')return absent('notLive');
 if(gameHalftime(game))return absent('halftime');
 const period=gamePeriod(game.period);
 if(!period)return absent('invalidPeriod');
 const raw=game.time;
 if(raw===undefined||raw===null)return absent('missing');
 if(typeof raw!=='string'||raw.length>40)return absent('invalidFormat');
 const text=raw.trim();
 if(!text)return absent('blank');
 let minutes=0,seconds=0,fraction='',kind,canonical=false;
 // Standard Games M:SS (with optional displayed fractional seconds).
 let m=new RegExp('^'+clockPattern+'$').exec(text);
 if(m){minutes=Number(m[1]);seconds=Number(m[2]);fraction=m[3]??'';kind='colon';canonical=m[2].length===2&&fraction.length<=2}
 else if((m=markedClock.exec(text))){
  const marker=m[1]??m[8];
  if(markerPeriod(marker)!==period)return absent('invalidFormat');
  minutes=Number(m[2]??m[5]);seconds=Number(m[3]??m[6]);fraction=m[4]??m[7]??'';kind='periodClock';
 }
 // Explicit decimal seconds (as documented for NBA play clocks). Do not
 // reinterpret a plain integer, a start time, or an out-of-range value.
 else if((m=/^(\d{1,2})\.(\d{1,2})$/.exec(text))){seconds=Number(m[1]);fraction=m[2];kind='decimalSeconds'}
 // Only an unambiguous, restricted ISO time duration; no dates/hours/signs.
 else if((m=/^PT(?:(\d{1,2})M)?(?:(\d{1,2})(?:\.(\d{1,2}))?S)?$/.exec(text))&&(m[1]!==undefined||m[2]!==undefined)){
  minutes=Number(m[1]??0);seconds=Number(m[2]??0);fraction=m[3]??'';kind='duration';
 }else return absent('invalidFormat');
 const value=minutes*60+seconds+(fraction?Number('0.'+fraction):0);
 if(seconds>=60||value>(period>4?300:720))return absent('outOfRange');
 const remaining=canonical?text:String(minutes)+':'+String(seconds).padStart(2,'0')+(fraction?'.'+fraction.slice(0,2):'');
 // Display up to two source fractional digits; no artificial countdown.
 return {remaining,seconds:value,kind};
}
export function summarizeClockRows(rows,observedAt){
 const counts=Object.fromEntries(CLOCK_KINDS.map(k=>[k,0]));
 const invalidShapes=Object.fromEntries(INVALID_SHAPES.map(k=>[k,0]));
 let live=0,withClock=0;
 for(const r of rows){
  if(r.status!=='live')continue;
  live++;
  const kind=Object.hasOwn(counts,r.clockKind)?r.clockKind:'invalidFormat';
  counts[kind]++;
  if(kind==='invalidFormat')invalidShapes[Object.hasOwn(invalidShapes,r.clockShape)?r.clockShape:'otherType']++;
  if(r.remaining!==null)withClock++;
 }
 return {schema:'arena-pulse-nba-clock-health-v1',source:'BALLDONTLIE Games',observedAt,live,withClock,counts,invalidShapes};
}
