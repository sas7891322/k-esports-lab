import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedRoomEvidence,collectRooms,realRoomChat,HISTORY_FEED} from '../server/community-real-rooms.mjs';
const start='2026-12-31T00:00:00Z',end='2026-12-31T03:00:00Z',now=Date.parse('2026-12-31T03:30:00Z');
const row={visible:true,sport:'NBA',analystId:'a',match:{id:'bdl-nba:1',home:'H',away:'A',startAt:start,status:'final'},ledgerSequence:1,recordedAt:end,settlement:{state:'settled',source:'verified-ledger'},finalScore:[100,90],body:'private not imported'};
const room={id:'NBA:bdl-nba:1',sport:'NBA',home:'H',away:'A',starts_at:start,source_kind:'legacy_public'};
test('only exact durable verified result can settle, conflicting results held',()=>{
 assert.equal(verifiedRoomEvidence(room,[row],now).settlement_state,'verified');
 assert.equal(verifiedRoomEvidence(room,[{...row,ledgerSequence:0}],now).settlement_state,'unverified');
 assert.equal(verifiedRoomEvidence(room,[row,{...row,finalScore:[99,90]}],now).settlement_state,'hold');
 assert.equal(verifiedRoomEvidence(room,[{...row,match:{...row.match,away:'wrong'}}],now).settlement_state,'hold');
 assert.equal(verifiedRoomEvidence(room,[{...row,recordedAt:'2027-01-01T00:00:00Z'}],now).settlement_state,'hold');
});
test('chat closes safely on verified ledger time or holds stale unverified match, no invented final',()=>{
 assert(realRoomChat({...room,settlement_state:'verified',finished_at:end},now));
 assert(!realRoomChat({...room,settlement_state:'verified',finished_at:end},now+86400000));
 assert(!realRoomChat({...room,settlement_state:'hold'},now));
 assert(!realRoomChat({...room,settlement_state:'unverified'},now+86400000));
});
test('source outage preserves metadata but cannot invent settlement',async()=>{
 const batch=await collectRooms({now,fetcher:async url=>url===HISTORY_FEED?new Response(null,{status:503}):Response.json({available:true,rows:[row]})});
 assert.equal(batch.ledgerAvailable,false);assert.equal(batch.rooms[0].settlement_state,'unverified');assert(!JSON.stringify(batch).includes('private not imported'));
});
