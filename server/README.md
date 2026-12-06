# Local backend — Connected, Not Consumed

A real backend API + parent dashboard that runs on Shaun's Mac with **no
cloud account and no credentials to create**. Express + SQLite
(`server/data/connected-not-consumed.db`, git-ignored).

> **Local only.** This is for building and testing at home. The
> recommended production path is still **Supabase in the Sydney region**
> — see `../src/backend/README.md`. The Postgres schema in
> `../src/backend/schema.sql` is unchanged and is the Supabase version.

## Node version — read this first (Monterey / 2015 iMac)

**You need Node 20.** Not the latest Node, and not Node 22.

- The latest Node (24/26) and Node 22.23.5 both crash on startup on
  macOS Monterey 12.7.6 with `Symbol not found:
  (__ZNSt3__122__libcpp_verbose_abortEPKcz)` / `Abort trap: 6` — those
  binaries were built against a newer C++ library than Monterey has.
- This backend was rebuilt (2026-12-06) to use **sql.js** — SQLite
  compiled to WebAssembly, pure JavaScript, no native add-ons and no
  `node:sqlite` (which needed Node 22+) — so it runs on **Node 20**.
- Install **Node v20.20.2** for Intel Macs from the official archive:
  https://nodejs.org/en/download/archive/v20.20.2
  — on that page, download the **macOS x64 `.pkg`** installer and run
  it. It replaces the broken newer Node in `/usr/local/bin/node`.
- Check it with `node -v` — it must say `v20.20.2` (or another v20.x).
  If it still says v24/v26/v22, the new install did not replace the old
  one — close and reopen Terminal and check again.
- Minimum Node for this backend is **20** (`"engines": { "node": ">=20" }`
  in `package.json`). Node 20 is end-of-life upstream, so this local
  backend is for home testing only — the production Supabase move is
  still the right path for real families.

## Run it (verified 2026-12-06 under Node 20.20.2 — see "Verified" below)

```bash
cd connected-not-consumed-app/server
npm install        # Express + sql.js (pure JS/WASM — nothing to compile)
npm start          # http://127.0.0.1:3000/  — dashboard + API
```

- Port: `3000` by default. Change with `PORT=4000 npm start`.
- Host: binds `127.0.0.1` by default (this Mac only). For a real phone on
  the same home Wi-Fi, set `HOST=0.0.0.0` in `server/.env` — trusted
  home network only — and point the app at the Mac's LAN address
  (see `.env.example`).
- Database file: `server/data/connected-not-consumed.db`. Delete it to
  start over; demo data is re-seeded on the next start.
- Stop with Ctrl-C.

## Dashboard

