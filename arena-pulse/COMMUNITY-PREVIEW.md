# ARENA PULSE community preview

Branch: arena-pulse-community-development. Original main / KEL checkout and existing analyst role untouched. Navigation uses the existing directory-only and rank views. New community routes are protected by preview scope and are not production-ready.

- One room identity per match, multiple compact article cards, visitor read/member chat, static terms reminder, read-only 24 hours after final.
- General member test auth is separate from existing analyst accounts; username + password, scrypt, hashed server sessions, same-origin POST, bounded messages and rate limits.
- No commercial pricing, automatic renewals, charge, checkout or ECPay keys. 1/3/12 calendar-month test grants; individual article test grant. Locked body only in server response after entitlement; not in public card metadata.
- No credentials configured by default. Without isolated DB env, UI is explicitly labeled local fixture only. No real users or real messages. SQL migration is intended exclusively for an isolated Neon development branch after checking free capacity; never run on original KEL or shared analyst production DB.
- Before promotion: provision/verify isolated DB role, verify actual members and concurrent chat, add authorized analyst room/article publishing (idempotent by match) and moderation, validated scoreboard final event, integrate entitlement issuance with verified existing payment contract if supported, price/terms/renewal policy, rate-limit/lifecycle cleanup, test prior orders unchanged, complete real browser role and payment-negative checks. No real payment needed for preview.
- Do not merge branch into main until all required production checks pass. No fees or service upgrades requested.
