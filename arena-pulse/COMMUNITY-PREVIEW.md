# ARENA PULSE community preview

Branch: arena-pulse-community-development. Original main / KEL checkout and existing analyst role untouched. Navigation uses the existing directory-only and rank views. New community routes are protected by preview scope and are not production-ready.

- One room identity per match, multiple compact article cards, visitor read/member chat, static terms reminder, read-only 24 hours after final.
- General member test auth is separate from existing analyst accounts; username + password, scrypt, hashed server sessions, same-origin POST, bounded messages and rate limits.
- No commercial pricing, automatic renewals, charge, checkout or ECPay keys. 1/3/12 calendar-month test grants; individual article test grant. Locked body only in server response after entitlement; not in public card metadata.
- No credentials configured by default. Without isolated DB env, UI is explicitly labeled local fixture only. No real users or real messages. SQL migration is intended exclusively for an isolated Neon development branch after checking free capacity; never run on original KEL or shared analyst production DB.
- Before promotion: provision/verify isolated DB role, verify actual members and concurrent chat, add authorized analyst room/article publishing (idempotent by match) and moderation, validated scoreboard final event, integrate entitlement issuance with verified existing payment contract if supported, price/terms/renewal policy, rate-limit/lifecycle cleanup, test prior orders unchanged, complete real browser role and payment-negative checks. No real payment needed for preview.
- Do not merge branch into main until all required production checks pass. No fees or service upgrades requested.

## 2026-12-31 isolated DB integration
- The original analyst project rejected schema-only branching because its legacy anonymous role disallows it. A separate Neon Free Postgres project `arena-pulse-community-db` was created without importing real data, with `community-development` expiring 2027-01-07, and role `ap_community_preview` with no administrative permissions. Seven test tables and synthetic articles were applied. Branch-scoped Vercel credentials only, no production env or payment changes.
- Added live connection readiness check and 20-second visible-room refresh; actual cross-account verification is required before production.
