// db.js — MySQL database for the local Beso backend.
//
// Shaun asked (2026-12-20) for the local backend to save and retrieve
// information via a real database he can come back to at any time,
// with records that are "not changeable", on open-source MySQL.
// This replaces the old sql.js/SQLite file database. The schema is in
// schema.sql (same table/column names as before, same privacy rule:
// alerts have NO message-text column, ever) and is created here on
// startup if it does not exist yet.
//
// Driver: mysql2 — pure JavaScript, no native add-ons, runs on
// Node 20 (Shaun's 2015 iMac, macOS Monterey). All queries are async:
//   const rows = await db.all('SELECT ... WHERE id = ?', [id]);
//   const row  = await db.get('SELECT ... WHERE id = ?', [id]);
//   await db.run('INSERT INTO ... VALUES (?, ?)', [a, b]);
//   await db.transaction(async (tx) => { await tx.run(...); });
//
// Config comes from the environment (or server/.env — see
// .env.example): DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME.
// Defaults suit a MySQL server on the same computer. For MAMP, use
// DB_PORT=8889, DB_USER=root, DB_PASSWORD=root (MAMP's defaults).
//
// PERMANENT RECORDS: alerts and arrivals are append-only. Triggers in
// schema.sql reject UPDATE/DELETE on them unless the connection has
// @beso_allow_restore = 1, which ONLY the backup-restore path sets,
// inside its transaction. Acknowledging an alert writes a row in
// alert_acknowledgements instead of editing the alert.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const mysql = require('mysql2/promise');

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

const config = {
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'beso',
};

let pool = null;
let initialized = false;

/** Plain-English explanation for the common connection failures. */
function friendlyDbError(err) {
  const where = `${config.host}:${config.port}`;
  let message;
  if (err.code === 'ECONNREFUSED' || err.code === 'PROTOCOL_CONNECTION_LOST') {
    message =
      `Could not connect to MySQL at ${where} — nothing answered.\n` +
      'Is MySQL running? If you use MAMP, open MAMP and click Start, ' +
      'then check DB_PORT in server/.env (MAMP uses port 8889, ' +
      'a standard MySQL install uses 3306).';
  } else if (err.code === 'ER_ACCESS_DENIED_ERROR') {
    message =
      `MySQL at ${where} refused the sign-in for user "${config.user}".\n` +
      'Check DB_USER and DB_PASSWORD in server/.env ' +
      '(MAMP\'s defaults are user "root", password "root").';
  } else if (err.code === 'ENOTFOUND' || err.code === 'EAI_AGAIN') {
    message =
      `Could not find a computer called "${config.host}".\n` +
      'Check DB_HOST in server/.env — for MySQL on this same Mac it ' +
      'should be 127.0.0.1.';
  } else if (err.code === 'ER_NOT_SUPPORTED_AUTH_MODE' || err.code === 'ER_PLUGIN_IS_NOT_LOADED') {
    message =
      `MySQL at ${where} uses a sign-in method this driver cannot use.\n` +
      'In MySQL, re-create the user with mysql_native_password, or use ' +
      'the MAMP MySQL 8.0 server, which works as-is.';
  } else {
    message = `MySQL problem at ${where}: ${err.message}`;
  }
  const friendly = new Error(message);
  friendly.friendly = true;
  friendly.cause = err;
  return friendly;
}

/**
 * Normalise bound parameters for MySQL:
 *  - undefined -> NULL (mysql2 rejects undefined)
 *  - boolean -> 1/0
 *  - ISO timestamps ("2026-12-20T01:02:03.456Z", what nowIso() makes)
 *    -> MySQL DATETIME text ("2026-12-20 01:02:03.456"), all UTC.
 */
const ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/;
function normParams(params = []) {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    if (typeof p === 'string' && ISO_RE.test(p)) return p.replace('T', ' ').replace(/Z$/, '');
    return p;
  });
}

