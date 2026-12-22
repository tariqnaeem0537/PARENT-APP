// db.js — PostgreSQL database for the local Beso backend.
//
// Shaun asked (2026-12-20) for the local backend to save and retrieve
// information via a real database he can come back to at any time,
// with records that are "not changeable". It ran on MySQL for a day;
// on 2026-12-21 Shaun chose PostgreSQL (DBngin on his iMac, database
// "parent-app-db"), which also matches the production plan — Supabase
// is PostgreSQL underneath. The schema is in schema.sql (same
// table/column names as before, same privacy rule: alerts have NO
// message-text column, ever) and is created here on startup if it
// does not exist yet.
//
// Driver: pg (node-postgres) — pure JavaScript, no native add-ons,
// runs on Node 20 (Shaun's 2015 iMac, macOS Monterey). All queries
// are async, written with ? placeholders like before:
//   const rows = await db.all('SELECT ... WHERE id = ?', [id]);
//   const row  = await db.get('SELECT ... WHERE id = ?', [id]);
//   await db.run('INSERT INTO ... VALUES (?, ?)', [a, b]);
//   await db.transaction(async (tx) => { await tx.run(...); });
// The ? placeholders are converted to PostgreSQL's $1..$n here, in
// one place, so the rest of the code did not have to change. The
// converter skips ? inside 'quoted strings', "quoted identifiers"
// and -- line comments, so a literal question mark in SQL text can
// never be mistaken for a placeholder.
//
// Config comes from the environment (or server/.env — see
// .env.example): either DATABASE_URL (postgresql://user:pass@host:
// port/dbname) or DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME.
// DATABASE_URL wins for host/port/user/password; DB_NAME, if set,
// wins for the database name (Shaun's connection string points at
// the "postgres" maintenance database while his Beso database is
// "parent-app-db"). Defaults suit DBngin's PostgreSQL on the same
// computer: 127.0.0.1:5432, user "postgres", blank password,
// database "parent-app-db".
//
// PERMANENT RECORDS: alerts, arrivals and help requests are
// append-only. Triggers
// in schema.sql reject UPDATE/DELETE on them unless the session
// setting beso.allow_restore is 'on', which ONLY the paths that
// replace/remove a whole family, child or place set, inside their
// transaction (backup restore, migration clean-out, deleting a
// child profile or a safe place). Acknowledging an alert writes a
// row in alert_acknowledgements instead of editing the alert.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Pool, Client, types } = require('pg');

