// Private workflow report: no secret access, no publishing, no commits/deployment.
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {validateSnapshot} from '../public/snapshot.mjs';
import {nbaTeamName} from '../public/nba-teams.mjs';
const raw=await readFile('.nba-candidate.json');
const snapshot=validateSnapshot(JSON.parse(raw));
if(!snapshot)throw new Error('No successful snapshot');
console.log(JSON.stringify({
 sha256:createHash('sha256').update(raw).digest('hex'),
 date:snapshot.date,
 source:snapshot.source,
 syncedAt:snapshot.syncedAt,
 total:snapshot.events.length,
 candidate:snapshot,
 games:snapshot.events.map(e=>({id:e.externalId,startAt:e.startAt,home:nbaTeamName(e.home),away:nbaTeamName(e.away),homeScore:e.homeScore,awayScore:e.awayScore,status:e.status}))
},null,2));
