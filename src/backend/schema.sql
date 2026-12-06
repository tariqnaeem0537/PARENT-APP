-- Supabase schema — Connected, Not Consumed (outline, not deployed)
-- Run in the Supabase SQL editor when a project is created.
-- IMPORTANT: enable Row Level Security on every table and add
-- family-scoped policies before any real data is written.
-- There is deliberately NO message-text column on alerts.

create table if not exists families (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  name text not null,
  created_at timestamptz default now()
);

create table if not exists children (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  name text not null,
  age int not null check (age >= 4 and age <= 17),
  device text not null,
  daily_limit_minutes int not null default 180,
  internet_on boolean not null default true,
  downtime_start time not null default '21:00',
  downtime_end time not null default '07:00',
  paired boolean not null default false,
  paired_at timestamptz,
  created_at timestamptz default now()
);

-- Pairing codes: the server generates the code and stores ONLY A HASH
-- of it, never the plain 6-digit code. Codes expire after 10 minutes,
-- allow 3 attempts, and are single-use. See src/pairing/README.md.
create table if not exists pairing_codes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  child_id uuid not null references children(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  status text not null default 'pending' check (status in ('pending','accepted','expired','used')),
  created_at timestamptz default now()
);

create table if not exists rules (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  app_token text,
  android_package text,
  limit_minutes int,
  blocked boolean not null default false,
  updated_at timestamptz default now()
);

create table if not exists alerts (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  word text not null,
  broad_place text not null,
  tier text not null check (tier in ('red','amber')),
  group_id text not null,
  created_at timestamptz default now(),
  acknowledged boolean not null default false
);

-- Safe places are street addresses only (Shaun, 2026-12-06) — no
-- GPS coordinates are stored for a place.
create table if not exists places (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  name text not null,
  address text not null,
  radius_metres int not null default 100
);

create table if not exists locations (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  recorded_at timestamptz default now()
);

create table if not exists watch_words (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references families(id) on delete cascade,
  word text not null,
  group_id text not null,
  tier text not null check (tier in ('red','amber')),
  is_default boolean not null default false,
  is_custom boolean not null default false,
  enabled boolean not null default true
);

-- Parent-to-child messages: written BY the parent, so they store the
-- parent's text. Status: sent -> delivered -> read ("Got it" tap).
-- This is not reading a child's messages; alerts still have no text.
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  child_id uuid not null references children(id) on delete cascade,
  family_id uuid not null references families(id) on delete cascade,
  text text not null check (char_length(text) <= 500),
  status text not null default 'sent' check (status in ('sent','delivered','read')),
  created_at timestamptz default now(),
  delivered_at timestamptz,
  read_at timestamptz
);

-- Enable RLS on every table (policies to be added at first build):
alter table families enable row level security;
alter table children enable row level security;
alter table pairing_codes enable row level security;
alter table rules enable row level security;
alter table alerts enable row level security;
alter table places enable row level security;
alter table locations enable row level security;
alter table watch_words enable row level security;
alter table messages enable row level security;
