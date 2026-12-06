// db.js — SQLite database for the local Connected, Not Consumed backend.
//
// Uses sql.js (SQLite compiled to WebAssembly, pure JavaScript — NO native
// add-ons, NO node:sqlite, so it runs on Node 20 on an old Intel Mac
// on macOS Monterey 12.7.6, where newer Node binaries crash on startup).
// The database is a real SQLite file at server/data/connected-not-consumed.db
// (git-ignored), loaded into memory on start and written back to disk
// after every write, so it survives restarts. The schema mirrors
// src/backend/schema.sql (Supabase / Postgres version) as closely as
// SQLite allows: same table names, same columns, same privacy rule —
// alerts have NO message-text column, ever. A usage_daily table is
// added here, as the Supabase schema anticipates.
//
// The sql.js engine loads asynchronously (WASM), so init() is async and
// server.js awaits it before seeding or listening. The exported `db`
// object is a thin proxy with the same prepare()/exec() shape the rest
// of the code already uses (stmt.get() / .all() / .run()), so server.js,
// auth.js and seed.js need no query changes.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const initSqlJs = require('sql.js');

const DATA_DIR = process.env.DB_DIR || path.join(__dirname, 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'connected-not-consumed.db');

fs.mkdirSync(DATA_DIR, { recursive: true });

