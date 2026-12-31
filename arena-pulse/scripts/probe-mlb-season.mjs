// One authenticated read of the documented MLB Free Games endpoint.
// This does not publish, update the live Worker or retry.
import {normalizeMlbGame} from '../public/baseball-source.mjs';
import {mlbFutureMonths} from '../public/baseball-live-core.mjs';
import {boundedJson} from '../public/nba-feed-core.mjs';
const key=process.env.BALLDONTLIE_API_KEY;
if(process.env.MLB_FREE_CONFIRMED!=='yes'||!key){console.error('MLB free credential unavailable; zero requests');process.exit(1)}
const season=Number(mlbFutureMonths()[0].slice(0,4)),url=new URL('https://api.balldontlie.io/mlb/v1/games');
url.searchParams.append('seasons[]',String(season));url.searchParams.set('season_type','regular');url.searchParams.set('per_page','100');
try{
 const r=await fetch(url,{headers:{Authorization:key},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok){console.error('MLB_SEASON_SOURCE_HTTP_'+r.status);process.exit(1)}
 const p=await boundedJson(r,2000000),observedAt=new Date().toISOString();
 if(!Array.isArray(p.data)||p.data.length>100||!p.meta||typeof p.meta!=='object')throw Error('invalid source envelope');
 let rejected=0;const valid=[];
 for(const row of p.data){try{const g=normalizeMlbGame(row,observedAt);if(g.season!==season||g.type!=='regular')throw Error('season mismatch');valid.push(g)}catch{rejected++}}
 const dates=valid.map(g=>g.date).sort();
 console.log('MLB_SEASON_FREE_PROBE '+JSON.stringify({season,observedAt,returned:p.data.length,valid:valid.length,rejected,hasNext:!!p.meta.next_cursor,first:dates[0]??null,last:dates.at(-1)??null}));
}catch{console.error('MLB_SEASON_SOURCE_VALIDATION_OR_NETWORK');process.exit(1)}
