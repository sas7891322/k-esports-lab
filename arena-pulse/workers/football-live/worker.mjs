// Isolated shared football sampler. Only Cron invokes upstream; GET serves stored derived records.
import {footballDisplayGames,footballDisplayById,footballSnapshotById} from '../../public/football-snapshot.mjs';
import {eligibleSportScoreBase,sportScoreEvidence,readSportScoreTeam,sportScoreBinding} from '../../public/football-sportscore.mjs';
import {FOOTBALL_SCHEMA,footballReadPath,footballScope,shiftFootballDate,inFootballScope,validFootballDate} from '../../public/football-worker-feed.mjs';
import {taipeiDate} from '../../public/contract.mjs';
import {decideFootballObservation,secondaryFromRow} from '../../public/football-integrity.mjs';
import {collectOpenFootball} from './openfootball.mjs';
import {collectOpenLiga,OPENLIGA_PERIOD,openLigaPath} from './openliga.mjs';
import {OPENLIGA_LEAGUES} from '../../public/football-openliga.mjs';
const MIN=60000,HOUR=60*MIN;
export const MAX_CALLS_DAY=5000,MAX_CALLS_TICK=6;
const SITE='https://arena-pulse-omega.vercel.app';
const KEY='control-v1',PREFIX='day:',HOLD='hold:',SECOND='secondary-v1',LIGA='openliga-v1:';
const ligaKey=path=>Object.keys(OPENLIGA_LEAGUES).find(k=>openLigaPath(k)===path);
const enabled=env=>env.FOOTBALL_FREE_PLAN_CONFIRMED==='yes';
const base=footballDisplayGames.filter(eligibleSportScoreBase),byId=new Map(base.map(m=>[m.id,m]));
const anchorDate=m=>footballSnapshotById(m.id)?.date??m.date;
const dayKey=d=>PREFIX+d,utc=now=>new Date(now).toISOString().slice(0,10);
const keysFor=(from,to)=>{const list=[];for(let d=from;d<=to;d=shiftFootballDate(d,1))if(validFootballDate(d))list.push(dayKey(d));return list};
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow, noarchive','X-Content-Type-Options':'nosniff'};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
const initial=()=>({day:'',calls:0,attempts:{},lastPollAt:null,lastTick:0,state:'starting',savedFinals:0,nextAt:0});
function pathScope(path){const b=/^\/board\/(\d{4}-\d\d-\d\d)\.json$/.exec(path)?.[1],w=/^\/window\/(recent|future)\.json$/.exec(path)?.[1];return b&&footballReadPath(b)?b:w??null}
async function readBuckets(storage,from,to){const keys=keysFor(from,to);return keys.length?await storage.get(keys):new Map()}
function flatten(buckets){return new Map([...buckets.values()].flatMap(rows=>rows.map(o=>[o.id,o])))}
function sourceCandidates(today,moves={},secondaryRows=new Map()){
 const from=shiftFootballDate(today,-14),to=shiftFootballDate(today,30),inRange=d=>d>=from&&d<=to;
 return base.filter(m=>inRange(m.date)||inRange(moves[m.id]?.date)||inRange(secondaryRows.get(m.id)?.date));
}
function secondaryMap(source){return new Map((source?.rows??[]).map(r=>[r[0],secondaryFromRow(r,source.observedAt,source.commit)]))}
async function storedDays(storage,days,prefix=PREFIX){
 const keys=[...new Set(days)].filter(validFootballDate).map(d=>prefix+d);
 const result=new Map();for(let i=0;i<keys.length;i+=100)for(const [k,v] of await storage.get(keys.slice(i,i+100)))result.set(k,v);return result;
}
const scopeDays=(range,s,second)=>[...keysFor(shiftFootballDate(range.from,-1),range.to).map(k=>k.slice(PREFIX.length)),...base.filter(m=>m.date>=range.from&&m.date<=range.to).map(anchorDate),...Object.values(s.moves??{}).filter(o=>o.date>=range.from&&o.date<=range.to).map(o=>o.baseDate),...[...second.values()].filter(o=>o.date>=range.from&&o.date<=range.to).map(o=>byId.get(o.id)).filter(Boolean).map(anchorDate)];

