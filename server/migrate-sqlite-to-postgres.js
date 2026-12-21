// migrate-sqlite-to-postgres.js — one-time move of Beso data from the old
// SQLite file database to PostgreSQL (Shaun, 2026-12-21).
//
// Why this exists: the backend moved from a SQLite file
// (server/data/connected-not-consumed.db) to PostgreSQL
// (briefly via MySQL; Shaun chose PostgreSQL on 2026-12-21). That old file is
// git-ignored, so it survives `git pull` on Shaun's iMac — but the new
// server no longer reads it. The old dashboard also never had the
// backup-download button, so backup/restore cannot move the data.
// This script can: it reads the old file and copies everything into
// the PostgreSQL database configured in server/.env (same DB_HOST /
// DB_PORT / DB_USER / DB_PASSWORD / DB_NAME settings the server uses).
//
// Usage:
//   node migrate-sqlite-to-postgres.js [path-to-old.db] [--force]
// Default path: server/data/connected-not-consumed.db
//
// What it does NOT copy, on purpose:
//   - sessions: everyone signs in fresh with their existing
//     email/password (password hashes ARE copied, so the same
//     password works).
//   - pairing_codes and device_tokens: children come across unpaired
//     (children.paired is cleared), exactly like a backup restore.
//     Pair each child's phone again after migrating.
// Alerts that were already acknowledged in the old database become
// rows in alert_acknowledgements (acknowledged by the family owner),
// because alert records themselves are permanent and never edited.
//
// Safety: if the PostgreSQL database already holds real (non-demo) data,
// the script refuses to run — pass --force only if you truly want to
// replace everything in PostgreSQL with the old file's contents. The demo
// family (Mia/Jack), seeded automatically on first start, is replaced
// cleanly. The whole copy runs in one transaction: if anything fails,
// nothing is changed. The old SQLite file is only read, never written.
//
// sql.js (pure JavaScript/WASM SQLite, no native add-ons, known-good
// on Node 20 / macOS Monterey) is in package.json solely for this
// one-time migration. Once you have migrated, it can be removed.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const initSqlJs = require('sql.js');
const { db, init, describe } = require('./db');

const DEMO_EMAIL = 'demo@connectednotconsumed.app';

const args = process.argv.slice(2);
const force = args.includes('--force');
const pathArg = args.find((a) => !a.startsWith('--'));
const sqlitePath = pathArg
  ? path.resolve(pathArg)
  : path.join(__dirname, 'data', 'connected-not-consumed.db');

function fail(message) {
  console.error(`\nMigration stopped: ${message}\n`);
  process.exit(1);
}

/** Read every row of a table from the old SQLite database. */
function readTable(sqlDb, table) {
  const stmt = sqlDb.prepare(`SELECT * FROM ${table}`);
  const rows = [];
  try {
    while (stmt.step()) rows.push(stmt.getAsObject());
  } finally {
    stmt.free();
  }
  return rows;
}

/** Column names of a table in the old database (older files may lack some). */
function tableColumns(sqlDb, table) {
  const result = sqlDb.exec(`PRAGMA table_info(${table})`);
  if (!result.length) return new Set();
  return new Set(result[0].values.map((v) => v[1]));
}

function tableExists(sqlDb, table) {
  const result = sqlDb.exec(
    `SELECT name FROM sqlite_master WHERE type='table' AND name='${table}'`,
  );
  return result.length > 0 && result[0].values.length > 0;
}

