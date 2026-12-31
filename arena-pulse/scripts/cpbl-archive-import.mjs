// Import only completed, decisive line scores from an explicitly licensed release.
// The Python archive reader verifies asset checksums and selects the latest 14 active days plus already saved IDs.
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {normalizeCpblFinal,assertCpblPacket,CPBL_SOURCE} from '../public/baseball-cpbl-source.mjs';
import {mergeBaseballScore} from '../public/baseball-source.mjs';
const releaseYear=tag=>Number(/^v\d+\.\d+\.\d+-(20\d{2})$/.exec(tag)?.[1]);
export function mergeCpblArchive(previous,raw){
 assertCpblPacket(previous);
 if(!raw||raw.source!==CPBL_SOURCE||!Number.isSafeInteger(releaseYear(raw.release))||releaseYear(raw.release)<releaseYear(previous.release)||!Array.isArray(raw.raw)||raw.raw.length>500)throw Error('Invalid CPBL release archive');
 if(raw.archiveFingerprint!=null&&!/^[0-9a-f]{64}$/.test(raw.archiveFingerprint)||previous.archiveFingerprint&&!raw.archiveFingerprint)throw Error('Invalid CPBL asset fingerprint');
 const rows=new Map(previous.games.map(g=>[g.id,g])),ids=new Set();let rejected=0,seen=0;
 for(const r of raw.raw){
  let next;try{next=normalizeCpblFinal(r,raw.observedAt)}catch{rejected++;continue}
  if(next.season!==releaseYear(raw.release)||ids.has(next.id))throw Error('Wrong season or duplicate CPBL archive row');
  ids.add(next.id);seen++;
  rows.set(next.id,mergeBaseballScore(rows.get(next.id),next));
 }
 if(raw.raw.length&&!seen)throw Error('No valid completed scores in release');
 const games=[...rows.values()].sort((a,b)=>a.startAt.localeCompare(b.startAt)||a.id.localeCompare(b.id));
 const packet=assertCpblPacket({schema:previous.schema,source:CPBL_SOURCE,release:raw.release,observedAt:raw.observedAt,games,...(raw.archiveFingerprint?{archiveFingerprint:raw.archiveFingerprint}:{}),...(rejected?{rejected}:{} )});
 const unchanged=raw.release===previous.release&&raw.archiveFingerprint===previous.archiveFingerprint&&(previous.rejected??0)===rejected&&JSON.stringify(games)===JSON.stringify(previous.games);
 return unchanged?previous:packet;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const [input,output]=process.argv.slice(2);if(!input||!output)throw Error('Expected input/output');
 const raw=JSON.parse(readFileSync(input,'utf8')),old=JSON.parse(readFileSync(output,'utf8').split('export const cpblSourcePacket=')[1].trim().replace(/;$/,''));
 const p=mergeCpblArchive(old,raw);
 if(p===old)console.log('CPBL verified scores unchanged:',p.games.length);
 else{const tmp=output+'.tmp';writeFileSync(tmp,'// Rebas open archive (ODC-By 1.0); latest 14-day active window plus previously saved finals.\nexport const cpblSourcePacket='+JSON.stringify(p,null,2)+';\n');renameSync(tmp,output);console.log('CPBL archived final rows:',p.games.length,'rejected',p.rejected??0)}
}
