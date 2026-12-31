// Read existing public worker snapshots once, never initiate calls to BALLDONTLIE.
import {mlbSeasonMonths,readMlbSeason,mlbSeasonCoverage} from '../public/mlb-season-view.mjs';
import {withMlbAnnouncements,mlbTimePending} from '../public/mlb-announced.mjs';
import {mergeMlbRows} from '../public/baseball-live-core.mjs';
const months=mlbSeasonMonths(),results=await readMlbSeason(months);let rows=[];
for(const {packet} of results.values())if(packet)rows=mergeMlbRows(rows,packet.games).rows;
const stats=mlbSeasonCoverage(months,results,withMlbAnnouncements(rows),mlbTimePending(rows));
console.log(JSON.stringify({season:months[0]?.slice(0,4),checkedAt:new Date().toISOString(),sourceRows:stats.reduce((n,r)=>n+r.confirmed,0),announcedRows:stats.reduce((n,r)=>n+r.announced,0),timePending:stats.reduce((n,r)=>n+r.unknown,0),months:stats}));
