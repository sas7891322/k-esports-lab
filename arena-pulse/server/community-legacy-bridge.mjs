// Read-only integration boundary. Never imports private bodies or copies real credentials
// into the isolated community preview. Existing KEL checkout/callbacks are untouched.
const key=v=>typeof v==='string'&&/^[a-zA-Z0-9:_-]{1,120}$/.test(v);
const date=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const name=v=>typeof v==='string'&&v.length>0&&v.length<=100;
export const LEGACY_FEED='https://k-esports-lab.vercel.app/api/analyst-members?action=direct-public-feed';
export function publicRoomMetadata(feed){
 if(feed?.available!==true||!Array.isArray(feed.rows)||feed.rows.length>200)throw Error('FEED_UNAVAILABLE');
 const rooms=new Map(),conflicts=new Set();
 for(const row of feed.rows){
  const m=row?.match;
  if(row?.visible!==true||!['NBA','football'].includes(row.sport)||!key(m?.id)||!key(row.analystId)||!name(m.home)||!name(m.away)||!date(m.startAt))continue;
  const id=row.sport+':'+m.id,old=rooms.get(id);
  if(old&&(old.home!==m.home||old.away!==m.away||Date.parse(old.starts_at)!==Date.parse(m.startAt))){conflicts.add(id);continue;}
  const r=old??{id,sport:row.sport,home:m.home,away:m.away,starts_at:m.startAt,analysts:[],final:null};
  if(!r.analysts.includes(row.analystId))r.analysts.push(row.analystId);
  // Only the existing settlement ledger may mark verified final; do not infer from clock.
  if(row.settlement?.state==='settled'&&row.settlement?.source&&date(row.settlement.observedAt)){
   // Final score shape is adapter-specific; don't invent numbers or final timestamp.
   r.final={verified:true,observedAt:row.settlement.observedAt};
  }
  rooms.set(id,r);
 }
 return [...rooms.values()].filter(r=>!conflicts.has(r.id)).sort((a,b)=>Date.parse(b.starts_at)-Date.parse(a.starts_at)).slice(0,50);
}
export async function legacyPublicRooms(fetcher=fetch){
 const r=await fetcher(LEGACY_FEED,{method:'GET',redirect:'error',signal:AbortSignal.timeout(7000),headers:{accept:'application/json'}});
 if(!r.ok||!r.body)throw Error('FEED_UNAVAILABLE');
 const reader=r.body.getReader();let bytes=0;const chunks=[];
 while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>3*1024*1024){await reader.cancel();throw Error('FEED_UNAVAILABLE')}chunks.push(value);}
 return publicRoomMetadata(JSON.parse(Buffer.concat(chunks,bytes).toString('utf8')));
}
// Verify only an exact existing paid order with a proven capability; no payments or order mutations.
// A future production caller must obtain the row through a read-only server query and use an
// explicit trusted one-to-one article->legacy match mapping (never a user-supplied match name).
export async function verifyLegacyEntitlement({order,matchId,token,readOrder,originalMatches,recoveredMatches}){
 if(!key(order)||!key(matchId)||typeof token!=='string'||token.length<16||token.length>256)return false;
 const r=await readOrder(order),raw=r?.raw_result;
 if(!r||r.merchant_trade_no!==order||r.match_id!==matchId||r.environment!=='production'||r.status!=='paid'||!r.paid_at||
 !Number.isSafeInteger(r.amount)||r.amount<=0||!raw||String(raw.RtnCode)!=='1'||String(raw.SimulatePaid)==='1'||
 String(raw.TradeAmt)!==String(r.amount)||raw.MerchantTradeNo!==order||raw.TradeNo!==r.ecpay_trade_no||
 !/^[a-f0-9]{64}$/i.test(raw.CheckMacValue??''))return false;
 return !!(await originalMatches(token,r.client_token_hash)||await recoveredMatches(order,matchId,token));
}
// No client-supplied identity/privilege accepted. Reuse existing auth adapter's RLS-backed verified session.
export async function existingAnalystIdentity({req,env,config,adapter,decodeSession}){
 if(env.VERCEL_ENV!=='production'||env.VERCEL_GIT_COMMIT_REF!=='main')return null;
 const c=config(env);if(!c||new URL(req.url).origin!==c.origin)return null;
 const cookie=decodeSession(req.headers.get('cookie')??'');if(!cookie)return null;
 const {member,store}=await adapter(c).authenticate(cookie);
 if(member?.active!==true||!((member.role==='admin'&&member.analyst_id===null)||key(member.analyst_id))||typeof member.user_id!=='string'||!member.user_id)return null;
 return {subject:member.user_id,analystId:member.analyst_id,canManagePrices:await store.accountCapability()===true};
}
// Display only, never a settlement or room closure. Require stable provider ID,
// both team names and exact start timestamp to agree; conflicting data is omitted and stale live data is explicitly marked.
export function attachNbaScores(rooms,feed,now=Date.now()){
 const matches=new Map(),dupes=new Set();
 for(const s of feed?.snapshots??[])for(const e of s.events??[]){
  if(matches.has(e.id))dupes.add(e.id);else matches.set(e.id,e);
 }
 return rooms.map(r=>{
  if(r.sport!=='NBA')return r;
  const e=matches.get(r.id.slice(4));
  if(!e||dupes.has(e.id)||e.demo!==false||e.home!==r.home||e.away!==r.away||Date.parse(e.startAt)!==Date.parse(r.starts_at)||
  !['live','final'].includes(e.status)||![e.homeScore,e.awayScore].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=500)||!date(e.updatedAt)||Date.parse(e.updatedAt)>now+120000)return r;
  return {...r,score:{home:e.homeScore,away:e.awayScore,status:e.status==='live'&&now-Date.parse(e.updatedAt)>10*60000?'stale':e.status,observedAt:e.updatedAt,source:'既有 NBA 比分來源'}};
 });
}