/**
 * Keep API response shapes identical to the SQLite version:
 * DATETIME columns come back as ISO strings ("2026-12-20T01:02:03.456Z",
 * UTC), DATE columns as "YYYY-MM-DD". Everything else is mysql2's
 * default (numbers stay numbers, TINYINT(1) is 0/1).
 */
function typeCast(field, next) {
  if (field.type === 'DATETIME' || field.type === 'TIMESTAMP') {
    const v = field.string();
    return v ? `${v.replace(' ', 'T')}Z` : null;
  }
  if (field.type === 'DATE') return field.string();
  return next();
}

function poolOptions(withDatabase) {
  return {
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    ...(withDatabase ? { database: config.database } : {}),
    charset: 'utf8mb4',
    timezone: 'Z',
    connectionLimit: 10,
    supportBigNumbers: true,
    bigNumberStrings: false,
    typeCast,
  };
}

/** Split schema.sql into statements, honouring DELIMITER lines. */
function splitSql(sql) {
  const lines = sql.split('\n').filter((l) => !l.trim().startsWith('--'));
  let delimiter = ';';
  const statements = [];
  let buf = '';
  for (const line of lines) {
    const trimmed = line.trim();
    const delimMatch = trimmed.match(/^DELIMITER\s+(\S+)$/i);
    if (delimMatch) { delimiter = delimMatch[1]; continue; }
    buf += `${line}\n`;
    if (trimmed.endsWith(delimiter)) {
      const stmt = buf.trim().slice(0, -delimiter.length).trim();
      if (stmt) statements.push(stmt);
      buf = '';
    }
  }
  if (buf.trim()) statements.push(buf.trim());
  return statements;
}

function makeApi(executor) {
  return {
    /** Run a query, return all rows (SELECT) or the result header. */
    async query(sql, params) {
      const [rows] = await executor.query(sql, normParams(params));
      return rows;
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
      const [result] = await executor.query(sql, normParams(params));
      return { changes: result.affectedRows ?? 0, insertId: result.insertId };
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
   * same query/get/all/run shape, plus tx.raw for SET statements.
   * Commits on success, rolls back on any throw.
   */
  async transaction(fn) {
    const conn = await pool.getConnection();
    const tx = makeApi(conn);
    tx.raw = (sql, params) => conn.query(sql, normParams(params));
    try {
      await conn.beginTransaction();
      const result = await fn(tx);
      await conn.commit();
      return result;
    } catch (err) {
      try { await conn.rollback(); } catch { /* connection already gone */ }
      throw err;
    } finally {
      conn.release();
    }
  },
};

/**
 * Connect to MySQL, create the database if needed, then create the
 * schema (tables + permanent-record triggers) if not present.
 * Idempotent — safe on every startup. Throws a plain-English error
 * (err.friendly) if MySQL is not reachable.
 */
async function init() {
  if (initialized) return;
  if (!/^[A-Za-z0-9_]+$/.test(config.database)) {
    const err = new Error(
      `DB_NAME "${config.database}" is not a valid database name. ` +
      'Use letters, numbers and underscores only (see server/.env.example).',
    );
    err.friendly = true;
    throw err;
  }
  let admin;
  try {
    admin = await mysql.createConnection(poolOptions(false));
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` ` +
      'CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci',
    );
  } catch (err) {
    throw friendlyDbError(err);
  } finally {
    if (admin) await admin.end().catch(() => {});
  }
  pool = mysql.createPool(poolOptions(true));
  try {
    // Fail fast with a clear message if the pool cannot connect.
    await pool.query('SELECT 1');
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    for (const stmt of splitSql(schema)) {
      await pool.query(stmt);
    }
  } catch (err) {
    throw friendlyDbError(err);
  }
  initialized = true;
}

/** One-line description for the startup log (never includes password). */
function describe() {
  return `MySQL database "${config.database}" at ${config.host}:${config.port} (user "${config.user}")`;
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

module.exports = { db, init, uid, nowIso, todayStr, pruneOldLocations, describe, config,
  // exported for tests
  splitSql, normParams, typeCast };
