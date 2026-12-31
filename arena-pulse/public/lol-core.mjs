// Beta 15: local, PC-only series contract. No third-party data is enabled.
import {normalizeEvent,leagueScope,validateDate} from './contract.mjs';
import {assertSourceAllowed} from './sources.mjs';
export const lolRegions=Object.freeze([...leagueScope.lol]);
export const lolFormats=Object.freeze([1,3,5]);
export function normalizeLolSeries(row){
 if(!row||row.sport!=='lol'||row.source!=='demo'||row.demo!==true)throw Error('LOL_SOURCE_NOT_APPROVED');
 assertSourceAllowed(row.source,'demo');
 if(!lolFormats.includes(row.bestOf))throw Error('INVALID_SERIES_FORMAT');
 const target=(row.bestOf+1)/2;
 if(row.status==='scheduled'&&(row.homeScore!==null||row.awayScore!==null))throw Error('SCHEDULED_SCORE');
 const series=normalizeEvent({...row,stage:'BO'+row.bestOf});
 const a=series.homeScore,b=series.awayScore;
 if((a===null)!==(b===null))throw Error('INCOMPLETE_SERIES_SCORE');
 if(a!==null&&(a>target||b>target||(a===target&&b===target)))throw Error('INVALID_SERIES_SCORE');
 if(series.status==='final'&&(a===null||Math.max(a,b)!==target))throw Error('INCOMPLETE_FINAL_SERIES');
 if(series.status==='live'&&(a===null||Math.max(a,b)>=target))throw Error('INVALID_LIVE_SERIES');
 return Object.freeze({...series,bestOf:row.bestOf,winsNeeded:target,scoreUnit:'games'});
}
const samples=[
 ['LCK','16:00','曜星','深淵',3,'final',2,1],
 ['LPL','17:00','流光','極夜',3,'live',1,0],
 ['LEC','18:00','晨光','暮影',1,'scheduled',null,null],
 ['LCS','19:00','星港','山谷',3,'scheduled',null,null],
 ['LCP','19:30','海風','山脈',3,'scheduled',null,null],
 ['PCS','20:00','白塔','青峰',3,'scheduled',null,null],
 ['國際賽','21:00','北極光','天穹',5,'scheduled',null,null]
];
export function lolDemoSeries(date){
 validateDate(date);
 return samples.map(([league,time,home,away,bestOf,status,homeScore,awayScore],i)=>normalizeLolSeries({
 sport:'lol',source:'demo',demo:true,externalId:'lol-'+(i+1),league,home,away,homeId:'lol-demo-a-'+i,awayId:'lol-demo-b-'+i,
 startAt:date+'T'+time+':00+08:00',updatedAt:date+'T23:59:00+08:00',status,homeScore,awayScore,bestOf
 }));
}
export function selectLolRegion(matches,region='all'){
 if(region!=='all'&&!lolRegions.includes(region))throw Error('INVALID_LOL_REGION');
 return matches.filter(m=>m.sport==='lol'&&(region==='all'||m.league===region));
}
export function lolRegionCounts(matches){return Object.fromEntries(['all',...lolRegions].map(r=>[r,selectLolRegion(matches,r).length]));}