// --- tiny .env loader (no dependency) --------------------------------
// Reads server/.env if present. Real environment variables win.
(function loadDotEnv() {
  try {
    const text = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    for (const line of text.split('\n')) {
      const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (!m || line.trim().startsWith('#')) continue;
      const value = m[2].replace(/^["']|["']$/g, '');
      if (process.env[m[1]] === undefined) process.env[m[1]] = value;
    }
  } catch { /* no .env file — defaults below apply */ }
})();

// --- config ------------------------------------------------------------
function parseDatabaseUrl(url) {
  const u = new URL(url);
  return {
    host: decodeURIComponent(u.hostname || '127.0.0.1'),
    port: Number(u.port || 5432),
    user: decodeURIComponent(u.username || 'postgres'),
    password: decodeURIComponent(u.password || ''),
    database: decodeURIComponent(u.pathname.replace(/^\//, '')) || null,
  };
}

const fromUrl = process.env.DATABASE_URL
  ? parseDatabaseUrl(process.env.DATABASE_URL)
  : null;

const config = {
  host: fromUrl?.host || process.env.DB_HOST || '127.0.0.1',
  port: fromUrl?.port || Number(process.env.DB_PORT || 5432),
  user: fromUrl?.user || process.env.DB_USER || 'postgres',
  password: fromUrl?.password ?? process.env.DB_PASSWORD ?? '',
  // DB_NAME wins over the URL's database: Shaun's connection string
  // ends in /postgres (the maintenance database) while his Beso
  // database is "parent-app-db".
  database: process.env.DB_NAME || fromUrl?.database || 'parent-app-db',
};

let pool = null;
let initialized = false;

/** Plain-English explanation for the common connection failures. */
function friendlyDbError(err) {
  const where = `${config.host}:${config.port}`;
  let message;
  if (err.code === 'ECONNREFUSED' || err.code === 'ECONNRESET') {
    message =
      `Could not connect to PostgreSQL at ${where} — nothing answered.\n` +
      'Is PostgreSQL running? If you use DBngin, open DBngin and ' +
      'start the PostgreSQL server, then check DB_PORT in ' +
      'server/.env (DBngin uses port 5432).';
  } else if (err.code === '28P01' || err.code === '28000') {
    message =
      `PostgreSQL at ${where} refused the sign-in for user "${config.user}".\n` +
      'Check DB_USER and DB_PASSWORD in server/.env ' +
      '(DBngin\'s defaults are user "postgres", blank password).';
  } else if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
    message =
      `Could not find a computer called "${config.host}".\n` +
      'Check DB_HOST in server/.env — for PostgreSQL on this same ' +
      'Mac it should be 127.0.0.1.';
  } else if (err.code === '3D000') {
    message =
      `PostgreSQL at ${where} has no database called "${config.database}", ` +
      'and Beso could not create it.\n' +
      'Check DB_NAME in server/.env, or create the database in ' +
      'DBngin first.';
  } else if (err.code === '42501') {
    message =
      `PostgreSQL user "${config.user}" is not allowed to do that ` +
      `at ${where}.\n` +
      'Beso needs to create its database and tables on first start. ' +
      'DBngin\'s "postgres" user can do this.';
  } else {
    message = `PostgreSQL problem at ${where}: ${err.message}`;
  }
  const friendly = new Error(message);
  friendly.friendly = true;
  friendly.cause = err;
  return friendly;
}

// --- type handling -------------------------------------------------------
// Keep API response shapes identical to the MySQL/SQLite versions:
//  - TIMESTAMPTZ comes back as an ISO string ("2026-12-20T01:02:03.456Z")
//  - DATE comes back as "YYYY-MM-DD" (pg would otherwise make a Date)
//  - COUNT(*)/SUM() (int8) come back as numbers, not strings
//  - BOOLEAN comes back as a real boolean; the row mappers in
//    server.js already wrap these in Boolean(...).
types.setTypeParser(1082, (v) => v); // DATE -> "YYYY-MM-DD"
types.setTypeParser(20, (v) => parseInt(v, 10)); // int8 -> number
types.setTypeParser(1184, (v) => new Date(v).toISOString()); // TIMESTAMPTZ
types.setTypeParser(1114, (v) => new Date(`${v}Z`).toISOString()); // TIMESTAMP (treated as UTC)

/**
 * Convert ? placeholders to PostgreSQL $1..$n. A ? inside a
 * 'single-quoted string', a "double-quoted identifier" or a
 * -- line comment is left alone. (No query in this codebase uses
 * dollar-quoted strings or ? operators; schema.sql is executed
 * whole, not through this converter.)
 */
function convertPlaceholders(sql) {
  let out = '';
  let n = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i];
    if (ch === "'" || ch === '"') {
      // Quoted string/identifier: copy verbatim, honouring '' / "" escapes.
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === ch) {
          if (sql[j + 1] === ch) { j += 2; continue; }
          j += 1;
          break;
        }
        j += 1;
      }
      out += sql.slice(i, j);
      i = j;
    } else if (ch === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      const j = end === -1 ? sql.length : end;
      out += sql.slice(i, j);
      i = j;
    } else if (ch === '?') {
      n += 1;
      out += `$${n}`;
      i += 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return out;
}

/**
 * Normalise bound parameters:
 *  - undefined -> NULL
 *  - everything else passes through: pg sends numbers/booleans/
 *    ISO timestamp strings and PostgreSQL casts them to the column
 *    type (including 0/1 into BOOLEAN columns).
 */
function normParams(params = []) {
  return params.map((p) => (p === undefined ? null : p));
}

function clientOptions(database) {
  return {
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    database,
    // All Beso timestamps are UTC. Pinning the session timezone
    // means naive timestamp text (e.g. from the old SQLite file
    // during migration) is read as UTC, never local time.
    options: '-c timezone=UTC',
    connectionTimeoutMillis: 5000,
  };
}

function makeApi(executor) {
  const runQuery = async (sql, params) => {
    const result = await executor.query(convertPlaceholders(sql), normParams(params));
    return result;
  };
  return {
    /** Run a query, return all rows (SELECT) or the result header. */
    async query(sql, params) {
      const result = await runQuery(sql, params);
      return result.rows;
    },
    /** First row, or undefined. */
    async get(sql, params) {
      const rows = await this.query(sql, params);
      return Array.isArray(rows) ? rows[0] : undefined;
    },
    /** All rows. */
    async all(sql, params) {
      return this.query(sql, params);
    },
    /** INSERT/UPDATE/DELETE; returns { changes } like the old proxy. */
    async run(sql, params) {
      const result = await runQuery(sql, params);
      return { changes: result.rowCount ?? 0 };
    },
  };
}

const db = {
  query(sql, params) { return makeApi(pool).query(sql, params); },
  get(sql, params) { return makeApi(pool).get(sql, params); },
  all(sql, params) { return makeApi(pool).all(sql, params); },
  run(sql, params) { return makeApi(pool).run(sql, params); },
  /**
   * Run fn(tx) on one connection inside a transaction. tx has the
   * same query/get/all/run shape, plus tx.raw for SET statements
   * (no placeholder conversion). Commits on success, rolls back on
   * any throw.
   */
  async transaction(fn) {
    const client = await pool.connect();
    const tx = makeApi(client);
    tx.raw = (sql, params) => client.query(sql, normParams(params));
    try {
      await client.query('BEGIN');
      const result = await fn(tx);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try { await client.query('ROLLBACK'); } catch { /* connection already gone */ }
      throw err;
    } finally {
      client.release();
    }
  },
};

/** Quote an identifier (database names may contain hyphens). */
function quoteIdent(name) {
  return `"${String(name).replace(/"/g, '""')}"`;
}

/**
 * Connect to PostgreSQL, create the database if needed, then create
 * the schema (tables + permanent-record triggers) if not present.
 * Idempotent — safe on every startup. Throws a plain-English error
 * (err.friendly) if PostgreSQL is not reachable.
 */
async function init() {
  if (initialized) return;
  if (!/^[A-Za-z0-9_-]+$/.test(config.database)) {
    const err = new Error(
      `DB_NAME "${config.database}" is not a valid database name. ` +
      'Use letters, numbers, underscores and hyphens only ' +
      '(see server/.env.example).',
    );
    err.friendly = true;
    throw err;
  }
  // Create the database if it does not exist yet. This has to go
  // through the "postgres" maintenance database — you cannot connect
  // to a database that does not exist. If Shaun already created
  // "parent-app-db" in DBngin, it is used as-is.
  const admin = new Client(clientOptions('postgres'));
  try {
    await admin.connect();
    const found = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1', [config.database],
    );
    if (!found.rows.length) {
      await admin.query(`CREATE DATABASE ${quoteIdent(config.database)}`);
    }
  } catch (err) {
    throw friendlyDbError(err);
  } finally {
    await admin.end().catch(() => {});
  }
  pool = new Pool({ ...clientOptions(config.database), max: 10 });
  // A pool error with no listener would crash the process; log it
  // plainly instead (the failing query itself still reports).
  pool.on('error', (err) => {
    console.error('PostgreSQL pool error:', err.message);
  });
  try {
    // Fail fast with a clear message if the pool cannot connect.
    await pool.query('SELECT 1');
    // schema.sql is executed whole: pg's simple query protocol runs
    // the multi-statement file (including the $$ trigger function)
    // as one implicit transaction, so a failure changes nothing.
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await pool.query(schema);
  } catch (err) {
    throw friendlyDbError(err);
  }
  initialized = true;
}

