// A scoreboard observation is not settlement evidence; missing/stale scores never imply completion.
export function roomStatus(r,now=Date.now()){
 if(r.settlement_state==='verified')return {group:'settled',label:'已完賽 · 賽果已核定'};
 if(r.settlement_state==='hold')return {group:'pending',label:'賽果待複核'};
 if(r.finished_at||r.score_snapshot?.status==='final')return {group:'pending',label:'已完賽 · 待結算確認'};
 const start=Date.parse(r.starts_at);
 if(Number.isFinite(start)&&start>now)return {group:'active',label:'未開賽'};
 const score=r.score_snapshot,observed=Date.parse(score?.observedAt);
 if(score?.status==='live'&&Number.isFinite(observed)&&observed<=now+120000&&now-observed<=600000)return {group:'active',label:'進行中'};
 return {group:'pending',label:'賽況待確認'};
}
export function groupRooms(rooms,now=Date.now()){
 const groups={active:[],pending:[],settled:[]};
 for(const room of rooms){const state=roomStatus(room,now);groups[state.group].push({...room,roomState:state});}
 groups.active.sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at));
 for(const key of ['pending','settled'])groups[key].sort((a,b)=>Date.parse(b.starts_at)-Date.parse(a.starts_at));
 return groups;
}