async function main() {
  if (!fs.existsSync(sqlitePath)) {
    fail(
      `could not find the old database file at:\n  ${sqlitePath}\n` +
      'That is where the old version kept its data ' +
      '(server/data/connected-not-consumed.db). If your file is ' +
      'somewhere else, pass its path:\n' +
      '  node migrate-sqlite-to-postgres.js /path/to/connected-not-consumed.db',
    );
  }

  // --- read the old SQLite file (read-only; the file is untouched) ---
  const SQL = await initSqlJs({
    locateFile: (file) => path.join(__dirname, 'node_modules', 'sql.js', 'dist', file),
  });
  const sqlDb = new SQL.Database(fs.readFileSync(sqlitePath));

  const wanted = [
    'parents', 'families', 'children', 'rules', 'places', 'locations',
    'watch_words', 'usage_daily', 'messages', 'alerts', 'arrivals',
    'app_order',
  ];
  const data = {};
  for (const table of wanted) {
    data[table] = tableExists(sqlDb, table) ? readTable(sqlDb, table) : [];
  }
  const alertCols = tableColumns(sqlDb, 'alerts');
  const placeCols = tableColumns(sqlDb, 'places');
  sqlDb.close();

  if (!data.parents.length) {
    fail(
      `the old file at ${sqlitePath} contains no parent accounts, ` +
      'so there is nothing to migrate. Is that the right file?',
    );
  }

  // --- connect to PostgreSQL and make sure the schema exists ---
  try {
    await init();
  } catch (err) {
    fail(err.friendly ? err.message : `could not reach PostgreSQL: ${err.message}`);
  }
  console.log(`Old database: ${sqlitePath}`);
  console.log(`New database: ${describe()}`);

  // --- safety check: never overwrite real data by accident ---
  const realParents = await db.get(
    'SELECT COUNT(*) AS n FROM parents WHERE email <> ?', [DEMO_EMAIL],
  );
  const realChildren = await db.get(
    `SELECT COUNT(*) AS n FROM children c
       JOIN families f ON f.id = c.family_id
       JOIN parents p ON p.id = f.owner_id
      WHERE p.email <> ?`,
    [DEMO_EMAIL],
  );
  const hasRealData = realParents.n > 0 || realChildren.n > 0;
  if (hasRealData && !force) {
    fail(
      'the PostgreSQL database already contains real (non-demo) data, ' +
      'so migrating now could overwrite it. Nothing was changed.\n' +
      'If you have already migrated, you do not need to run this again.\n' +
      'Only if you are certain you want to REPLACE everything in ' +
      'PostgreSQL with the old file\'s contents, run:\n' +
      '  node migrate-sqlite-to-postgres.js --force',
    );
  }

  // Acknowledgement parent: the family owner of the alert's child.
  const familyOwner = new Map(data.families.map((f) => [f.id, f.owner_id]));
  const childFamily = new Map(data.children.map((c) => [c.id, c.family_id]));

  const counts = {};
  const insert = async (tx, table, columns, rows, mapRow) => {
    counts[table] = 0;
    if (!rows.length) return;
    const sql = `INSERT INTO ${table} (${columns.join(', ')}) ` +
      `VALUES (${columns.map(() => '?').join(', ')})`;
    for (const row of rows) {
      await tx.run(sql, mapRow(row));
      counts[table] += 1;
    }
  };

  await db.transaction(async (tx) => {
    // Replacing existing contents (demo seed, or everything with
    // --force). Deleting parents cascades to their families, children
    // and history. The restore bypass is set as well so the permanent
    // alert/arrival triggers cannot block the clean-out; it is cleared
    // before the transaction ends. Migrated alerts/arrivals are only
    // ever INSERTed — never updated or deleted.
    await tx.raw("SET LOCAL beso.allow_restore = 'on'");
    try {
      await tx.run('DELETE FROM parents');

      await insert(tx, 'parents',
        ['id', 'email', 'password_hash', 'password_salt', 'created_at'],
        data.parents,
        (r) => [r.id, r.email, r.password_hash, r.password_salt, r.created_at]);

      await insert(tx, 'families',
        ['id', 'owner_id', 'name', 'created_at'],
        data.families,
        (r) => [r.id, r.owner_id, r.name, r.created_at]);

      // Children arrive unpaired: pairing codes/device tokens are not
      // copied, so paired/paired_at are cleared (like a restore).
      await insert(tx, 'children',
        ['id', 'family_id', 'name', 'age', 'device', 'daily_limit_minutes',
          'internet_on', 'downtime_start', 'downtime_end', 'paired',
          'paired_at', 'created_at'],
        data.children,
        (r) => [r.id, r.family_id, r.name, r.age, r.device,
          r.daily_limit_minutes, r.internet_on, r.downtime_start,
          r.downtime_end, 0, null, r.created_at]);

      await insert(tx, 'rules',
        ['id', 'child_id', 'app_token', 'android_package', 'app_name',
          'limit_minutes', 'blocked', 'updated_at'],
        data.rules,
        (r) => [r.id, r.child_id, r.app_token, r.android_package,
          r.app_name, r.limit_minutes, r.blocked, r.updated_at]);

      await insert(tx, 'places',
        ['id', 'child_id', 'name', 'address', 'latitude', 'longitude',
          'radius_metres'],
        data.places,
        (r) => [r.id, r.child_id, r.name,
          placeCols.has('address') ? (r.address ?? '') : '',
          placeCols.has('latitude') ? r.latitude : null,
          placeCols.has('longitude') ? r.longitude : null,
          r.radius_metres]);

      await insert(tx, 'locations',
        ['id', 'child_id', 'latitude', 'longitude', 'recorded_at'],
        data.locations,
        (r) => [r.id, r.child_id, r.latitude, r.longitude, r.recorded_at]);

      await insert(tx, 'watch_words',
        ['id', 'family_id', 'word', 'group_id', 'tier', 'is_default',
          'is_custom', 'enabled'],
        data.watch_words,
        (r) => [r.id, r.family_id, r.word, r.group_id, r.tier,
          r.is_default, r.is_custom, r.enabled]);

      await insert(tx, 'usage_daily',
        ['id', 'child_id', 'date', 'app_name', 'category', 'minutes_today',
          'limit_minutes', 'last_used'],
        data.usage_daily,
        (r) => [r.id, r.child_id, r.date, r.app_name, r.category,
          r.minutes_today, r.limit_minutes, r.last_used]);

      await insert(tx, 'messages',
        ['id', 'child_id', 'family_id', 'text', 'status', 'created_at',
          'delivered_at', 'read_at'],
        data.messages,
        (r) => [r.id, r.child_id, r.family_id, r.text, r.status,
          r.created_at, r.delivered_at, r.read_at]);

      // Alerts: word, child, time, broad place, tier, group only —
      // the privacy rule holds in the new database exactly as before.
      await insert(tx, 'alerts',
        ['id', 'child_id', 'word', 'broad_place', 'tier', 'group_id',
          'created_at'],
        data.alerts,
        (r) => [r.id, r.child_id, r.word, r.broad_place, r.tier,
          r.group_id, r.created_at]);

      // Old acknowledged=1 flags become acknowledgement records.
      counts.alert_acknowledgements = 0;
      if (alertCols.has('acknowledged')) {
        for (const alert of data.alerts) {
          if (!alert.acknowledged) continue;
          const ownerId = familyOwner.get(childFamily.get(alert.child_id));
          if (!ownerId) continue;
          await tx.run(
            'INSERT INTO alert_acknowledgements ' +
            '(id, alert_id, parent_id, acknowledged_at) VALUES (?, ?, ?, ?)',
            [crypto.randomUUID(), alert.id, ownerId, alert.created_at],
          );
          counts.alert_acknowledgements += 1;
        }
      }

      await insert(tx, 'arrivals',
        ['id', 'child_id', 'place_id', 'arrived_at'],
        data.arrivals,
        (r) => [r.id, r.child_id, r.place_id, r.arrived_at]);

      await insert(tx, 'app_order',
        ['child_id', 'app_name', 'sort_order'],
        data.app_order,
        (r) => [r.child_id, r.app_name, r.sort_order]);
    } finally {
      await tx.raw("SET LOCAL beso.allow_restore = 'off'");
    }
  });

  // --- plain-English summary ---
  const label = {
    parents: 'Parent accounts', families: 'Families', children: 'Children',
    rules: 'App rules', places: 'Safe places', locations: 'Location records',
    watch_words: 'Watch words', usage_daily: 'Daily usage records',
    messages: 'Parent messages', alerts: 'Alerts (permanent records)',
    alert_acknowledgements: 'Alert acknowledgements',
    arrivals: 'Arrivals (permanent records)', app_order: 'App order entries',
  };
  console.log('\nMigration complete. Copied into PostgreSQL:');
  for (const [table, n] of Object.entries(counts)) {
    console.log(`  ${label[table] || table}: ${n}`);
  }
  console.log(
    '\nNotes:\n' +
    '  - Sign in with your existing email and password — accounts ' +
    'were copied, old sign-in sessions were not.\n' +
    '  - Children are unpaired after the move (pairing codes are ' +
    'never copied). Pair each child\'s phone again from the dashboard.\n' +
    '  - The old SQLite file was only read, not changed. Keep it as ' +
    'a backup until you are happy everything is in PostgreSQL.\n' +
    '  - Start Beso with: npm start',
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(
    '\nMigration failed — nothing was changed in PostgreSQL ' +
    `(the copy runs as one transaction).\n${err.message}\n`,
  );
  process.exit(1);
});
