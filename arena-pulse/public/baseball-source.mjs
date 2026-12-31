// Isolated real-score contract: never reads or merges synthetic baseball fixtures.
import {baseballTeamDirectory} from './baseball-direct-logo-sources.mjs';
export const MLB_SOURCE='BALLDONTLIE MLB';
const teams=baseballTeamDirectory.filter(t=>t.league==='MLB');
const aliases={AZ:['ARI'],ATH:['OAK'],CWS:['CHW'],KC:['KCR'],SD:['SDP'],SF:['SFG'],TB:['TBR'],WSH:['WAS'],LAA:['ANA']};
const canonical=new Map(baseballTeamDirectory.map(t=>[t.teamId,t]));
const states=['scheduled','in_progress','final','postponed','canceled','delayed','suspended','abandoned','unknown'];
const types=['regular','postseason','spring_training'];
const scoreStates=['in_progress','final','delayed','suspended'];
const integer=v=>Number.isSafeInteger(v)&&v>=0;
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v));
const require=(ok,msg)=>{if(!ok)throw new Error(msg)};
const dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'});
const timeFmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function baseballDate(at){const p=Object.fromEntries(dateFmt.formatToParts(new Date(at)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day}
export function baseballLocalTime(at){return timeFmt.format(new Date(at))}
export function baseballTeam(id){return canonical.get(id)}
function mlbTeam(t){
 require(t&&integer(t.id)&&t.id>0&&typeof t.display_name==='string','Invalid MLB team identity');
 const result=teams.find(x=>(x.abbreviation===t.abbreviation||(aliases[x.abbreviation]??[]).includes(t.abbreviation))&&(x.english===t.display_name||(x.abbreviation==='ATH'&&['Oakland Athletics','Athletics'].includes(t.display_name))));
 require(result,'Unmapped MLB team identity');return result.teamId;
}
function inningArray(v){return Array.isArray(v)&&v.length<=40&&v.every(x=>x===null||integer(x))?v.slice():[]}
const runs=v=>integer(v)?v:null;
export function normalizeMlbGame(g,observedAt){
 require(timestamp(observedAt)&&g&&integer(g.id)&&g.id>0&&timestamp(g.date)&&integer(g.season)&&types.includes(g.season_type)&&states.includes(g.status_state),'Invalid MLB game envelope');
 const homeId=mlbTeam(g.home_team),awayId=mlbTeam(g.away_team);require(homeId!==awayId,'Duplicate team');
 const startAt=new Date(g.date).toISOString(),status=g.status_state,hasScore=scoreStates.includes(status);
 const home=hasScore?runs(g.home_team_data?.runs):null,away=hasScore?runs(g.away_team_data?.runs):null;
 require(status!=='final'||(home!==null&&away!==null&&Date.parse(startAt)<=Date.parse(observedAt)),'Final missing runs or not yet started');
 return {id:'bdl-mlb:'+g.id,league:'MLB',source:MLB_SOURCE,season:g.season,type:g.season_type,homeId,awayId,startAt,date:baseballDate(startAt),time:baseballLocalTime(startAt),status,homeScore:home,awayScore:away,inning:hasScore&&integer(g.period)&&g.period>0?g.period:null,half:null,homeInnings:hasScore?inningArray(g.home_team_data?.inning_scores):[],awayInnings:hasScore?inningArray(g.away_team_data?.inning_scores):[],observedAt,revision:null};
}
export function normalizeMlbBatch(payload,observedAt,season,type='postseason'){
 require(Array.isArray(payload?.data)&&payload.data.length<100&&!payload.meta?.next_cursor,'Incomplete MLB response; do not publish');
 const rows=payload.data.map(g=>normalizeMlbGame(g,observedAt));require(rows.every(g=>g.season===season&&g.type===type),'Unexpected season/type');
 require(new Set(rows.map(g=>g.id)).size===rows.length,'Duplicate MLB game IDs');return rows.sort((a,b)=>a.startAt.localeCompare(b.startAt));
}
export function latestFinalWindow(rows,days=14){
 require(integer(days)&&days>0&&days<=30,'Invalid history interval');
 const finals=rows.filter(g=>g.status==='final').sort((a,b)=>a.startAt.localeCompare(b.startAt));
 if(!finals.length)return [];const end=finals.at(-1).date,start=new Date(Date.parse(end+'T00:00:00Z')-(days-1)*86400000).toISOString().slice(0,10);
 return finals.filter(g=>g.date>=start&&g.date<=end);
}
export function mergeBaseballScore(previous,next){
 if(!previous)return next;
 require(previous.id===next.id&&previous.homeId===next.homeId&&previous.awayId===next.awayId&&previous.season===next.season,'Conflicting game identity');
 if(previous.status==='final'){
  if(next.status!=='final')return previous;
  const watermark=Date.parse(previous.revision?.observedAt??previous.observedAt);
  const changed=next.homeScore!==previous.homeScore||next.awayScore!==previous.awayScore||next.startAt!==previous.startAt;
  // Worker packets can carry an already persisted revision alongside the original final.
  // Do not discard a newer revision just because its base observation is unchanged.
  const candidate=next.revision??(changed?{homeScore:next.homeScore,awayScore:next.awayScore,startAt:next.startAt,observedAt:next.observedAt}:null);
  if(candidate&&Date.parse(candidate.observedAt)>watermark)return {...previous,revision:candidate};
  return previous;
 }
 if(Date.parse(next.observedAt)<=Date.parse(previous.observedAt))return previous;
 return next;
}
export function assertBaseballPacket(packet){
 require(packet?.schema==='arena-baseball-source-v1'&&packet.source===MLB_SOURCE&&timestamp(packet.observedAt)&&Array.isArray(packet.games)&&packet.games.length<=1000,'Invalid source packet');
 const seen=new Set();
 for(const g of packet.games){
  require(g?.league==='MLB'&&g.source===MLB_SOURCE&&/^bdl-mlb:[1-9][0-9]*$/.test(g.id)&&!seen.has(g.id)&&canonical.get(g.homeId)?.league==='MLB'&&canonical.get(g.awayId)?.league==='MLB'&&g.homeId!==g.awayId&&timestamp(g.startAt)&&timestamp(g.observedAt)&&Date.parse(g.observedAt)<=Date.parse(packet.observedAt)&&g.date===baseballDate(g.startAt)&&g.time===baseballLocalTime(g.startAt)&&integer(g.season)&&types.includes(g.type)&&states.includes(g.status),'Invalid source game identity');
  require([g.homeScore,g.awayScore].every(v=>v===null||integer(v))&&(g.status!=='final'||g.homeScore!==null&&g.awayScore!==null)&&(scoreStates.includes(g.status)||g.homeScore===null&&g.awayScore===null),'Invalid score');
  require(g.inning===null||integer(g.inning)&&g.inning>0,'Invalid inning');require(g.half===null,'Half inning not verified');
  require([g.homeInnings,g.awayInnings].every(v=>Array.isArray(v)&&v.length<=40&&v.every(x=>x===null||integer(x))),'Invalid inning score');
  if(g.revision!=null){const r=g.revision;require(g.status==='final'&&integer(r.homeScore)&&integer(r.awayScore)&&timestamp(r.startAt)&&timestamp(r.observedAt)&&Date.parse(r.startAt)<=Date.parse(r.observedAt)&&Date.parse(r.observedAt)>=Date.parse(g.observedAt)&&Date.parse(r.observedAt)<=Date.parse(packet.observedAt),'Invalid final revision')}
  seen.add(g.id);
 }return packet;
}
export const baseballStatusLabel=g=>({scheduled:'尚未開賽',in_progress:'比賽進行中',final:'全場完賽',postponed:'延期',canceled:'取消',delayed:'延遲',suspended:'暫停／保留比賽',abandoned:'中止',unknown:'狀態未提供'}[g.status]??'狀態未提供');