// Per-fixture urgency: active kickoffs first, missing recent results and future schedules rotate.
// All teams share a single hard daily budget. No scan beyond recent 14 / future 30.
function dueInterval(m,o,now,today){
 if(o?.status==='final')return HOUR*24;
 const d=o?.date??m.date,delta=Date.parse((o?.startAt??m.startAt)??'')-now;
 if(o?.status==='live'&&(!Number.isFinite(delta)||delta>=-7*HOUR))return MIN;
 if(o?.status==='cancelled'||o?.status==='abandoned'||o?.status==='postponed')return 6*HOUR;
 if(Number.isFinite(delta)&&delta<=20*MIN&&delta>=-5*HOUR)return MIN;
 if(d<today)return HOUR;
 if(!Number.isFinite(delta)&&d<=shiftFootballDate(today,1))return 10*MIN;
 if(Number.isFinite(delta)&&delta<=2*HOUR&&delta>20*MIN)return 10*MIN;
 if(d<=shiftFootballDate(today,2))return HOUR;
 return 6*HOUR;
}
export function planFootballTick(candidates,observations,attempts,now,limit=MAX_CALLS_TICK){
 const today=taipeiDate(new Date(now)),groups=new Map();
 for(const m of candidates){const o=observations.get(m.id),interval=dueInterval(m,o,now,today);if(!Number.isFinite(interval))continue;
  const slug=sportScoreBinding(m.homeId)?.slug;if(!slug)continue;
  const elapsed=now-(attempts[slug]??0);if(elapsed<interval||o?.status==='final'&&now-Date.parse(o.observedAt)<HOUR*24)continue;
  const d=o?.date??m.date;const rank=(interval===MIN?1000:interval===10*MIN?400:d===today||d===shiftFootballDate(today,-1)?200:d<today?120:30)+Math.min(100,elapsed/interval);
  const prev=groups.get(slug);if(!prev||rank>prev.rank)groups.set(slug,{slug,m,rank});
 }
 // Reserve one slot for stale recent/future work when all remaining matches are live.
 const ordered=[...groups.values()].sort((a,b)=>b.rank-a.rank||a.slug.localeCompare(b.slug));
 const active=ordered.filter(x=>dueInterval(x.m,observations.get(x.m.id),now,today)===MIN);
 const other=ordered.filter(x=>!active.includes(x));
 if(limit>1&&active.length>=limit&&other.length)return [...active.slice(0,limit-1),other[0]];
 return [...active,...other].slice(0,limit);
}
export class FootballBoard{
 constructor(ctx,env){this.storage=ctx.storage;this.env=env;this.running=false}
 async fetch(request){
  const u=new URL(request.url);
  if(!enabled(this.env))return json({error:'FOOTBALL_DISABLED'},503);
  if(u.pathname==='/tick'&&request.method==='POST'){await this.tick();return new Response(null,{status:204})}
  if(request.method==='GET'&&!u.search&&ligaKey(u.pathname)){const key=ligaKey(u.pathname),data=await this.storage.get(LIGA+key);return data?json({source:data.source,license:data.license,licenseUrl:'https://opendatacommons.org/licenses/odbl/1-0/',key,checkedAt:data.checkedAt,rows:data.rows}):json({error:'OPENLIGA_STARTING'},503)}
  const scope=pathScope(u.pathname);if(!scope||request.method!=='GET'||u.search)return json({error:'NOT_FOUND'},404);
  const now=Date.now(),range=footballScope(scope,taipeiDate(new Date(now)));
  const s=await this.storage.get(KEY)??initial();
  if(!s.lastTick)return json({error:'FOOTBALL_STARTING'},503);
  // Include previous local-date bucket so matches crossing Taiwan midnight appear on the right day.
  const source=await this.storage.get(SECOND),second=secondaryMap(source),days=scopeDays(range,s,second);
  const buckets=await storedDays(this.storage,days),holdBuckets=await storedDays(this.storage,days,HOLD);
  const within=o=>{const m=byId.get(o.id);return m&&inFootballScope(m,o,range)};
  const records=[...flatten(buckets).values()].filter(within),secondary=[...second.values()].filter(within),holds=[...flatten(holdBuckets).values()].filter(h=>within(h.candidate)||byId.get(h.id)?.date>=range.from&&byId.get(h.id)?.date<=range.to);
  const openLigaData=await this.storage.get(Object.keys(OPENLIGA_LEAGUES).map(k=>LIGA+k));
  const openliga=[...openLigaData.values()].flatMap(o=>o.rows).filter(within),openligaStatus=Object.fromEntries(Object.keys(OPENLIGA_LEAGUES).map(k=>[k,{checkedAt:openLigaData.get(LIGA+k)?.checkedAt??null,state:s.openLigaSchedule?.[k]?.state??'starting'}]));
  return json({openliga,openligaStatus,schema:FOOTBALL_SCHEMA,source:'SportScore',scope,...range,generatedAt:new Date(now).toISOString(),lastPollAt:s.lastPollAt,callsToday:s.day===utc(now)?s.calls:0,savedFinals:s.savedFinals,state:s.state,records,secondary,holds,secondaryCheckedAt:source?.checkedAt??null,secondaryState:s.secondaryState??'starting'});
 }
 async tick(now=Date.now(),fetcher=fetch,secondaryFetcher=fetch,ligaFetcher=fetch){
  if(this.running||!enabled(this.env))return;this.running=true;
  try{
   const old=await this.storage.get(KEY)??initial(),today=taipeiDate(new Date(now)),day=utc(now);
   if(now-old.lastTick<55000)return;
   const s={...old,attempts:{...old.attempts},moves:{...old.moves},day,calls:old.day===day?old.calls:0,lastTick:now};
   // Independent source is read at most once every 24h after success, and retries at 6h.
   // It does not consume any SportScore quota. Failed reads keep the last verified revision.
   let source=await this.storage.get(SECOND);
   if(now>=(s.secondaryNextAt??0)){
    s.secondaryNextAt=now+6*HOUR;await this.storage.put(KEY,s);
    try{source=await collectOpenFootball({fetcher:secondaryFetcher,now,prior:source});s.secondaryNextAt=now+24*HOUR;s.secondaryState='ok';await this.storage.put({[SECOND]:source,[KEY]:s})}
    catch{s.secondaryState='error';await this.storage.put(KEY,s)}
   }
   // Independent ODbL datasets; one league per tick, cached, exponentially backed off.
   // Free source request count is separate from the fixed SportScore budget.
   s.openLigaSchedule={...s.openLigaSchedule};
   const leagueKey=Object.keys(OPENLIGA_LEAGUES).filter(k=>now>=(s.openLigaSchedule[k]?.nextAt??0)).sort((a,b)=>(s.openLigaSchedule[a]?.nextAt??0)-(s.openLigaSchedule[b]?.nextAt??0))[0];
   if(leagueKey){
    const priorState=s.openLigaSchedule[leagueKey]??{},failures=priorState.failures??0;
    s.openLigaSchedule[leagueKey]={...priorState,nextAt:now+OPENLIGA_PERIOD,state:'starting'};
    await this.storage.put(KEY,s);
    try{const prior=await this.storage.get(LIGA+leagueKey),data=await collectOpenLiga(leagueKey,prior,now,ligaFetcher);
     s.openLigaSchedule[leagueKey]={nextAt:now+OPENLIGA_PERIOD,failures:0,state:'ok'};await this.storage.put({[LIGA+leagueKey]:data,[KEY]:s});
    }catch{s.openLigaSchedule[leagueKey]={nextAt:now+Math.min(24*HOUR,OPENLIGA_PERIOD*2**Math.min(3,failures+1)),failures:failures+1,state:'error'};await this.storage.put(KEY,s)}
   }
   if(now<(s.nextAt??0)){s.state='backoff';await this.storage.put(KEY,s);return}
   if(s.calls>=MAX_CALLS_DAY){s.state='daily-limit';await this.storage.put(KEY,s);return}
   const second=secondaryMap(source),candidates=sourceCandidates(today,s.moves,second),days=candidates.map(anchorDate);
   const buckets=await storedDays(this.storage,days),holds=await storedDays(this.storage,days,HOLD),observations=flatten(buckets),holdMap=flatten(holds);
   const jobs=planFootballTick(candidates,observations,s.attempts,now,Math.min(MAX_CALLS_TICK,MAX_CALLS_DAY-s.calls));
   if(!jobs.length){s.state='idle';await this.storage.put(KEY,s);return}
   // Charge requests before sending any. After a crash, unused reserved requests remain charged.
   s.calls+=jobs.length;for(const j of jobs)s.attempts[j.slug]=now;
   await this.storage.put(KEY,s);
   let good=0,bad=0;
   for(let i=0;i<jobs.length&&now>=(s.nextAt??0);i+=3){
    const batch=await Promise.all(jobs.slice(i,i+3).map(async job=>{
     try{return {job,packet:await readSportScoreTeam(job.m,fetcher)}}catch(e){return {job,error:e?.message==='SPORTSCORE_RATE_LIMIT'?'rate':'failed'}}
    }));
    for(const {job,packet,error} of batch){
     if(error){bad++;if(error==='rate')s.nextAt=now+15*MIN;continue}
     if(packet?.sport!=='football'||packet.team?.slug!==job.slug||!Array.isArray(packet.matches)||packet.matches.length>100){bad++;continue}
     good++;
     // One team call may satisfy multiple same-team fixtures in the recent/future window.
     for(const m of candidates){if(sportScoreBinding(m.homeId)?.slug!==job.slug)continue;
      const previous=observations.get(m.id),oldHold=holdMap.get(m.id),evidence=sportScoreEvidence(m,packet,now);
      const {record:next,hold}=decideFootballObservation(m,previous,evidence,second.get(m.id),oldHold);
      const changed=!!next&&next!==previous&&!(previous?.status==='scheduled'&&next.status==='scheduled'&&previous.startAt===next.startAt&&previous.providerId===next.providerId&&previous.scheduleProof===next.scheduleProof);
      const holdChanged=JSON.stringify(oldHold??null)!==JSON.stringify(hold??null);
      if(!changed&&!holdChanged)continue;
      const k=dayKey(anchorDate(m)),hk=HOLD+anchorDate(m),objects={};
      if(changed){
       const map=new Map((buckets.get(k)??[]).map(o=>[o.id,o]));map.set(next.id,next);const rows=[...map.values()];
       objects[k]=rows;
       if(next.date!==m.date)s.moves[m.id]={baseDate:anchorDate(m),date:next.date};else delete s.moves[m.id];
       s.savedFinals+=next.status==='final'&&previous?.status!=='final'?1:0;
       buckets.set(k,rows);observations.set(m.id,next);
      }
      if(holdChanged){
       const map=new Map((holds.get(hk)??[]).map(o=>[o.id,o]));if(hold)map.set(m.id,hold);else map.delete(m.id);
       const rows=[...map.values()];objects[hk]=rows;holds.set(hk,rows);if(hold)holdMap.set(m.id,hold);else holdMap.delete(m.id);
      }
      // Preserve original storage namespace and commit accepted result, moved-date index and hold in one transaction.
      await this.storage.put({...objects,[KEY]:s});
     }
    }
   }
   if(good)s.lastPollAt=new Date(now).toISOString();
   s.state=good?bad?'partial':'ok':bad?'error':'idle';
   if(bad&&!good)s.nextAt=Math.max(s.nextAt??0,now+5*MIN);
   await this.storage.put(KEY,s);
  }finally{this.running=false}
 }
}
const stub=env=>env.FOOTBALL_BOARD.get(env.FOOTBALL_BOARD.idFromName('arena-pulse-football-v1'));
export default{
 async fetch(req,env){
  const u=new URL(req.url),origin=req.headers.get('Origin');
  if(req.method!=='GET'||u.search||!pathScope(u.pathname)&&!ligaKey(u.pathname))return json({error:'NOT_FOUND'},404);
  if(origin&&origin!==SITE&&origin!=='https://arena-pulse-git-analyst-center-development-zk98.vercel.app')return json({error:'ORIGIN_DENIED'},403);
  const h=new Headers(headers);h.set('Access-Control-Allow-Origin',origin??SITE);h.set('Vary','Origin');
  try{const r=await stub(env).fetch('https://internal.invalid'+u.pathname);return new Response(r.body,{status:r.status,headers:h})}catch{return new Response(JSON.stringify({error:'FOOTBALL_UNAVAILABLE'}),{status:503,headers:h})}
 },
 async scheduled(_controller,env){if(enabled(env))await stub(env).fetch('https://internal.invalid/tick',{method:'POST'})}
};
