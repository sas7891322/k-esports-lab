// Node wrapper for the same exact parser and historical Git blob verification.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {baselineManifest,buildOpenFootballRows} from './openfootball-parser.mjs';
export {upstreamCommit,observedDate,baselineManifest,validateRevisionManifest,scorePair} from './openfootball-parser.mjs';
export {convertLocal} from '../public/openfootball-time.mjs';
export const gitBlobHash=buf=>createHash('sha1').update('blob '+buf.length+'\0').update(buf).digest('hex');
export function buildOpenFootballSnapshot(read=code=>readFileSync(new URL('../data/openfootball/'+code+'.1.json',import.meta.url)),revision=baselineManifest){
 return buildOpenFootballRows(code=>{const bytes=read(code);if(!Buffer.isBuffer(bytes)||gitBlobHash(bytes)!==revision.hashes[code])throw Error('SOURCE_HASH_MISMATCH '+code);return JSON.parse(bytes)},revision);
}