let SQL = null; // sql.js module, set by init()
let sqlDb = null; // sql.js Database instance, set by init()
let initialized = false;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS parents (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  parent_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS children (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  age INTEGER NOT NULL CHECK (age >= 4 AND age <= 17),
  device TEXT NOT NULL,
  daily_limit_minutes INTEGER NOT NULL DEFAULT 180,
  internet_on INTEGER NOT NULL DEFAULT 1,
  downtime_start TEXT NOT NULL DEFAULT '21:00',
  downtime_end TEXT NOT NULL DEFAULT '07:00',
  paired INTEGER NOT NULL DEFAULT 0,
  paired_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS pairing_codes (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','expired','used')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS device_tokens (
  token_hash TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rules (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  app_token TEXT,
  android_package TEXT,
  app_name TEXT,
  limit_minutes INTEGER,
  blocked INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ALERTS: notification-only by design (see src/lib/privacy.ts).
-- Columns are ONLY: word, child, time, broad place, tier, group.
-- There is deliberately NO message-text / sender / recipient column.
CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  broad_place TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('red','amber')),
  group_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  acknowledged INTEGER NOT NULL DEFAULT 0
);

-- Safe places are hard physical addresses only (Shaun, 2026-12-06) —
-- no GPS coordinates are entered, shown or stored for a place.
-- The latitude/longitude columns remain in the table only so older
-- databases still open; they are never written, read or returned.
CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  latitude REAL,
  longitude REAL,
  radius_metres INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS watch_words (
  id TEXT PRIMARY KEY,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  word TEXT NOT NULL,
  group_id TEXT NOT NULL,
  tier TEXT NOT NULL CHECK (tier IN ('red','amber')),
  is_default INTEGER NOT NULL DEFAULT 0,
  is_custom INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS usage_daily (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  app_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  minutes_today INTEGER NOT NULL DEFAULT 0,
  limit_minutes INTEGER,
  last_used TEXT,
  UNIQUE (child_id, date, app_name)
);

-- MESSAGES: parent-to-child messages (Shaun, 2026-12-06).
-- These are WRITTEN BY THE PARENT, so they store the parent's text —
-- that is not the same as reading a child's messages. The privacy rule
-- for ALERTS still stands: alerts never store message text, sender or
-- recipient. A parent message is sent, then delivered to the child's
-- phone, then read when the child taps "Got it" in the child app.
-- Status: sent -> delivered -> read, with a timestamp at each step.
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  family_id TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','delivered','read')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  delivered_at TEXT,
  read_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_messages_child ON messages(child_id, created_at);

-- ARRIVALS: when a child arrives at a safe place, the parent is
-- notified (Shaun, 2026-12-06). Coordinates are used ONLY in the
-- background to work this out — they are never shown on any screen.
-- A place's coordinates are looked up once, on the server, when the
-- parent saves the address; the parent and the child only ever see
-- the street address. One arrival is recorded per child per place
-- per hour, so a child staying at school does not spam the parent.
CREATE TABLE IF NOT EXISTS arrivals (
  id TEXT PRIMARY KEY,
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  place_id TEXT NOT NULL REFERENCES places(id) ON DELETE CASCADE,
  arrived_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_arrivals_child ON arrivals(child_id, arrived_at);

-- APP ORDER: the parent's own ordering of the child's app list
-- (Shaun, 2026-12-06). The parent holds an app and moves it up or
-- down; the order is saved per child and the Today list is shown in
-- that order. Apps with no saved order go after the ordered ones,
-- most-used first.
CREATE TABLE IF NOT EXISTS app_order (
  child_id TEXT NOT NULL REFERENCES children(id) ON DELETE CASCADE,
  app_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL,
  PRIMARY KEY (child_id, app_name)
);

CREATE INDEX IF NOT EXISTS idx_children_family ON children(family_id);
CREATE INDEX IF NOT EXISTS idx_alerts_child ON alerts(child_id, created_at);
CREATE INDEX IF NOT EXISTS idx_locations_child ON locations(child_id, recorded_at);
CREATE INDEX IF NOT EXISTS idx_usage_child_date ON usage_daily(child_id, date);
CREATE INDEX IF NOT EXISTS idx_watch_words_family ON watch_words(family_id);
`;

/** Write the in-memory database back to the .db file on disk. */
function save() {
  if (!sqlDb) return;
  const data = sqlDb.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function assertReady() {
  if (!sqlDb) throw new Error('Database not initialised yet — call await init() first.');
}

/** Normalise bound parameters: sql.js cannot bind `undefined`. */
function normParams(params) {
  return params.map((p) => (p === undefined ? null : p));
}

/** One prepared statement, with the get()/all()/run() shape used by server.js. */
function makeStatement(sql) {
  return {
    get(...params) {
      assertReady();
      const stmt = sqlDb.prepare(sql);
      try {
        stmt.bind(normParams(params));
        return stmt.step() ? stmt.getAsObject() : undefined;
      } finally {
        stmt.free();
      }
    },
    all(...params) {
      assertReady();
      const stmt = sqlDb.prepare(sql);
      try {
        stmt.bind(normParams(params));
        const rows = [];
        while (stmt.step()) rows.push(stmt.getAsObject());
        return rows;
      } finally {
        stmt.free();
      }
    },
    run(...params) {
      assertReady();
      const stmt = sqlDb.prepare(sql);
      try {
        stmt.run(normParams(params));
        const changes = sqlDb.getRowsModified();
        save();
        return { changes };
      } finally {
        stmt.free();
      }
    },
  };
}

/** Proxy with the same prepare()/exec() surface the old node:sqlite code used. */
const db = {
  prepare(sql) {
    return makeStatement(sql);
  },
  exec(sql) {
    assertReady();
    sqlDb.exec(sql);
    save();
  },
};

/**
 * Load sql.js (WASM), open the .db file if it exists (a real SQLite file —
 * one created by the old node:sqlite version loads fine), otherwise start
 * empty, then create the schema. Must be awaited before any query.
 */
async function init() {
  if (initialized) return;
  SQL = await initSqlJs({
    locateFile: (file) => path.join(__dirname, 'node_modules', 'sql.js', 'dist', file),
  });
  let fileData = null;
  if (fs.existsSync(DB_PATH) && fs.statSync(DB_PATH).size > 0) {
    fileData = fs.readFileSync(DB_PATH);
  }
  sqlDb = fileData ? new SQL.Database(fileData) : new SQL.Database();
  sqlDb.exec('PRAGMA foreign_keys = ON');
  sqlDb.exec(SCHEMA);
  // Migration for databases created before places became address-only.
  // Old places tables required latitude/longitude (NOT NULL), so a new
  // address-only insert failed with "NOT NULL constraint failed:
  // places.latitude" and the dashboard silently did nothing. Rebuild
  // the table when latitude is still NOT NULL, keeping every place's
  // name and radius and dropping its stored coordinates.
  try {
    const cols = sqlDb.exec('PRAGMA table_info(places)')[0].values;
    const latCol = cols.find((c) => c[1] === 'latitude');
    const hasAddress = cols.some((c) => c[1] === 'address');
    if (latCol && latCol[3] === 1) {
      sqlDb.exec(`CREATE TABLE places_new (
        id TEXT PRIMARY KEY,
        child_id TEXT NOT NULL,
        name TEXT NOT NULL,
        address TEXT NOT NULL DEFAULT '',
        latitude REAL,
        longitude REAL,
        radius_metres INTEGER NOT NULL DEFAULT 100
      )`);
      const addressExpr = hasAddress ? 'address' : "''";
      sqlDb.exec(`INSERT INTO places_new (id, child_id, name, address, radius_metres)
        SELECT id, child_id, name, ${addressExpr}, radius_metres FROM places`);
      sqlDb.exec('DROP TABLE places');
      sqlDb.exec('ALTER TABLE places_new RENAME TO places');
    } else if (!hasAddress) {
      sqlDb.exec("ALTER TABLE places ADD COLUMN address TEXT NOT NULL DEFAULT ''");
    }
    sqlDb.exec('UPDATE places SET latitude = NULL, longitude = NULL');
  } catch (e) {
    // Migration is best-effort; a failure here must not stop the server
    // from starting. The error is logged so it is not silent.
    console.error('Places migration did not run:', e.message);
  }
  save();
  initialized = true;
}

function uid() {
  return crypto.randomUUID();
}

function nowIso() {
  return new Date().toISOString();
}

function todayStr(d = new Date()) {
  return d.toISOString().slice(0, 10);
}

/** Delete location rows older than 30 days. Called on location writes/reads. */
function pruneOldLocations() {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('DELETE FROM locations WHERE recorded_at < ?').run(cutoff);
}

module.exports = { db, init, uid, nowIso, todayStr, pruneOldLocations, DB_PATH };
