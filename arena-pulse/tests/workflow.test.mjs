import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const workflow=readFileSync(new URL('../.github/workflows/nba-free-smoke.yml',import.meta.url),'utf8');
test('manual only, fixed repo, main, read-only and limited runtime',()=>{
 assert.match(workflow,/workflow_dispatch:/);assert.doesNotMatch(workflow,/\b(schedule|cron|pull_request|push):/);
 assert.match(workflow,/contents: read/);assert.match(workflow,/timeout-minutes: 3/);
 assert.match(workflow,/sas7891322\/arena-pulse/);assert.match(workflow,/refs\/heads\/main/);
 assert.match(workflow,/inputs.confirm_free == true/);
 assert.doesNotMatch(workflow,/git push|git commit|curl|npm install/);
});
