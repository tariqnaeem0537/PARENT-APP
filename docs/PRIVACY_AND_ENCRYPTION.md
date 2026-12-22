# Beso — Privacy and Encryption

## Shaun's position (confirmed 2026-12-22, recorded verbatim)

> I have zero desire to read their messages and never even want to try and
> add that ability! I agree that security and privacy must be upheld for the
> child and the parent. … all I need is for the app to see how long they are
> on each of those apps, be able to cut their app and internet time as the
> parent sees fit and the key danger words are immediately notified to a
> parent. This is with the child's safety front of mind. I want to keep
> children safe, I want children to have safe access to the www and
> children's parents to have a sense of comfort that they are doing all they
> can to keep their children safe. NEVER is privacy to be compromised, all
> information is to be encrypted so that even I, the app owner, can never
> see what the users on my app are reading or where they are.

That is a design rule, not marketing. If a future feature would break it,
the feature does not get built — or Shaun approves a change to this document
first, in writing, knowing exactly what changes.

## What "monitored" means

The monitored-apps catalogue (TikTok, Messenger, Snapchat, WhatsApp,
Instagram, YouTube, Roblox, Discord, Telegram, Reddit, X, BeReal, Threads,
Chrome, Safari) is monitored for **time only**: how long the child spends
in each app, daily limits, downtime and blocking. Beso cannot and will not
read messages inside those apps. On iPhone/iPad no app can read another
app's messages, and Beso does not use iCloud-backup scraping, child Apple
ID passwords, or any other workaround. Danger-word alerts come only from
Beso's own supervised browser and search, and an alert contains only the
word, which child, the time and a broad place — never the message, never
who it was to or from. The alert prompts a conversation; it does not spy.

## Current state (honest, as of 2026-12-22)

Built and verified in code:

- Parent passwords are hashed with scrypt and a per-account salt
  (`server/auth.js`); plain passwords are never stored.
- Pairing codes are stored only as SHA-256 hashes, expire in 10 minutes,
  allow 3 attempts, and are single-use.
- Parent session tokens and child device tokens are stored only as SHA-256
  hashes.
- Alerts, arrivals, help requests and limit alerts are permanent records
  (database triggers refuse edits/deletes) and structurally cannot contain
  message text — there is no such column.
- Watch words are confidential from the child; no child endpoint returns
  them. Safe places are shown as street addresses only.
- Backups exclude password hashes, token/pairing hashes and place
  coordinates.

Not built yet — do not claim otherwise:

- **No end-to-end encryption yet.** Parent-to-child messages are stored as
  plain text in the `messages` table today.
- The local test database (PostgreSQL on Shaun's iMac) is **not encrypted
  at rest**, and the dashboard is served over plain HTTP on the home
  network. That is acceptable for local testing only — never for real
  families, and the dashboard must never be port-forwarded to the internet
  in this state.
- The `locations` table can hold raw coordinates (a trail). Safe-place
  coordinates also sit in `places` for arrival detection, though they are
  never shown on screen or included in backups.

## Production design (to build before any real family uses Beso)

1. **TLS everywhere.** App↔server traffic over HTTPS only; HSTS; no plain
   HTTP in production.
2. **Encryption at rest.** Managed database with disk/volume encryption,
   encrypted backups, keys held by the provider's KMS — plus the
   application-level encryption below, so a database leak alone does not
   expose family content.
3. **End-to-end encryption for content.** Parent↔child messages and alert
   payloads encrypted on the sending device with keys held only by the
   family's devices (e.g. X25519 key agreement + XSalsa20-Poly1305, or
   libsodium sealed boxes per device). The server stores and forwards
   ciphertext it cannot read. Consequence to design for: password reset
   cannot recover message history — say so plainly in the app.
4. **Location minimisation + encryption.** Prefer safe-place arrival
   events computed on the child's phone (geofencing on-device) over a
   continuous coordinate trail on the server. Where coordinates must sync,
   encrypt them with the family key so the server/owner sees ciphertext.
   Prune old location rows aggressively (a pruner already exists in
   `server/db.js`).
5. **Key management.** Family keys generated on the parent's device at
   setup, shared to paired child devices during pairing (the 6-digit code
   flow gains a key-exchange step), never sent to the server in plain form.
   Key rotation on device removal; account closure destroys keys, which
   crypto-shreds remaining ciphertext.
6. **Data minimisation.** Collect only what the features need: app-time
   totals (not content), arrival events (not trails), alert word/time/place
   (not messages). No advertising SDKs, no third-party analytics on child
   data, no selling data — ever.
7. **Deletion and account closure.** Parent can delete a child profile
   (history cascades) and close the account entirely; deletion propagates
   to backups within a stated window. Permanent-record triggers protect
   records from tampering while the account lives; they do not override a
   family's right to delete their data.

## What the owner can and cannot see

| | Shaun / Beso operator |
|---|---|
| What a child is reading or typing | **Never** — no such data exists |
| Messages in TikTok/Messenger/etc. | **Never** — Beso cannot access them |
| Parent↔child Beso messages | Ciphertext only (once E2E ships); plain text in today's local test build |
| Where a child is / has been | Ciphertext / arrival events only (production design); coordinates exist in today's local test database |
| Watch-word lists | Encrypted at rest; not readable by staff in production design |
| Account email, subscription status, app version, crash logs (scrubbed) | Yes — the minimum needed to run the service |
| Aggregate, de-identified usage statistics | Yes, if families are told plainly |

## Legal

- Australian Privacy Act 1988 (APPs) applies; children's information is
  sensitive in practice even where not in law. The OAIC's children's
  privacy guidance and the incoming Children's Online Privacy Code must be
  reviewed before launch.
- Apple App Store and Google Play children's/family policies (including
  Family Controls entitlement terms and Play's Families policy) constrain
  data collection further; the stricter rule wins.
- **A lawyer reviews the privacy policy and this design before launch.**
  `docs/PRIVACY_POLICY_DRAFT.md` is a draft, not legal advice.
