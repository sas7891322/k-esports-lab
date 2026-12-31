# Beta 4 — manual free data verification (preparation)
- The existing GitHub account's Actions included usage and US$0 extra-spend cap were inspected; the cap was not changed. No cron or automatic trigger, new plan, production payment/data, or public API endpoint.
- Repository-only encrypted Actions secret: BALLDONTLIE_API_KEY. Never place in Git history, any front-end file or logs. If clipboard transfer fails, owner should copy directly from provider account into repository Settings > Secrets and variables > Actions.
- Workflow: NBA Free - manual data validation. Inputs: Taiwan date (YYYY-MM-DD), explicit Free confirmation. Only main of sas7891322/arena-pulse; read-only token, no concurrent run, three-minute timeout; standard Linux runner. Do not re-run within 60 seconds of prior provider request and do not run if other clients share account limits. The sync script performs at most four API requests; any auth/rate error stops. This is not a scheduled service.
- Runs offline tests, then authenticates only for the existing guarded NBA games pull; a successful candidate is reported in private Actions logs without credentials. No snapshot is committed automatically. No Vercel live data until cross-check and approval.
- 30 team Traditional Chinese editorial dictionary and unknown-name fallback tested locally; not yet verified against actual provider Teams response. Real NBA games and provider latency still unverified.

## First live smoke test — 2026-12-24
- Repository secret present; manual read-only workflow #1: https://github.com/sas7891322/arena-pulse/actions/runs/51591637048.
- Offline tests 26/26 succeeded. Real request reached successful JSON parsing but stopped on INCOMPLETE_PAGINATION; no candidate saved or published.
- Fix: recognize omitted next_cursor on short terminal pages only when valid per_page metadata is present; still reject missing metadata, malformed/full ambiguous pages, cursor loops and rate errors. Re-test within existing free allocation after cooldown.
