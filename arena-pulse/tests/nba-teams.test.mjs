import test from 'node:test';import assert from 'node:assert/strict';
import {nbaTeams,nbaTeamName} from '../public/nba-teams.mjs';
test('30 unique editorial NBA team names and abbreviations',()=>{assert.equal(nbaTeams.length,30);for(const field of ['abbreviation','english','zhTW'])assert.equal(new Set(nbaTeams.map(t=>t[field])).size,30)});
test('localizes exact names without guessing unknown or demo team identities',()=>{assert.equal(nbaTeamName('Los Angeles Lakers'),'洛杉磯湖人');assert.equal(nbaTeamName('LA Clippers'),'洛杉磯快艇');assert.equal(nbaTeamName('海港雷霆'),'海港雷霆');assert.equal(nbaTeamName('Unknown Team'),'Unknown Team')});
