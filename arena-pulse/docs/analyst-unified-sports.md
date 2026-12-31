# Four-sport shared analyst preparation — 2026-12-30 (Taipei)

- NBA / football retain the existing actual direct-publish, independent result
  checks, durable settlement ledger and public performance paths.
- Baseball is one sport category with MLB and CPBL league keys. MLB and CPBL
  share the winner / run line / total / team total rules. LoL has its own
  BO1/3/5 series winner, handicap, map total, exact series score and map winner.
- All five league/sport keys use the same authenticated catalog, save, list,
  edit, review view, owner/version checks and account permissions.
- Existing reviewed NBA and football publication ranges stay intact; the
  other sports have a draft-only safety gate, also enforced by the database.
  MLB opening-week announcements with 41 actual start times can be drafted;
  6 MLB dates without an unambiguous Taiwan kickoff are excluded. 8 CPBL
  announced dates can be drafted with a literal null kickoff and no planned
  publication time. 73 LoL future fixtures have a genuine saved provider ID
  and BO; source is the saved schedule, not a live verification claim.
- Drafts are not public articles. No historical backfill, synthetic kickoff,
  fabricated results, change in original odds, public performance entry or
  new data access is performed. The existing 15-minute worker still checks
  source health; the MLB/CPBL same-provider archival matches and LoL map
  archive do NOT automatically authorize ledger entries or release a draft.
- Before these extended sports can be publicly enabled, a stable current
  provider ID/kickoff (including CPBL) and independent, complete final-result
  authority including actual LoL maps are required. Extend and test both
  server and database publication/settlement contracts together; never simply
  remove the guard or promote announcement drafts.
- Migration verified in Neon project arena-pulse-analyst-preview, separate
  from KEL production: constraint validated; before/after publication = 6,
  settlement = 6, request = 16. No new paid provider, cron, payment change
  or production deployment.
