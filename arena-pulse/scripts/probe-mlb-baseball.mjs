// One GET only: no retries, no paid endpoints, no modifications to NBA.
import {normalizeMlbBatch,latestFinalWindow,assertBaseballPacket,MLB_SOURCE} from '../public/baseball-source.mjs';
const key=process.env.BALLDONTLIE_API_KEY;
if(process.env.MLB_FREE_CONFIRMED!=='yes'||!key){console.error('No authorized free MLB key; zero requests sent');process.exit(1)}
const url=new URL('https://api.balldontlie.io/mlb/v1/games');
url.searchParams.append('seasons[]','2026');url.searchParams.set('season_type','postseason');url.searchParams.set('per_page','100');
try{
 const response=await fetch(url,{headers:{Authorization:key},redirect:'error',signal:AbortSignal.timeout(25000)});
 if(!response.ok){console.error('MLB free endpoint HTTP '+response.status+'; stopped. No retries.');process.exit(1)}
 const observedAt=new Date().toISOString(),rows=normalizeMlbBatch(await response.json(),observedAt,2026),games=latestFinalWindow(rows);
 if(!games.length)throw new Error('No verified postseason finals');
 const packet=assertBaseballPacket({schema:'arena-baseball-source-v1',source:MLB_SOURCE,observedAt,games});
 console.log('MLB_FREE_PROBE count='+rows.length+'; retained='+games.length);
 console.log('MLB_PACKET '+JSON.stringify(packet));
}catch(e){console.error('MLB probe rejected: '+e.message);process.exit(1)}
