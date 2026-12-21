# Local backend — Beso

A real backend API + parent dashboard that runs on Shaun's Mac with **no
cloud account and no credentials to create**. Express + **PostgreSQL**
(open source), running on the same computer.

Shaun asked for this on 2026-12-20: information saved in a database he
can retrieve at any time, with records that are **not changeable**.
So:

- Everything lives in a PostgreSQL database (default name
  `parent-app-db`), created automatically on first start. Stop the
  server, restart it next week — the data is all still there.
- **Alert and arrival records are permanent.** Once written they cannot
  be edited or deleted — not from the dashboard, not from the API, and
  not even directly in the database (triggers in `schema.sql` refuse).
  Acknowledging an alert writes a separate acknowledgement record; the
  alert itself never changes. The exceptions are the paths that
  replace or remove a whole family, child or place (restoring a
  backup, deleting a child profile or a safe place) — see
  "Permanent records" below.
- The old SQLite file (`server/data/connected-not-consumed.db`) is no
  longer used by the server and is left untouched. The old version
  never had a backup-download button, so to bring an old family
  across use the migration steps below ("Moving your existing data
  from the old version") — they work after pulling this version, and
  the old file itself is only read, never changed.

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
- This backend uses **pg** (node-postgres) — a pure-JavaScript
  PostgreSQL driver, no native add-ons to compile — so it runs on
  **Node 20**.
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

## PostgreSQL on this iMac (Monterey 12.7.6, Intel) — the easy way: DBngin

Shaun chose PostgreSQL on 2026-12-21. Current downloads from Oracle
and others target newer macOS versions, so the simple verified route
on Monterey is **DBngin** (free, no Pro version or trial): it supports
Intel Macs from macOS 10.13 up and runs a local PostgreSQL server
with one click.

1. Download DBngin from https://dbngin.com/download and drag it into
   **Applications**.
2. Open DBngin and create a new server: choose **PostgreSQL**, port
   **5432**, then start it. (Leave it running while you use Beso;
   stop it when you are done.)
3. Tell Beso how to sign in. Copy `.env.example` to `.env` in this
   `server/` folder and set:
   ```
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=
   DB_NAME=parent-app-db
   ```
   (DBngin's defaults are user `postgres` with a blank password.)
   A single connection string works instead:
   `DATABASE_URL=postgresql://postgres@127.0.0.1:5432/parent-app-db`
   — if `DB_NAME` is also set, it wins for the database name.
4. Start Beso as below. It creates the `parent-app-db` database and
   all its tables itself — if you already created that database in
   DBngin, it is used as-is. You do not need to create anything by
   hand.

If PostgreSQL is not running or the password is wrong, Beso stops
with a plain-English message saying what to check — no stack trace.

## Run it

```bash
cd connected-not-consumed-app/server
npm install        # Express + pg + sql.js (pure JS — nothing to compile)
npm start          # http://127.0.0.1:3000/  — dashboard + API
```

- PostgreSQL must be running first (DBngin → Start). Settings live
  in `server/.env` (see `.env.example`); environment variables
  override it.
- Port: `3000` by default. Change with `PORT=4000 npm start`.
- Host: binds `127.0.0.1` by default (this Mac only). For a real phone
  on the same home Wi-Fi, set `HOST=0.0.0.0` in `server/.env` — trusted
  home network only — and point the app at the Mac's LAN address.
- Database: `parent-app-db` by default (`DB_NAME` in `.env`). To
  start over, stop Beso, delete the `parent-app-db` database in
  DBngin, and start again — demo data is re-seeded on the next
  start. **Careful:** deleting the database deletes the permanent
  alert/arrival history too. Download a backup first if it matters.
- Stop with Ctrl-C. Your data stays in PostgreSQL.

## Moving your existing data from the old version

If you used the old version of Beso (the one that kept its data in a
file, `server/data/connected-not-consumed.db`), this moves everything
— your account, children, safe places, watch words, alerts, arrivals,
messages and usage — into PostgreSQL. You only do this once. The
old file
is only read, never changed, so keep it as a backup until you are
happy everything arrived.

1. Install **DBngin** as above, create a PostgreSQL server on port
   5432 and start it.
2. Get the new code: `cd PARENT-APP && git pull`
3. Create `server/.env` from `.env.example` with DBngin's settings:
   ```
   DB_HOST=127.0.0.1
   DB_PORT=5432
   DB_USER=postgres
   DB_PASSWORD=
   DB_NAME=parent-app-db
   ```
4. Install and migrate:
   ```bash
   cd server
   npm install
   node migrate-sqlite-to-postgres.js
   ```
   It prints a summary of what was copied. If the PostgreSQL
   database already contains real data it refuses to run, so it
   cannot overwrite anything by accident.
5. Start Beso: `npm start`, then sign in with your **existing email
   and password** — your account was copied across (old sign-in
   sessions were not, so everyone signs in fresh).

Children come across **unpaired** (pairing codes are never copied),
so pair each child's phone again from the dashboard afterwards.

One dependency note: `sql.js` is in `package.json` solely so this
one-time migration can read the old database file. Once you have
migrated, it can be removed (`npm uninstall sql.js`) — Beso itself
does not use it.

## Dashboard

Open http://localhost:3000/ in a browser. It is plain HTML/CSS/JS
(`server/public/`, no build step) and talks to the real API — no fake
data. It has: sign-in / sign-up, family dashboard with child cards,
child detail (today's usage, controls, messages, location & safe
places), alerts and arrivals, watch-words manager, pairing-code
generation, and one-tap backup download / restore.

Alert and arrival records have **no delete button** — they are
permanent. Acknowledge an alert to clear it from the badge; the
record stays in the history.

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
| `GET /api/backup` | Download the whole family as a JSON backup |
| `POST /api/backup/restore` | Restore a backup (replaces the family, one transaction) |
| `GET /api/children` · `POST /api/children` | List / add a child (age 4–17) |
| `GET /api/children/:id` | Child + today's usage, latest arrival, unacknowledged alerts |
| `PATCH /api/children/:id` | Name, age, device, daily limit, internet on/off, downtime |
| `DELETE /api/children/:id` | Remove a child (and their data) |
| `GET /api/children/:id/rules` · `POST …/rules` | Per-app rules |
| `PATCH /api/rules/:id` · `DELETE /api/rules/:id` | Change / delete a rule |
| `POST /api/alerts` | Create an alert (parent token or child device token) |
| `GET /api/alerts` | List alerts (`?childId=&acknowledged=&tier=`) |
| `POST /api/alerts/:id/acknowledge` | Acknowledge an alert (record itself never changes) |
| `DELETE /api/alerts/:id` | Always refused (403) — alert records are permanent |
| `POST /api/children/:id/messages` · `GET …/messages` | Parent-to-child messages |
| `GET /api/child/messages` | Child's phone fetches messages (marks delivered) |
| `POST /api/children/:id/messages/:mid/read` | Child tapped "Got it" |
| `GET /api/watch-words` · `GET /api/watch-words/groups` | List words / groups |
| `POST /api/watch-words` | Add a custom word (duplicates rejected) |
| `PATCH /api/watch-words/:id` | Edit / enable / disable a word |
| `DELETE /api/watch-words/:id` | Remove any word, including defaults |
| `POST /api/watch-words/restore-defaults` | Restore missing defaults (optionally one group) |
| `GET /api/children/:id/places` · `POST …/places` | Safe places (street addresses only) |
| `PATCH /api/places/:id` · `DELETE /api/places/:id` | Edit / remove a safe place |
| `GET /api/child/places` | Child can see safe places (read-only) |
| `GET /api/arrivals` | Arrival notices |
| `DELETE /api/arrivals/:id` | Always refused (403) — arrival records are permanent |
| `POST /api/children/:id/places/:pid/test-arrival` | Dashboard test button |
| `POST /api/children/:id/locations` | Report a location (parent or device token) |
| `GET /api/children/:id/location/latest` · `GET …/locations?days=1` | Latest / history |
| `GET /api/children/:id/usage` · `GET …/usage/week` | Today's usage / 7-day totals |
| `POST /api/children/:id/usage` | Report app usage (parent or device token) |
| `POST /api/children/:id/usage/remove` · `…/usage/limit` · `…/usage/reset-limits` | Today-list edits |
| `POST /api/children/:id/app-order` | Save the parent's app-list order |
| `POST /api/children/:id/pairing/generate` | New 6-digit code (returned once) |
| `POST /api/pairing/verify` | Child enters the code — no parent token needed |

## Privacy — enforced in code

- Alerts store **only** `{ word, childId, time, broadPlace, tier, groupId }`.
  `POST /api/alerts` rejects any body containing `messageText`, `message`,
  `content`, `text`, `body`, `sender`, `recipient`, `to`, `from`,
  `conversation`, `chat`, `screenshot`, `photo`, `image` or `url` with a
  400 error. There is no such column in the database — see `schema.sql`
  and `../src/lib/privacy.ts`. The same check applies to backup restores.
- Watch words are confidential: parent sign-in only, no child endpoint.
- Safe places are street addresses only on screen and in backups.
  Coordinates are looked up in the background when a place is saved,
  purely so arrival alerts can work, and are never returned.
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

## Permanent records — how "not changeable" works

- `alerts` and `arrivals` rows can never be UPDATEd or DELETEd.
  Triggers in `schema.sql` (`trg_alerts_no_update`, `trg_alerts_no_delete`,
  `trg_arrivals_no_update`, `trg_arrivals_no_delete`) reject the change
  with an error, whoever tries it — dashboard, API, or someone typing
  SQL directly.
- Acknowledging an alert inserts a row into `alert_acknowledgements`
  (who, when). The alert record is untouched.
- The exceptions are the paths that replace or remove a whole
  family, child or place — **backup restore**, the one-time SQLite
  migration clean-out, **deleting a child profile**, and **deleting
  a safe place**. Those set the session setting
  `beso.allow_restore = 'on'` inside their transaction (SET LOCAL,
  so it ends with the transaction and can never leak). Nothing else
  in the code sets it.
- Honest limit: deleting a whole child profile (or the whole
  database) still removes that child's history along with the
  profile. That is the parent removing the child entirely — there
  is no way to quietly edit or delete an individual alert or
  arrival record.

## Internet blocking — honest wording

The dashboard and API say: **“Parent can block browsing and set
downtime remotely.”** That is a rule stored on this server; the child's
phone enforces it on itself (Screen Time on iPhone/iPad,
UsageStats/Accessibility/VPN on Android). There is **no system-wide
internet kill switch** from a third-party app, and this backend does not
claim one.

## Verified

Verified live on 2026-12-21 against **PostgreSQL 19.0** (throwaway
database, hyphenated name `parent-app-db` exactly as on Shaun's
iMac), 81 API/unit checks plus 21 migration checks, all passing:

- First start creates the `parent-app-db` database, 16 tables and 4
  permanent-record triggers, and seeds the demo family; restart does
  not re-seed and data persists. Restarting with a `DATABASE_URL`
  connection string (plus `DB_NAME=parent-app-db`) also verified.
- Demo login, children, child detail, alerts list/filter, alert
  create + acknowledge (idempotent), privacy guard rejecting
  `messageText` and storing nothing.
- Watch words: 43 defaults, parent-only, add (including non-English
  words), duplicate rejected, edit, delete.
- Pairing: generate, wrong code counts an attempt, verify returns a
  device token, code is single-use; child places read-only with no
  coordinates returned.
- Places (address only), test arrival, messages, usage today/week
  (totals are numbers, dates `YYYY-MM-DD`), rules, app order.
- Backup download (no password hashes, token hashes or coordinates),
  restore rejecting a backup with a forbidden alert field without
  touching existing data, and a real restore bringing back children,
  places, watch words, alerts and acknowledgements, children unpaired.
- **Immutability, direct in SQL:** UPDATE and DELETE on `alerts` and
  `arrivals` are refused by the triggers with "records are
  permanent", the row is unchanged afterwards, the API delete routes
  return 403, and the dashboard has no delete buttons for them.
  Deleting a whole child profile or safe place still works (the
  removal paths set the restore bypass inside their transaction).
- Migration: an old-format SQLite database (account, 2 children,
  rules, places, watch words including Japanese, alerts with the old
  acknowledged flag, arrival, message, usage, app order) copied into
  PostgreSQL; the migrated parent signs in with their old password,
  children arrive unpaired, sessions/pairing/device tokens are not
  copied, migrated alerts/arrivals are immutable, a second run
  refuses without `--force`, and a missing file gives a friendly
  error.
- With PostgreSQL not running, the server stops with a plain-English
  message (what to check: DBngin started, port, password), exit
  code 1 and no stack trace.

Not yet verified: running on Shaun's actual iMac (Node 20.20.2 +
DBngin's PostgreSQL on Monterey). `pg` is pure JavaScript with no
native add-ons and supports Node >= 16, the schema uses only
long-standing PostgreSQL features, and the code uses no Node
features newer than 20 — but the first run on the iMac is still the
real proof, and DBngin may ship an older PostgreSQL than 19.0. The
dashboard was checked as served HTML/JS plus API behaviour, not by
clicking through it in a browser.

## Files

| File | What it is |
|---|---|
| `server.js` | Express app — all routes, auth, privacy guard |
| `db.js` | PostgreSQL connection pool (pg, pure JS, Node 20), config from `.env`, schema creation, transactions |
| `schema.sql` | The full PostgreSQL schema: tables, indexes, permanent-record triggers |
| `seed.js` | Demo family, Mia/Jack, 43 default watch words, demo usage/places/alerts |
| `auth.js` | scrypt passwords, bearer sessions, child device tokens |
| `public/index.html` · `public/app.js` · `public/styles.css` | Parent dashboard (no build step) |
| `.env.example` | Copy to `.env` — PostgreSQL sign-in details (DBngin defaults shown) |
| `migrate-sqlite-to-postgres.js` | One-time: copies the old SQLite database file into PostgreSQL (`node migrate-sqlite-to-postgres.js`) |
| `package.json` | Express + pg (+ sql.js for the one-time migration) — no native add-ons; Node >= 20 |

## What this does NOT do yet

- No push notifications (APNs/FCM) — alerts are visible in the dashboard
  and via the API; push is a production (Supabase) task.
- No Realtime sync — the dashboard and app poll the API; the mobile app
  should re-fetch after a rule change.
- No iOS Screen Time / Android enforcement — those native modules are
  still stubs in `src/native/`. This backend stores the rules; the phone
  enforces them once the native work is built.
- No production hosting or RLS — those come with the Supabase
  (Sydney) move. Do not put real families' data on this local server
  outside the home.
