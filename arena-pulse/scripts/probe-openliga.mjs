import {probeOpenLiga} from '../core/openliga-probe.mjs';
try{
 if(process.env.OPENLIGA_FREE_CONFIRMED!=='yes')throw Error('FREE_SOURCE_CONFIRMATION_REQUIRED');
 const packet=await probeOpenLiga();
 console.log('FOOTBALL_OPENLIGA_PROBE '+JSON.stringify(packet));
 if(packet.leagues.some(x=>x.error))process.exitCode=1;
}catch(e){console.error('FOOTBALL_OPENLIGA_STOP',/^[A-Z_]+$/.test(e.message)?e.message:'NETWORK_OR_INVALID_DATA');process.exitCode=1}