Open http://localhost:3000/ in a browser. It is plain HTML/CSS/JS
(`server/public/`, no build step) and talks to the real API — no fake
data. It has: sign-in / sign-up, family dashboard with child cards,
child detail (today's usage, controls, location & safe places), alerts,
watch-words manager, and pairing-code generation.

Demo login (demo only — delete this account before any real use):

- Email: `demo@connectednotconsumed.app`
- Password: `demo1234`

The demo family has Mia (12, iPhone, paired) and Jack (10, iPad, not
paired yet), the 43 default watch words, demo usage, places and 4 demo
alerts — the same demo data as the tap-through prototype.

## API

Base: `http://localhost:3000/api` — JSON everywhere, Bearer token auth
for parent routes. Full endpoint list:

| Method & path | What it does |
|---|---|
| `GET /api/health` | Health check |
| `POST /api/auth/signup` | Parent account + family + 43 default watch words |
| `POST /api/auth/login` | Returns a 30-day bearer token |
| `POST /api/auth/logout` · `GET /api/auth/me` | End session / who am I |
| `GET /api/families` · `PATCH /api/families/:id` | List / rename family |
| `GET /api/children` · `POST /api/children` | List / add a child (age 4–17) |
| `GET /api/children/:id` | Child + today's usage, latest location, unacknowledged alerts |
| `PATCH /api/children/:id` | Name, age, device, daily limit, internet on/off, downtime |
| `DELETE /api/children/:id` | Remove a child (and their data) |
| `GET /api/children/:id/rules` · `POST …/rules` | Per-app rules |
| `PATCH /api/rules/:id` · `DELETE /api/rules/:id` | Change / delete a rule |
| `POST /api/alerts` | Create an alert (parent token or child device token) |
| `GET /api/alerts` | List alerts (`?childId=&acknowledged=&tier=`) |
| `POST /api/alerts/:id/acknowledge` | Acknowledge an alert |
| `GET /api/watch-words` · `GET /api/watch-words/groups` | List words / groups |
| `POST /api/watch-words` | Add a custom word (duplicates rejected) |
| `PATCH /api/watch-words/:id` | Enable / disable a word |
| `DELETE /api/watch-words/:id` | Remove any word, including defaults |
| `POST /api/watch-words/restore-defaults` | Restore missing defaults (optionally one group) |
| `GET /api/children/:id/places` · `POST …/places` · `DELETE /api/places/:id` | Safe places |
| `POST /api/children/:id/locations` | Report a location (parent or device token) |
| `GET /api/children/:id/location/latest` · `GET …/locations?days=1` | Latest / history |
| `GET /api/children/:id/usage` · `GET …/usage/week` | Today's usage / 7-day totals |
| `POST /api/children/:id/usage` | Report app usage (parent or device token) |
| `POST /api/children/:id/pairing/generate` | New 6-digit code (returned once) |
| `POST /api/pairing/verify` | Child enters the code — no parent token needed |

## Privacy — enforced in code

- Alerts store **only** `{ word, childId, time, broadPlace, tier, groupId }`.
  `POST /api/alerts` rejects any body containing `messageText`, `message`,
  `content`, `text`, `body`, `sender`, `recipient`, `to`, `from`,
  `conversation`, `chat`, `screenshot`, `photo`, `image` or `url` with a
  400 error. There is no such column in the database — see `db.js` and
  `../src/lib/privacy.ts`.
- Pairing codes: the server generates a 6-digit code and stores **only its
  SHA-256 hash**. 10-minute expiry, 3 attempts, single-use. A verified
  code marks the child paired and returns a device token, scoped to that
  one child, for reporting its own usage / locations / alerts.
- Passwords: scrypt-hashed with a per-account salt. Bearer tokens are
  stored only as SHA-256 hashes and expire after 30 days.
- Locations are kept for **30 days only** — older rows are deleted when
  locations are written or read.
- A parent can only see their own family: every family-scoped query is
  checked against the signed-in parent.

## Internet blocking — honest wording

The dashboard and API say: **“Parent can block browsing and set
downtime remotely.”** That is a rule stored on this server; the child's
phone enforces it on itself (Screen Time on iPhone/iPad,
UsageStats/Accessibility/VPN on Android). There is **no system-wide
internet kill switch** from a third-party app, and this backend does not
claim one.

## Verified (2026-12-06, under Node v20.20.2 — NOT the system Node 24)

Run with a Node 20 binary downloaded to /tmp (v20.20.2, Linux x64 —
the Mac equivalent is the v20.20.2 macOS x64 .pkg above), from a clean
database directory, `DB_DIR=/tmp/cnc-test PORT=3100 node server.js`:

```bash
npm install
npm start
curl http://127.0.0.1:3000/api/health
```

Results (all passed):

- `GET /api/health` → `{"ok":true,"service":"connected-not-consumed",...}`
- Demo login (`POST /api/auth/login`, demo@connectednotconsumed.app) → token issued, family returned
- `GET /api/children` → Mia and Jack (seeded demo children)
- `GET /api/children/:id` (Mia) → 145 min today across 6 apps, latest location, 1 unacknowledged alert
- `GET /api/alerts` → 4 seeded demo alerts, notification-only fields only
- `GET /api/watch-words` → 43 default watch words in 6 groups
- `GET /api/children/:id/usage/week` → 2 days of totals; `GET …/places` → Mia's 3 safe places
- `POST /api/children/:id/pairing/generate` → 6-digit code returned once, with 10-minute expiry
- `POST /api/pairing/verify` with a wrong code → 400, attempt counted; with the right code → child marked paired, device token returned; reusing the same code → 400
- `POST /api/alerts` with a `messageText` field → 400, rejected by the privacy guard, nothing stored
- `POST /api/auth/signup` → 201, new family created with the 43 default watch words
- Dashboard at http://localhost:3000/ → 200, and `app.js` / `styles.css` → 200
- Persistence: after pairing Jack and adding a custom watch word, the server was stopped and restarted on the same database — Jack stayed paired and the custom word was still there (44 words)
- Old database files: a SQLite file created by the old `node:sqlite` version was loaded by the new sql.js code with no re-seeding — its parent login worked and its child was listed. (Shaun starts fresh, so this is a bonus, not a requirement.)
- The previous build's verified results under Node 24 are superseded by the Node 20 run above.

## Files

| File | What it is |
|---|---|
| `server.js` | Express app — all routes, auth, privacy guard |
| `db.js` | SQLite setup + schema (mirrors `src/backend/schema.sql`), via sql.js (pure-JS/WASM, Node 20) — the DB is loaded from disk on start and written back after every write |
| `seed.js` | Demo family, Mia/Jack, 43 default watch words, demo usage/places/alerts |
| `auth.js` | scrypt passwords, bearer sessions, child device tokens |
| `public/index.html` · `public/app.js` · `public/styles.css` | Parent dashboard (no build step) |
| `package.json` | Express + sql.js — no native add-ons, no `node:sqlite`; Node >= 20 |

## What this does NOT do yet

- No push notifications (APNs/FCM) — alerts are visible in the dashboard
  and via the API; push is a production (Supabase) task.
- No Realtime sync — the dashboard and app poll the API; the mobile app
  should re-fetch after a rule change.
- No iOS Screen Time / Android enforcement — those native modules are
  still stubs in `src/native/`. This backend stores the rules; the phone
  enforces them once the native work is built.
- No production hosting, backups, or RLS — those come with the Supabase
  (Sydney) move. Do not put real families' data on this local server
  outside the home.
