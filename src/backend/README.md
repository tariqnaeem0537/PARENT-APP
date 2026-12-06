# Backend sync design — local backend is live; Supabase is the production path

**A local backend now exists and runs on a Mac with no cloud account:
`server/` (Express + SQLite). See `server/README.md` for how to run it
and `server/public/` for the parent dashboard. No credentials exist in
this repo.**

Recommended provider for **production: Supabase** (Postgres + Realtime +
Auth + push via FCM/APNs), in the **Sydney region**. Firebase is the
alternative; the data model below is the same.

## Why a backend is needed

The prototype stores everything on one device. The real app needs a
parent's phone to change a rule and have the child's phone apply it
within seconds, and a child's phone to send an alert to the parent's
phone even when the parent's app is closed. That needs a server +
Realtime + push notifications. It also needs accounts (parent signs in;
child is paired, not signed in alone).

## Data model (Postgres)

```sql
-- Families: one row per family. The parent is the owner.
-- Children are NOT separate auth users; they are paired devices.
create table families (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null,
  created_at timestamptz default now()
);

create table children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  age int not null check (age >= 4 and age <= 17),
  device text not null,              -- 'iPhone' | 'iPad' | 'Android phone' | 'Android tablet'
  daily_limit_minutes int not null default 180,
  internet_on boolean not null default true,
  downtime_start time not null default '21:00',
  downtime_end time not null default '07:00',
  created_at timestamptz default now()
);

create table rules (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  app_token text,                    -- iOS: opaque FamilyControls token. NEVER a readable app name.
  android_package text,              -- Android package name (parent's own child device only)
  limit_minutes int,
  blocked boolean not null default false,
  updated_at timestamptz default now()
);

-- ALERTS: notification-only. See src/lib/privacy.ts.
-- There is deliberately NO message-text column.
create table alerts (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  word text not null,                -- the matched key word / phrase ONLY
  broad_place text not null,         -- 'supervised browser' | 'in-app search' | 'in-app browser' | 'child app'
  tier text not null check (tier in ('red','amber')),
  group_id text not null,
  created_at timestamptz default now(),
  acknowledged boolean not null default false
);

create table places (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  name text not null,                -- Home, School, Soccer
  latitude double precision not null,
  longitude double precision not null,
  radius_metres int not null default 100
);

create table locations (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  recorded_at timestamptz default now()
);
-- Keep locations for 30 days, then delete (retention rule — enforce in a scheduled job).

create table watch_words (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  word text not null,
  group_id text not null,
  tier text not null check (tier in ('red','amber')),
  is_default boolean not null default false,
  is_custom boolean not null default false,
  enabled boolean not null default true
);
```

Row Level Security (RLS): every table must have RLS enabled, with policies
that a parent can only read/write rows in their own family. **Do not ship
without RLS.** A child device gets a limited, family-scoped key that can
only write its own locations / alerts and read its own rules.

## Sync flow

1. Parent changes a rule (limit, internet off, downtime, watch word) →
   write to Supabase → Realtime pushes it to the child's device →
   child's native module applies it (shield / UsageStats limit).
2. Child's device detects a watch word in the supervised browser →
   creates an alert row `{ word, childId, time, broadPlace }` →
   Realtime + push notification to the parent's phone (APNs / FCM).
   Spoken / buzz alerts fire on the parent's phone from the push.
3. Child's location updates → `locations` (throttled, e.g. every 5 min
   or on safe-place enter/exit) → parent's map.

## Push notifications

- Serious (red) alerts: high-priority push, spoken aloud if the parent
  has spoken alerts on, buzz + flash if buzz is on.
- Amber alerts: normal push.
- Never include message content in a push — only word + child + time.

## Environment (never commit)

```
# .env — git-ignored, create it locally. No real values are in this repo.
# Local backend (runs now, no cloud account):
EXPO_PUBLIC_API_URL=http://localhost:3000
# Production — Supabase (Sydney region), set these when Shaun is ready:
EXPO_PUBLIC_SUPABASE_URL=https://YOUR-PROJECT.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=YOUR-ANON-KEY
```

The mobile API client is `src/backend/client.ts` — it talks to
`EXPO_PUBLIC_API_URL` and to the same endpoints the dashboard at
http://localhost:3000/ uses. The Postgres schema in `schema.sql` is
unchanged: it is the Supabase version of the schema the local SQLite
database in `server/db.js` mirrors.

## What is NOT here yet

- No Supabase project, no Firebase project, no deployed functions.
- No auth flow code (parent sign-in, child pairing QR / code).

**Update (2026-12-06): the local backend in `server/` now covers the
local versions of those two items** — parent sign-up / sign-in with
scrypt-hashed passwords and bearer tokens, and server-side pairing-code
generation/verification (hash only, 10-minute expiry, 3 attempts,
single-use, device token on success). The mobile client is
`src/backend/client.ts` — set `EXPO_PUBLIC_API_URL` in `.env` (see
`.env.example`). What is still missing is the **production** version:
a Supabase project (Sydney region), Realtime sync, and push.
- No push setup (APNs key, FCM server key).
- All of those are first-build tasks for a developer with the accounts.
