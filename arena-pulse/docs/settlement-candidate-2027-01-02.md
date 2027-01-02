# Settlement recovery candidate — 2027-01-02 (Taipei)
Base production commit: 4c0bf72119b9c341eeee424df9b11959654b2c21.
No payment changes, DB migrations, credential values or purchased services.

## Machine authentication (staged, not active)
- Vercel project k-esports-lab: AP_SETTLEMENT_CRON_TOKEN added as a Production-only Secret.
- Cloudflare arena-pulse-analyst-preview-settlement: new version b6f89ddb saved; prior 78ed9533 remains active.
- Both values were generated together; no value belongs in Git. When the release is verified, deploy candidate Vercel production with the secret and deploy exactly the saved Worker version. Verify natural 15-minute trigger, source health, 2xx, immutable ledger reads, repeat/idempotence, existing membership and public performance. Roll back to prior deployment on any regression (without changing payment configuration).
- Do not consider authentication repaired on live traffic merely because the settings are saved.

## Football
- Optional AP_FOOTBALL_SPORTSCORE_CONSENSUS=true is off by default. Only exact authorized deployment scopes accept it. The SportScore Worker result is one vote, never the sole result; an independent provider must agree on exact fixture, kickoff, score and final status.
- Existing approved official reviews remain immutable. Suspect, revised, shifted, duplicated or conflicting evidence remains held.
- Visible SportScore attribution was added to the principal site, analyst and community surfaces. Before enabling flag, verify all result-rendering surfaces, persisted RPC constraints, live evidence independence, and source terms (https://sportscore.com/developers/terms/).
- The existing football-data.org subscription is single-domain and test-only; do not copy credentials to production until domain authorization is verified. Current openfootball coverage is not sufficient to demonstrate all five leagues live; offline fixtures are not actual games.

## MLB/CPBL/LoL
- Server-only candidate bridge joins existing grade functions with validated source evidence. Candidate counts are diagnostics only, not a published prediction or performance record.
- MLB same-provider archive corroboration and CPBL historical archive checks cannot substitute for independent current final evidence. LoL requires complete series plus independent map archive and verified original kickoff. None currently has verified full production publication/ledger eligibility.
- Still required before release: verified live sources for all three, typed immutable DB publication and queue/ledger migration, permissions, free/paid publication entitlement regression, public performance and room mapping, stale/future/conflicting evidence and repeated settlement verification, real non-QA match testing. No production database writes or direct table grants performed by this candidate.
