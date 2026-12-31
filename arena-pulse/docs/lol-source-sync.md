# LoL factual scoreboard synchronization
Updated 2026-12-27 (Asia/Taipei). No additional services, subscriptions, API keys, or paid API calls.

## Sources and limits
- Trixcity documented no-key JSON endpoints: upcoming, results, league catalog. Source refreshes daily. Match facts are attributed to Trixcity/Liquipedia, CC BY-SA 3.0. Keep adapted data under that license. https://trixcity.lol/en/api and https://trixcity.lol/en/methodology
- ChainCC public per-game dataset, CC BY 4.0; read only factual match team/winner fields. https://chaincc.lol/free/data. Not an in-game feed.
- League catalog items are metadata (can be a prior season); they do not create matches. Upcoming and results endpoints are the only automated series facts. No scraping of undocumented Riot, Liquipedia, or third-party website endpoints.
- ReadyCheck and LiveGameStart links are separate, external public score screens, not automatic imported data. No iframe, runtime third-party scripts, or changes to CSP. https://rdycheck.gg/league-of-legends and https://livegamestart.com/lol
- Riot Games Open Access powered by GRID: five-minute delayed series data, betting/gambling use excluded; the project may introduce odds/analysis later, so do not create an account or connect a restricted feed. https://grid.gg/riot-open-access/
- LiveGameStart advertises approximately 15-second refresh on its own site; no redistribution grant or supported public data API verified. No native 15/30-second guarantee.
- Official event windows are announcement facts separate from completed/individual series and have no invented times.

## Automated import and retention
- Existing daily GitHub Actions stay at 19:07 Taiwan for series and 11:41 Taiwan for per-game outcomes; scheduling can be delayed by GitHub.
- The series task makes three bounded GET requests, one each to the two match endpoints and the league catalog. If just one match endpoint is unreachable, safe facts from the other may publish, while missing old records are carried forward. Both match endpoints failing or no valid match facts leaves the prior snapshot unchanged. A conflicting/duplicate identifiable row is isolated. A row that cannot be identified does not cause destructive removal.
- Keep the latest active 14-day history on the default historical screen. Preserve all previously admitted final series/maps in the same versioned source data asset (archivedFinals/archivedGames), with an all-saved-results selection. Collection starts at the initial recent-window cutoff, not years earlier. Source corrections preserve prior score or winner and their correction observation date. A missing final is never made live or deleted; same-source corrections are not described as an independent check.
- Old live scores, when an observation disappears, are kept separately with the observation time; no guessed map number, elapsed game time, or zero score. Team display order stays stable on reversed source team order; an impossible or clinched live flag is not a final. Source-date-only results remain source dates, not fabricated Taiwan match times.
- Publishing uses one file per workflow with the current Git blob SHA and JSON body file. No shell argument-size limit for growing data. No extra deployments for unchanged source facts.
- Since this site is still a test site, no indexing protection, payment settings, other sports, or other projects are changed.

## Verification
Real source retrieval on 2026-12-27: 73 future fixtures (45 LEC/28 CBLOL), 46 historical series in raw results, of which 7 in initial retained window; 25 per-game outcomes in ChainCC recent active window; 6 catalog items including one unsupported regional competition. No actual ongoing result in the source snapshot. Synthetic tests cover rolling-window preservation, source loss, corrections, quarantined duplicate identities, partial endpoint failure, live observation age, and archive selection; they do not validate an actual live-feed delivery.
