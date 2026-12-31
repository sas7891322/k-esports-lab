// Immutable Beta 8 pregame fixture for offline editorial tests. Never published.
import {readFileSync} from 'node:fs';
import {validateHistory} from '../../public/nba-archive.mjs';
export const editorialSchedule=validateHistory([JSON.parse(readFileSync(new URL('./beta8-nba-schedule.json',import.meta.url),'utf8'))])[0].events;
