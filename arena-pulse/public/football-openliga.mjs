// OpenLigaDB ODbL 1.0 data only; fixed 2026/27 league and team identity bindings.
// Source data kept separate from other providers. No provider images or analysis data.

export const OPENLIGA_HOME='https://www.openligadb.de/';
export const OPENLIGA_LICENSE='https://www.openligadb.de/en/license';
export const OPENLIGA_ORIGIN='https://api.openligadb.de';
export const OPENLIGA_LEAGUES=Object.freeze({
 pl:{league:'英超',id:5996,count:380,rounds:38,zone:'Europe/London',prefix:'football-pl-',teams:{2942:'91',438:'7',5967:'94',8790:'36',364:'8',8795:'9',2489:'31',541:'11',2617:'3',370:'14',549:'54',8791:'88',8796:'40',8792:'2',4244:'43',2556:'1',1075:'4',8793:'17',8794:'56',452:'6'}},
 bl1:{league:'德甲',id:4937,count:306,rounds:34,zone:'Europe/Berlin',prefix:'football-de-',teams:{65:'000008',80:'00000V',81:'000006',6:'00000B',7:'000007',87:'000004',91:'00000F',95:'000010',40:'00000G',9:'000009',100:'00000C',1635:'000017',112:'00000A',31:'00000L',198:'000N6L',134:'00000E',175:'000002',16:'00000D'}}
});
const stamp=v=>typeof v==='string'&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
const score=v=>Number.isInteger(v)&&v>=0&&v<=30;
const sourceId=v=>Number.isSafeInteger(v)&&v>0;
const taipei=v=>new Date(Date.parse(v)+8*3600000).toISOString();
const date=v=>taipei(v).slice(0,10),time=v=>taipei(v).slice(11,16);
const formatters=Object.fromEntries(Object.values(OPENLIGA_LEAGUES).map(l=>[l.zone,new Intl.DateTimeFormat('en-CA',{timeZone:l.zone,year:'numeric',month:'2-digit',day:'2-digit'})]));
const localDate=(v,z)=>formatters[z].format(new Date(v));
const regionFor=m=>Object.keys(OPENLIGA_LEAGUES).find(k=>OPENLIGA_LEAGUES[k].league===m?.league);
const pair=(h,a)=>h+'|'+a;
export const openLigaTeam=(key,id)=>sourceId(id)&&Object.hasOwn(OPENLIGA_LEAGUES[key]?.teams??{},id)?OPENLIGA_LEAGUES[key].prefix+OPENLIGA_LEAGUES[key].teams[id]:null;
export function openLigaCompatible(m,o,record=null){
 if(!m||!o||m.id!==o.id||m.league!==o.league||m.homeId!==o.homeId||m.awayId!==o.awayId)return false;
 const known=record?.startAt??m.startAt;
 return known?Date.parse(known)===Date.parse(o.startAt):m.sourceDate===localDate(o.startAt,OPENLIGA_LEAGUES[o.key].zone);
}
export function validateOpenLigaRecord(m,o,now=Date.now()){
 const key=regionFor(m),l=OPENLIGA_LEAGUES[key];
 if(!l||o?.key!==key||o.id!==m.id||o.league!==l.league||o.homeId!==m.homeId||o.awayId!==m.awayId||!sourceId(o.providerId)||openLigaTeam(key,o.providerHomeId)!==m.homeId||openLigaTeam(key,o.providerAwayId)!==m.awayId||!Number.isInteger(o.round)||o.round<1||o.round>l.rounds||!stamp(o.startAt)||o.startAt<'2026-07-01T00:00:00.000Z'||o.startAt>'2027-07-01T00:00:00.000Z'||!stamp(o.observedAt)||Date.parse(o.observedAt)>now+120000||o.date!==date(o.startAt)||o.time!==time(o.startAt)||!['final','unknown'].includes(o.status))return null;
 if(o.status==='final'&&(!score(o.homeScore)||!score(o.awayScore)||Date.parse(o.startAt)>Date.parse(o.observedAt)))return null;
 if(o.status==='unknown'&&(o.homeScore!==null||o.awayScore!==null))return null;
 let revision=null;if(o.revision!=null){const r=o.revision;if(o.status!=='final'||!score(r.homeScore)||!score(r.awayScore)||!stamp(r.observedAt)||Date.parse(r.observedAt)>now+120000||r.observedAt<o.observedAt||!stamp(r.startAt)||Date.parse(r.startAt)>Date.parse(r.observedAt))return null;revision={homeScore:r.homeScore,awayScore:r.awayScore,startAt:r.startAt,observedAt:r.observedAt}}
 return {key,id:m.id,league:l.league,homeId:m.homeId,awayId:m.awayId,providerId:o.providerId,providerHomeId:o.providerHomeId,providerAwayId:o.providerAwayId,round:o.round,startAt:o.startAt,date:o.date,time:o.time,status:o.status,homeScore:o.homeScore,awayScore:o.awayScore,observedAt:o.observedAt,revision};
}
export function parseOpenLigaRows(rows,key,fixtures,now=Date.now(),round=null){
 const l=OPENLIGA_LEAGUES[key];if(!l||!Array.isArray(rows)||rows.length!==(round===null?l.count:l.count/l.rounds))throw Error('OPENLIGA_ROW_COUNT');
 const candidates=fixtures.filter(m=>m.league===l.league&&m.season==='2026/27'&&!m.demo),index=new Map(candidates.map(m=>[pair(m.homeId,m.awayId),m]));
 if(index.size!==l.count)throw Error('OPENLIGA_BASE_COUNT');
 const providerIds=new Set(),matchIds=new Set(),out=[];
 for(const r of rows){
  const h=openLigaTeam(key,r?.team1?.teamId),a=openLigaTeam(key,r?.team2?.teamId),m=index.get(pair(h,a)),timeStamp=r?.matchDateTimeUTC,group=r?.group?.groupOrderID;
  if(!m||providerIds.has(r.matchID)||matchIds.has(m.id)||r.leagueId!==l.id||String(r.leagueSeason)!=='2026'||r.leagueShortcut!==key||!sourceId(r.matchID)||!Number.isInteger(group)||round!==null&&group!==round||typeof r.matchIsFinished!=='boolean'||!Array.isArray(r.matchResults)||r.matchResults.length>20||typeof timeStamp!=='string'||!/(?:Z|\+00:00)$/.test(timeStamp)||!Number.isFinite(Date.parse(timeStamp)))throw Error('OPENLIGA_IDENTITY');
  const startAt=new Date(timeStamp).toISOString(),slots=r.matchResults.filter(x=>x.resultTypeKind==='After90Minutes');
  const final=r.matchIsFinished&&Date.parse(startAt)<=now&&slots.length===1&&score(slots[0].pointsTeam1)&&score(slots[0].pointsTeam2);
  const record=validateOpenLigaRecord(m,{key,id:m.id,league:l.league,homeId:h,awayId:a,providerId:r.matchID,providerHomeId:r.team1.teamId,providerAwayId:r.team2.teamId,round:group,startAt,date:date(startAt),time:time(startAt),status:final?'final':'unknown',homeScore:final?slots[0].pointsTeam1:null,awayScore:final?slots[0].pointsTeam2:null,observedAt:new Date(now).toISOString(),revision:null},now);
  if(!record)throw Error('OPENLIGA_INVALID');providerIds.add(r.matchID);matchIds.add(m.id);out.push(record);
 }
 return out;
}
export function mergeOpenLigaRecord(prior,next){
 if(!prior)return next;
 if(prior.id!==next.id||prior.providerId!==next.providerId||prior.observedAt>next.observedAt)return prior;
 if(prior.status!=='final')return next;
 if(next.status!=='final')return prior;
 if(prior.homeScore===next.homeScore&&prior.awayScore===next.awayScore&&prior.startAt===next.startAt)return prior.revision?{...prior,revision:null}:prior;
 return {...prior,revision:{homeScore:next.homeScore,awayScore:next.awayScore,startAt:next.startAt,observedAt:next.observedAt}};
}
