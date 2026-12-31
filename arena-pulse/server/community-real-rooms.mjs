import {publicRoomMetadata,attachNbaScores,LEGACY_FEED} from './community-legacy-bridge.mjs';
export const HISTORY_FEED='https://k-esports-lab.vercel.app/api/analyst-members?action=direct-history';
const iso=v=>typeof v==='string'&&Number.isFinite(Date.parse(v));
const score=v=>Array.isArray(v)&&v.length===2&&v.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=500);
async function readFeed(url,fetcher){
 const r=await fetcher(url,{method:'GET',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(7000),headers:{accept:'application/json'}});
 if(!r.ok||!r.body)throw Error('FEED_UNAVAILABLE');const reader=r.body.getReader();let n=0;const parts=[];
 while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>3*1024*1024){await reader.cancel();throw Error('FEED_UNAVAILABLE')}parts.push(value);}
 const j=JSON.parse(Buffer.concat(parts,n).toString('utf8'));if(j.available!==true||!Array.isArray(j.rows)||j.rows.length>200)throw Error('FEED_UNAVAILABLE');return j;
}
export function verifiedRoomEvidence(room,rows,now=Date.now()){
 const matching=rows.filter(x=>x.visible===true&&x.sport===room.sport&&x.match?.id===room.id.slice(room.sport.length+1));
 if(!matching.length)return {settlement_state:'unverified'};
 if(matching.some(x=>x.match.home!==room.home||x.match.away!==room.away||Date.parse(x.match.startAt)!==Date.parse(room.starts_at)))return {settlement_state:'hold'};
 const settled=matching.filter(x=>x.performanceExcluded!==true&&x.match.status==='final'&&x.settlement?.state==='settled'&&Number.isSafeInteger(x.ledgerSequence)&&x.ledgerSequence>0&&iso(x.recordedAt)&&Date.parse(x.recordedAt)>=Date.parse(room.starts_at)&&Date.parse(x.recordedAt)<=now&&typeof x.settlement.source==='string'&&x.settlement.source&&score(x.finalScore));
 if(!settled.length)return {settlement_state:matching.some(x=>x.ledgerSequence>0)?'hold':'unverified'};
 if(matching.some(x=>x.performanceExcluded!==true&&!settled.includes(x))||settled.some(x=>JSON.stringify(x.finalScore)!==JSON.stringify(settled[0].finalScore)))return {settlement_state:'hold'};
 const e=settled.reduce((a,b)=>Date.parse(a.recordedAt)<Date.parse(b.recordedAt)?a:b);
 return {settlement_state:'verified',evidence:{recordedAt:e.recordedAt,score:e.finalScore,source:e.settlement.source,sequence:e.ledgerSequence}};
}
export async function collectRooms({fetcher=fetch,readScores,now=Date.now()}={}){
 const [p,h,s]=await Promise.allSettled([readFeed(LEGACY_FEED,fetcher),readFeed(HISTORY_FEED,fetcher),readScores?readScores():null]);
 if(p.status!=='fulfilled'&&h.status!=='fulfilled')throw Error('FEED_UNAVAILABLE');
 const base=p.status==='fulfilled'?p.value:h.value;
 const rooms=publicRoomMetadata(base);
 const scored=s.status==='fulfilled'&&s.value?attachNbaScores(rooms,s.value,now):rooms;
 return {ledgerAvailable:h.status==='fulfilled',rooms:scored.map(x=>({...x,...(h.status==='fulfilled'?verifiedRoomEvidence(x,h.value.rows,now):{settlement_state:'unverified'})}))};
}
// Never infer a final from scheduled start or a scoreboard alone. A stale old match
// awaiting official ledger evidence is held read-only; does not count as settled.
export function realRoomChat(room,now=Date.now()){
 if(room.source_kind!=='legacy_public')return true;
 if(room.settlement_state==='hold')return false;
 if(room.settlement_state==='verified')return !!room.finished_at&&Date.parse(room.finished_at)+86400000>now;
 return Date.parse(room.starts_at)+24*3600000>now;
}
