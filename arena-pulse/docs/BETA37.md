# Beta 37 — 2026-12-26 Asia/Taipei
## Scope
ARENA PULSE private independent repository only. OpenFootball 2026/27 fixed snapshot candidate preview; no publication into main demo schedule, no existing NBA changes, no settlement, no charges, no recurring jobs, no credentials.
## Provenance and integrity
OpenFootball/football.json commit d2e7f3a19cc33c927bc094a6206e6251475cfa20 (2026-12-22), fetched 2026-12-26. Five original source files in data/openfootball; Git blob SHA-1 verified byte-for-byte. License from pinned LICENSE.md is CC0 1.0; source README says JSON daily builds but upstream files do not guarantee daily updates. No real-time SLA. Upstream links are in preview. Source's fixtures/results not independently verified against official league sources. Source times are local-wall-clock assumptions (Europe/London, Madrid, Berlin, Rome, Paris); IANA DST conversion to Taiwan is provisional and unknown time/ambiguous timestamp remains null. Date-only rows show source-local date, not invented Taipei date. The source contains 492 past-date records without any score (not necessarily overdue in official schedule).
| League | Clubs | Records | Time supplied/conversion | Missing time | Source scores | Prior dates without score |
|---|---:|---:|---:|---:|---:|---:|
| EPL | 20 | 380 | 380 | 0 | 50 | 110 |
| La Liga | 20 | 380 | 90 | 290 | 69 | 101 |
| Bundesliga | 18 | 306 | 108 | 198 | 36 | 90 |
| Serie A | 20 | 380 | 120 | 260 | 50 | 110 |
| Ligue 1 | 18 | 306 | 114 | 192 | 45 | 81 |
| Total | 96 | 1752 | 812 | 940 | 250 | 492 |

96 raw aliases manually mapped to existing 2026/27 directory, one-to-one exact league match. 1752 unique directed pairs; no provider IDs, stable internal ID derives from season/league/team pair. Source result is NOT independently verified final. Separate preview page shows official-source images already permitted for testing (image rights remain outstanding). No new CSP hosts. No live provider flag or permissions changed. Tests reproduce generated candidate from pinned files and validate hash, coverage, time/score missingness, DST, filtering, settlement isolation and safety. Beta 38 should cross-check a limited date window against official league fixtures/results and inspect a newer CC0 commit; no main schedule promotion until data confidence and authorizations reviewed.