/** One-line description for the startup log (never includes password). */
function describe() {
  return `PostgreSQL database "${config.database}" at ${config.host}:${config.port} (user "${config.user}")`;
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
async function pruneOldLocations() {
  const cutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
  await db.run('DELETE FROM locations WHERE recorded_at < ?', [cutoff]);
}

/**
 * Split schema.sql into statements, honouring $$ dollar-quoting and
 * 'quoted strings'. The server executes the file whole (see init);
 * this is exported for tests that count tables/triggers.
 */
function splitSql(sql) {
  const statements = [];
  let buf = '';
  let i = 0;
  while (i < sql.length) {
    if (sql.startsWith('--', i)) {
      const end = sql.indexOf('\n', i);
      i = end === -1 ? sql.length : end;
      continue;
    }
    if (sql.startsWith('$$', i)) {
      const end = sql.indexOf('$$', i + 2);
      const j = end === -1 ? sql.length : end + 2;
      buf += sql.slice(i, j);
      i = j;
      continue;
    }
    const ch = sql[i];
    if (ch === "'") {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") { j += 2; continue; }
          j += 1;
          break;
        }
        j += 1;
      }
      buf += sql.slice(i, j);
      i = j;
      continue;
    }
    if (ch === ';') {
      if (buf.trim()) statements.push(buf.trim());
      buf = '';
      i += 1;
      continue;
    }
    buf += ch;
    i += 1;
  }
  if (buf.trim()) statements.push(buf.trim());
  return statements;
}

module.exports = { db, init, uid, nowIso, todayStr, pruneOldLocations, describe, config,
  // exported for tests
  splitSql, normParams, convertPlaceholders };
