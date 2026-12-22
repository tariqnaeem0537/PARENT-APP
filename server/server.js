// server.js — Beso local backend (Express + PostgreSQL).
//
// Runs on a Mac with no cloud account; needs a PostgreSQL server on
// the same computer (DBngin works — see README.md):
//   cd server && npm install && npm start   ->  http://localhost:3000/
//
// Records are permanent (Shaun, 2026-12-20): alerts, arrivals and
// help requests are append-only history, enforced by database
// triggers (schema.sql).
// Acknowledging an alert writes a row in alert_acknowledgements; the
// alert itself is never edited or deleted. The one exception is a
// backup restore, which replaces the family inside a transaction.
//
// Privacy rule (Shaun, confirmed): alerts store ONLY { word, childId,
// time, broadPlace, tier, groupId }. Any request that tries to send
// message text, a sender, a recipient or conversation content is
// rejected with 400 and nothing is stored. There is no such column in
// the database — see db.js and src/lib/privacy.ts.
//
// Internet blocking wording: "Parent can block browsing and set
// downtime remotely." This is NOT a system-wide internet kill switch:
// the rule is stored here and the child's phone enforces it on itself
// (Screen Time on iOS, UsageStats/Accessibility/VPN on Android).

const express = require('express');
const path = require('path');
const crypto = require('crypto');
const { db, init, uid, nowIso, todayStr, pruneOldLocations, describe } = require('./db');
const { seedIfEmpty, DEFAULT_WATCH_WORDS } = require('./seed');
const { APP_CATALOGUE } = require('./catalogue');
const {
  hashPassword, verifyPassword, createSession, parentFromToken,
  deleteSession, createDeviceToken, childFromDeviceToken,
} = require('./auth');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

// db.init() connects to PostgreSQL and creates the schema if needed
// — it must finish before seeding or listening. All database calls
// are async (pg pool, see db.js).
let seeded = false;

const app = express();
// Express 4 does not catch rejected promises from async handlers, so
// wrap every route handler (and requireParent) to forward errors to
// the error handler at the bottom instead of hanging the request.
for (const method of ['get', 'post', 'patch', 'delete', 'put']) {
  const register = app[method].bind(app);
  app[method] = (routePath, ...handlers) => register(
    routePath,
    ...handlers.map((fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)),
  );
}
// A backup file can be larger than an ordinary request; only the
// restore route gets the bigger limit (the parser below then skips it).
app.use('/api/backup/restore', express.json({ limit: '5mb' }));
app.use(express.json({ limit: '256kb' }));
// Serve the parent dashboard (server/public/) at http://localhost:3000/
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------- privacy
// Same forbidden list as src/lib/privacy.ts. Applied to alert creation
// (and checked on any JSON body that claims to be an alert).
const FORBIDDEN_KEYS = [
  'messageText', 'message', 'content', 'text', 'body',
  'sender', 'recipient', 'to', 'from', 'conversation', 'chat',
  'screenshot', 'photo', 'image', 'url',
];

function assertNoForbiddenFields(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (FORBIDDEN_KEYS.includes(key)) {
      const err = new Error(
        `Privacy guard: alert field "${key}" is forbidden. Alerts may contain only word, childId, time and broadPlace.`,
      );
      err.status = 400;
      throw err;
    }
  }
}

function rowToChild(r) {
  if (!r) return null;
  return {
    id: r.id, familyId: r.family_id, name: r.name, age: r.age,
    device: r.device, dailyLimitMinutes: r.daily_limit_minutes,
    internetOn: Boolean(r.internet_on), downtimeStart: r.downtime_start,
    downtimeEnd: r.downtime_end, paired: Boolean(r.paired),
    pairedAt: r.paired_at, createdAt: r.created_at,
  };
}
function rowToAlert(r) {
  return {
    id: r.id, childId: r.child_id, word: r.word, broadPlace: r.broad_place,
    tier: r.tier, groupId: r.group_id, time: r.created_at,
    acknowledged: Boolean(r.acknowledged),
  };
}
function rowToWatchWord(r) {
  return {
    id: r.id, familyId: r.family_id, word: r.word, groupId: r.group_id,
    tier: r.tier, isDefault: Boolean(r.is_default),
    isCustom: Boolean(r.is_custom), enabled: Boolean(r.enabled),
  };
}

// ---------------------------------------------------------------- helpers
function sendErr(res, status, message) {
  return res.status(status).json({ error: message });
}

async function requireParent(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = await parentFromToken(token);
  if (!parent) return sendErr(res, 401, 'Not signed in. Send a Bearer token from /api/auth/login.');
  req.parent = parent;
  next();
}

/** The parent's (first) family. Signup creates exactly one family. */
async function familyFor(req) {
  const row = await db.get('SELECT * FROM families WHERE owner_id = ? ORDER BY created_at LIMIT 1', [req.parent.id]);
  return row || null;
}

async function childInFamily(req, childId) {
  const family = await familyFor(req);
  if (!family) return null;
  const row = await db.get('SELECT * FROM children WHERE id = ? AND family_id = ?', [childId, family.id]);
  return row ? { family, child: row } : null;
}

const VALID_DEVICES = ['iPhone', 'iPad', 'Android phone', 'Android tablet'];
const VALID_WORD_GROUPS = ['grooming', 'self-harm', 'eating-body', 'mood', 'bullying', 'scams'];
const VALID_PLACES = ['supervised browser', 'in-app search', 'in-app browser', 'child app'];

// ---------------------------------------------------------------- health
app.get('/api/health', async (req, res) => {
  res.json({ ok: true, service: 'connected-not-consumed', version: '0.1.0', seededDemoData: seeded });
});

// ---------------------------------------------------------------- auth
app.post('/api/auth/signup', async (req, res) => {
  const { email, password, familyName } = req.body || {};
  if (!email || !password || password.length < 8) {
    return sendErr(res, 400, 'Email and a password of at least 8 characters are required.');
  }
  const existing = await db.get('SELECT id FROM parents WHERE email = ?', [String(email).toLowerCase()]);
  if (existing) return sendErr(res, 409, 'An account with that email already exists. Sign in instead.');
  const { hash, salt } = hashPassword(password);
  const parentId = uid();
  await db.run('INSERT INTO parents (id, email, password_hash, password_salt) VALUES (?, ?, ?, ?)', [parentId, String(email).toLowerCase(), hash, salt]);
  const familyId = uid();
  await db.run('INSERT INTO families (id, owner_id, name) VALUES (?, ?, ?)', [familyId, parentId, familyName || 'My family']);
  // Seed the 43 default watch words for the new family.
  for (const [word, groupId, tier] of DEFAULT_WATCH_WORDS) {
    await db.run(
      'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, TRUE, FALSE, TRUE)',
    [uid(), familyId, word, groupId, tier]);
  }
  const { token, expiresAt } = await createSession(parentId);
  res.status(201).json({
    token, expiresAt, parent: { id: parentId, email: String(email).toLowerCase() },
    family: { id: familyId, name: familyName || 'My family' },
  });
});

app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body || {};
  const row = await db.get('SELECT * FROM parents WHERE email = ?', [String(email || '').toLowerCase()]);
  if (!row || !verifyPassword(password || '', row.password_hash, row.password_salt)) {
    return sendErr(res, 401, 'Email or password is wrong.');
  }
  const { token, expiresAt } = await createSession(row.id);
  const family = await db.get('SELECT * FROM families WHERE owner_id = ? ORDER BY created_at LIMIT 1', [row.id]);
  res.json({ token, expiresAt, parent: { id: row.id, email: row.email }, family });
});

app.post('/api/auth/logout', requireParent, async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  await deleteSession(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireParent, async (req, res) => {
  res.json({ parent: req.parent, family: await familyFor(req) });
});

// ---------------------------------------------------------------- families
app.get('/api/families', requireParent, async (req, res) => {
  const rows = await db.all('SELECT * FROM families WHERE owner_id = ?', [req.parent.id]);
  res.json(rows.map((r) => ({ id: r.id, ownerId: r.owner_id, name: r.name, createdAt: r.created_at })));
});

app.patch('/api/families/:id', requireParent, async (req, res) => {
  const row = await db.get('SELECT * FROM families WHERE id = ? AND owner_id = ?', [req.params.id, req.parent.id]);
  if (!row) return sendErr(res, 404, 'Family not found.');
  if (!req.body.name) return sendErr(res, 400, 'A family name is required.');
  await db.run('UPDATE families SET name = ? WHERE id = ?', [req.body.name, req.params.id]);
  res.json({ id: row.id, name: req.body.name });
});

// ---------------------------------------------------------------- backup
// One-tap backup (Shaun, 2026-12-06): the whole family lives in the
// PostgreSQL database on the parent's Mac — if that Mac dies, it is all gone.
// This downloads it as a JSON file the parent can keep somewhere safe.
// Parent-only (requireParent); there is no child endpoint for it.
// Deliberately EXCLUDED, so a backup file never becomes a leak:
//  - parents (password hash/salt), sessions, pairing_codes and
//    device_tokens (token/code hashes)
//  - places latitude/longitude (safe places are addresses only)
//  - locations (the raw GPS trail — history, not config)
// Restore is POST /api/backup/restore below.
app.get('/api/backup', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return sendErr(res, 404, 'No family to back up yet.');
  const childRows = await db.all('SELECT * FROM children WHERE family_id = ? ORDER BY created_at', [family.id]);
  const childIds = childRows.map((c) => c.id);
  const inChildren = childIds.length ? `IN (${childIds.map(() => '?').join(',')})` : '= NULL';
  const backup = {
    app: 'Beso',
    version: 1,
    exportedAt: nowIso(),
    family: { id: family.id, name: family.name, createdAt: family.created_at },
    children: childRows.map(rowToChild),
    rules: (await db.all(`SELECT * FROM rules WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      id: r.id, childId: r.child_id, appToken: r.app_token, androidPackage: r.android_package,
      appName: r.app_name, limitMinutes: r.limit_minutes, blocked: Boolean(r.blocked),
    })),
    places: (await db.all(`SELECT id, child_id, name, address, radius_metres FROM places WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      id: r.id, childId: r.child_id, name: r.name, address: r.address || '', radiusMetres: r.radius_metres,
    })),
    watchWords: (await db.all('SELECT * FROM watch_words WHERE family_id = ?', [family.id])).map(rowToWatchWord),
    alerts: (await db.all(
      `SELECT a.*, (ack.id IS NOT NULL) AS acknowledged FROM alerts a
       LEFT JOIN alert_acknowledgements ack ON ack.alert_id = a.id AND ack.parent_id = ?
       WHERE a.child_id ${inChildren}`, [req.parent.id, ...childIds])).map(rowToAlert),
    arrivals: (await db.all(`SELECT * FROM arrivals WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      id: r.id, childId: r.child_id, placeId: r.place_id, arrivedAt: r.arrived_at,
    })),
    // Help requests: child + time only, no content exists to leak.
    helpRequests: (await db.all(`SELECT * FROM help_requests WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      id: r.id, childId: r.child_id, createdAt: r.created_at,
    })),
    limitAlerts: (await db.all(`SELECT * FROM limit_alerts WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      id: r.id, childId: r.child_id, appName: r.app_name,
      limitMinutes: r.limit_minutes, usedMinutes: r.used_minutes, createdAt: r.created_at,
    })),
    messages: (await db.all('SELECT * FROM messages WHERE family_id = ?', [family.id])).map((r) => ({
      id: r.id, childId: r.child_id, text: r.text, status: r.status,
      createdAt: r.created_at, deliveredAt: r.delivered_at, readAt: r.read_at,
    })),
    usageDaily: (await db.all(`SELECT * FROM usage_daily WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      id: r.id, childId: r.child_id, date: r.date, appName: r.app_name, category: r.category,
      minutesToday: r.minutes_today, limitMinutes: r.limit_minutes,
    })),
    appOrder: (await db.all(`SELECT * FROM app_order WHERE child_id ${inChildren}`, childIds)).map((r) => ({
      childId: r.child_id, appName: r.app_name, sortOrder: r.sort_order,
    })),
  };
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="beso-backup-${stamp}.json"`);
  res.send(JSON.stringify(backup, null, 2));
});

// Restore from a backup file (2026-12-12): the other half of the
// one-tap backup, so the downloaded file can actually bring a family
// back on a new or repaired Mac. Parent-only, like the download.
// What it does, plainly:
//  - REPLACES the signed-in parent's family contents (children, rules,
//    safe places, watch words, alerts, arrivals, messages, usage and
//    app order) with what is in the file. The parent account and its
//    password are untouched — they are never in a backup.
//  - Children come back UNPAIRED: pairing codes and device tokens are
//    deliberately not in a backup, so each child's phone must be
//    paired again after a restore.
//  - Safe places come back as street addresses only, as exported.
//  - Every row gets a fresh id, so restoring never collides with ids
//    already in this database, and a file from another family/account
//    restores into this one.
// The whole file is validated BEFORE anything is deleted, so a bad or
// wrong file changes nothing. An "alert" carrying message text or a
// sender/recipient is rejected outright — the privacy rule applies to
// restores exactly as it does to live alerts.
app.post('/api/backup/restore', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return sendErr(res, 404, 'No family to restore into yet. Sign up first, then restore.');
  const b = req.body || {};
  const bad = (msg) => sendErr(res, 400, `That file is not a usable Beso backup: ${msg} Nothing was changed.`);
  if (b.app !== 'Beso' || b.version !== 1) return bad('it does not say app "Beso", version 1.');
  const lists = ['children', 'rules', 'places', 'watchWords', 'alerts', 'arrivals', 'messages', 'usageDaily', 'appOrder'];
  for (const key of lists) {
    if (!Array.isArray(b[key])) return bad(`"${key}" is missing or is not a list.`);
    if (b[key].length > 5000) return bad(`"${key}" has implausibly many entries.`);
  }
  // helpRequests was added 2026-12-22; older backups do not have it
  // and must still restore (as no help requests).
  if (b.helpRequests === undefined) b.helpRequests = [];
  if (!Array.isArray(b.helpRequests) || b.helpRequests.length > 5000) {
    return bad('"helpRequests" is not a list, or has implausibly many entries.');
  }
  // limitAlerts added 2026-12-22; older backups restore as none.
  if (b.limitAlerts === undefined) b.limitAlerts = [];
  if (!Array.isArray(b.limitAlerts) || b.limitAlerts.length > 5000) {
    return bad('"limitAlerts" is not a list, or has implausibly many entries.');
  }
  if (b.children.length > 50) return bad('it has more than 50 children.');
  const isStr = (v, max = 500) => typeof v === 'string' && v.length <= max;
  const optStr = (v, max = 500) => v === null || v === undefined || isStr(v, max);
  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const optInt = (v, lo, hi) => v === null || v === undefined || isInt(v, lo, hi);
  const isBool = (v) => typeof v === 'boolean' || v === 0 || v === 1;
  const childIds = new Set();
  for (const c of b.children) {
    if (!c || !isStr(c.id, 100) || childIds.has(c.id)) return bad('a child is missing an id, or ids repeat.');
    childIds.add(c.id);
    if (!isStr(c.name, 100) || !c.name.trim()) return bad('a child has no name.');
    if (!isInt(c.age, 4, 17)) return bad(`"${c.name}" has an age outside 4–17.`);
    if (!VALID_DEVICES.includes(c.device)) return bad(`"${c.name}" has an unknown device.`);
    if (!optInt(c.dailyLimitMinutes, 0, 1440)) return bad(`"${c.name}" has a bad daily limit.`);
    if (!optStr(c.downtimeStart, 10) || !optStr(c.downtimeEnd, 10)) return bad(`"${c.name}" has bad downtime hours.`);
  }
  const placeIds = new Set();
  for (const p of b.places) {
    if (!p || !isStr(p.id, 100) || placeIds.has(p.id)) return bad('a safe place is missing an id, or ids repeat.');
    placeIds.add(p.id);
    if (!childIds.has(p.childId)) return bad('a safe place belongs to a child who is not in the file.');
    if (!isStr(p.name, 200) || !optStr(p.address, 500)) return bad('a safe place has a bad name or address.');
    if (!optInt(p.radiusMetres, 10, 100000)) return bad('a safe place has a bad arrival radius.');
  }
  for (const r of b.rules) {
    if (!r || !childIds.has(r.childId)) return bad('a per-app rule belongs to a child who is not in the file.');
    if (!optStr(r.appToken) || !optStr(r.androidPackage) || !optStr(r.appName, 200)) return bad('a per-app rule has a bad app name.');
    if (!optInt(r.limitMinutes, 0, 1440) || !isBool(r.blocked ?? false)) return bad('a per-app rule has a bad limit.');
  }
  for (const w of b.watchWords) {
    if (!w || !isStr(w.word, 100) || !w.word.trim()) return bad('a watch word is empty.');
    if (!VALID_WORD_GROUPS.includes(w.groupId)) return bad(`watch word "${w.word}" has an unknown group.`);
    if (!['red', 'amber'].includes(w.tier)) return bad(`watch word "${w.word}" has an unknown tier.`);
  }
  for (const a of b.alerts) {
    try { assertNoForbiddenFields(a); } catch { return bad('an alert contains message text or sender/recipient fields, which Beso never stores.'); }
    if (!a || !childIds.has(a.childId)) return bad('an alert belongs to a child who is not in the file.');
    if (!isStr(a.word, 100) || !isStr(a.broadPlace, 100)) return bad('an alert is missing its word or broad place.');
    if (!['red', 'amber'].includes(a.tier) || !VALID_WORD_GROUPS.includes(a.groupId)) return bad('an alert has an unknown tier or group.');
    if (!optStr(a.time, 40)) return bad('an alert has a bad time.');
  }
  for (const a of b.arrivals) {
    if (!a || !childIds.has(a.childId) || !placeIds.has(a.placeId)) return bad('an arrival points at a child or place not in the file.');
    if (!optStr(a.arrivedAt, 40)) return bad('an arrival has a bad time.');
  }
  for (const h of b.helpRequests) {
    // Child + time only — a help request carrying content is rejected,
    // same privacy rule as alerts.
    try { assertNoForbiddenFields(h); } catch { return bad('a help request contains message content, which Beso never stores.'); }
    if (!h || !childIds.has(h.childId)) return bad('a help request belongs to a child who is not in the file.');
    if (!optStr(h.createdAt, 40)) return bad('a help request has a bad time.');
  }
  for (const l of b.limitAlerts) {
    try { assertNoForbiddenFields(l); } catch { return bad('a limit alert contains message content, which Beso never stores.'); }
    if (!l || !childIds.has(l.childId)) return bad('a limit alert belongs to a child who is not in the file.');
    if (!isStr(l.appName, 200) || !l.appName.trim()) return bad('a limit alert has no app name.');
    if (!isInt(l.limitMinutes, 0, 1440) || !isInt(l.usedMinutes, 0, 10080)) return bad('a limit alert has bad minutes.');
    if (!optStr(l.createdAt, 40)) return bad('a limit alert has a bad time.');
  }
  for (const m of b.messages) {
    if (!m || !childIds.has(m.childId)) return bad('a message belongs to a child who is not in the file.');
    if (!isStr(m.text, 2000)) return bad('a parent message has bad text.');
    if (!['sent', 'delivered', 'read'].includes(m.status ?? 'sent')) return bad('a parent message has an unknown status.');
  }
  for (const u of b.usageDaily) {
    if (!u || !childIds.has(u.childId)) return bad('a usage row belongs to a child who is not in the file.');
    if (!isStr(u.date, 10) || !isStr(u.appName, 200) || !optStr(u.category, 100)) return bad('a usage row is malformed.');
    if (!optInt(u.minutesToday, 0, 1440) || !optInt(u.limitMinutes, 0, 1440)) return bad('a usage row has bad minutes.');
  }
  const seenUsage = new Set();
  for (const u of b.usageDaily) {
    const k = `${u.childId}|${u.date}|${u.appName}`;
    if (seenUsage.has(k)) return bad('the same day/app usage appears twice.');
    seenUsage.add(k);
  }
  for (const o of b.appOrder) {
    if (!o || !childIds.has(o.childId) || !isStr(o.appName, 200) || !isInt(o.sortOrder, -100000, 100000)) {
      return bad('an app-order entry is malformed.');
    }
  }

  // Validated. Replace this family's contents, remapping ids, in
  // ONE transaction: if anything fails halfway, nothing changes.
  // Alert/arrival records are permanent (triggers in schema.sql);
  // this restore is the single exception, so it sets
  // beso.allow_restore on its own connection for the replace
  // (SET LOCAL, so it ends with the transaction automatically).
  await db.transaction(async (tx) => {
    await tx.raw("SET LOCAL beso.allow_restore = 'on'");
    try {
      const oldChildRows = await tx.all('SELECT id FROM children WHERE family_id = ?', [family.id]);
      for (const { id } of oldChildRows) {
        for (const table of ['messages', 'arrivals', 'alerts', 'help_requests', 'limit_alerts', 'usage_daily', 'app_order', 'rules', 'places', 'pairing_codes', 'device_tokens', 'locations']) {
          await tx.run(`DELETE FROM ${table} WHERE child_id = ?`, [id]);
        }
      }
      await tx.run('DELETE FROM children WHERE family_id = ?', [family.id]);
      await tx.run('DELETE FROM watch_words WHERE family_id = ?', [family.id]);
      if (b.family && isStr(b.family.name, 200) && b.family.name.trim()) {
        await tx.run('UPDATE families SET name = ? WHERE id = ?', [b.family.name.trim(), family.id]);
      }
      const newChildId = new Map();
      for (const c of b.children) {
        const id = uid();
        newChildId.set(c.id, id);
        await tx.run(
          `INSERT INTO children (id, family_id, name, age, device, daily_limit_minutes, internet_on, downtime_start, downtime_end, paired, paired_at, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE, NULL, ?)`,
        [id, family.id, c.name.trim(), c.age, c.device,
          c.dailyLimitMinutes ?? 180, c.internetOn === false ? 0 : 1,
          c.downtimeStart || '21:00', c.downtimeEnd || '07:00',
          isStr(c.createdAt, 40) && c.createdAt ? c.createdAt : nowIso()]);
      }
      const newPlaceId = new Map();
      for (const p of b.places) {
        const id = uid();
        newPlaceId.set(p.id, id);
        await tx.run('INSERT INTO places (id, child_id, name, address, latitude, longitude, radius_metres) VALUES (?, ?, ?, ?, NULL, NULL, ?)', [id, newChildId.get(p.childId), p.name, p.address || '', p.radiusMetres ?? 100]);
      }
      for (const r of b.rules) {
        await tx.run('INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)', [uid(), newChildId.get(r.childId), r.appToken ?? null, r.androidPackage ?? null, r.appName ?? null,
            r.limitMinutes ?? null, r.blocked ? 1 : 0]);
      }
      for (const w of b.watchWords) {
        await tx.run('INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [uid(), family.id, w.word, w.groupId, w.tier,
            w.isDefault ? 1 : 0, w.isCustom ? 1 : 0, w.enabled === false ? 0 : 1]);
      }
      for (const a of b.alerts) {
        const alertId = uid();
        await tx.run('INSERT INTO alerts (id, child_id, word, broad_place, tier, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)', [alertId, newChildId.get(a.childId), a.word, a.broadPlace, a.tier, a.groupId,
            a.time || nowIso()]);
        if (a.acknowledged) {
          await tx.run('INSERT INTO alert_acknowledgements (id, alert_id, parent_id, acknowledged_at) VALUES (?, ?, ?, ?)',
            [uid(), alertId, req.parent.id, a.time || nowIso()]);
        }
      }
      for (const a of b.arrivals) {
        await tx.run('INSERT INTO arrivals (id, child_id, place_id, arrived_at) VALUES (?, ?, ?, ?)', [uid(), newChildId.get(a.childId), newPlaceId.get(a.placeId), a.arrivedAt || nowIso()]);
      }
      for (const h of b.helpRequests) {
        await tx.run('INSERT INTO help_requests (id, child_id, created_at) VALUES (?, ?, ?)', [uid(), newChildId.get(h.childId), h.createdAt || nowIso()]);
      }
      for (const l of b.limitAlerts) {
        await tx.run('INSERT INTO limit_alerts (id, child_id, app_name, limit_minutes, used_minutes, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [uid(), newChildId.get(l.childId), l.appName, l.limitMinutes, l.usedMinutes, l.createdAt || nowIso()]);
      }
      for (const m of b.messages) {
        await tx.run('INSERT INTO messages (id, child_id, family_id, text, status, created_at, delivered_at, read_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [uid(), newChildId.get(m.childId), family.id, m.text, m.status ?? 'sent',
            isStr(m.createdAt, 40) && m.createdAt ? m.createdAt : nowIso(),
            optStr(m.deliveredAt, 40) ? (m.deliveredAt ?? null) : null,
            optStr(m.readAt, 40) ? (m.readAt ?? null) : null]);
      }
      for (const u of b.usageDaily) {
        await tx.run('INSERT INTO usage_daily (id, child_id, date, app_name, category, minutes_today, limit_minutes) VALUES (?, ?, ?, ?, ?, ?, ?)', [uid(), newChildId.get(u.childId), u.date, u.appName, u.category || '', u.minutesToday ?? 0, u.limitMinutes ?? null]);
      }
      for (const o of b.appOrder) {
        await tx.run('INSERT INTO app_order (child_id, app_name, sort_order) VALUES (?, ?, ?) ON CONFLICT (child_id, app_name) DO UPDATE SET sort_order = EXCLUDED.sort_order', [newChildId.get(o.childId), o.appName, o.sortOrder]);
      }
    } finally {
      await tx.raw("SET LOCAL beso.allow_restore = 'off'");
    }
  });
  res.json({
    ok: true,
    restored: {
      children: b.children.length, places: b.places.length,
      watchWords: b.watchWords.length, alerts: b.alerts.length,
      messages: b.messages.length,
    },
    note: 'Children are unpaired after a restore — pair each child\'s phone again.',
  });
});

// ---------------------------------------------------------------- children
app.get('/api/children', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return res.json([]);
  const rows = await db.all('SELECT * FROM children WHERE family_id = ? ORDER BY created_at', [family.id]);
  res.json(rows.map(rowToChild));
});

app.post('/api/children', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return sendErr(res, 400, 'Create a family first (sign up).');
  const { name, age, device, dailyLimitMinutes } = req.body || {};
  if (!name || !Number.isInteger(age) || age < 4 || age > 17) {
    return sendErr(res, 400, 'A name and an age between 4 and 17 are required.');
  }
  if (!VALID_DEVICES.includes(device)) {
    return sendErr(res, 400, `Device must be one of: ${VALID_DEVICES.join(', ')}.`);
  }
  const id = uid();
  await db.run(
    `INSERT INTO children (id, family_id, name, age, device, daily_limit_minutes)
     VALUES (?, ?, ?, ?, ?, ?)`,
  [id, family.id, name, age, device, dailyLimitMinutes || 180]);
  // Monitored-apps catalogue (Shaun, 2026-12-22): every new child
  // starts with time/limit rules for the apps children actually use.
  // Monitoring = time, limits, downtime, blocking — never message
  // content. Parents can change or remove any of these.
  for (const app of APP_CATALOGUE) {
    await db.run(
      'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, NULL, ?, ?, ?, FALSE)',
      [uid(), id, app.androidPackage, app.appName, app.defaultLimitMinutes]);
  }
  res.status(201).json(rowToChild(await db.get('SELECT * FROM children WHERE id = ?', [id])));
});

app.get('/api/children/:id', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const child = rowToChild(found.child);
  const usageRows = await db.all(
    'SELECT * FROM usage_daily WHERE child_id = ? AND date = ? ORDER BY minutes_today DESC',
  [child.id, todayStr()]);
  // An app added under Per-app rules must also show in the Today list
  // (Shaun, 2026-12-06): it has a rule but no usage row yet, so merge
  // it in at 0 minutes used with the rule's limit. Blocked apps are
  // left out — Remove is meant to take an app off this list.
  const ruleRows = await db.all(
    'SELECT * FROM rules WHERE child_id = ? AND app_name IS NOT NULL AND blocked = FALSE',
  [child.id]);
  const seenApps = new Set(usageRows.map((u) => u.app_name));
  for (const r of ruleRows) {
    if (seenApps.has(r.app_name)) continue;
    usageRows.push({
      app_name: r.app_name, category: '', minutes_today: 0,
      limit_minutes: r.limit_minutes, last_used: null,
    });
  }
  usageRows.sort((a, b) => b.minutes_today - a.minutes_today);
  // The parent's own order (hold an app and move it up or down):
  // ordered apps first in the saved order, the rest after them,
  // most-used first.
  const orderRows = await db.all('SELECT app_name, sort_order FROM app_order WHERE child_id = ?', [child.id]);
  const orderMap = new Map(orderRows.map((r) => [r.app_name, r.sort_order]));
  usageRows.sort((a, b) => {
    const oa = orderMap.has(a.app_name) ? orderMap.get(a.app_name) : Number.MAX_SAFE_INTEGER;
    const ob = orderMap.has(b.app_name) ? orderMap.get(b.app_name) : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return b.minutes_today - a.minutes_today;
  });
  const totalToday = usageRows.reduce((s, u) => s + u.minutes_today, 0);
  const latestArrival = await db.get(
    `SELECT a.*, p.name AS place_name, p.address AS place_address
     FROM arrivals a JOIN places p ON p.id = a.place_id
     WHERE a.child_id = ? ORDER BY a.arrived_at DESC LIMIT 1`,
  [child.id]);
  const unack = (await db.get(
    `SELECT COUNT(*) AS n FROM alerts a
     LEFT JOIN alert_acknowledgements ack
       ON ack.alert_id = a.id AND ack.parent_id = ?
     WHERE a.child_id = ? AND ack.id IS NULL`,
  [req.parent.id, child.id])).n;
  res.json({
    ...child,
    usageToday: usageRows.map((u) => ({
      appName: u.app_name, category: u.category, minutesToday: u.minutes_today,
      limitMinutes: u.limit_minutes, lastUsed: u.last_used,
    })),
    totalMinutesToday: totalToday,
    latestArrival: latestArrival
      ? { placeName: latestArrival.place_name, placeAddress: latestArrival.place_address, arrivedAt: latestArrival.arrived_at }
      : null,
    unacknowledgedAlerts: unack,
  });
});

app.patch('/api/children/:id', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const b = req.body || {};
  const sets = [];
  const vals = [];
  if (b.name !== undefined) { sets.push('name = ?'); vals.push(b.name); }
  if (b.age !== undefined) {
    if (!Number.isInteger(b.age) || b.age < 4 || b.age > 17) return sendErr(res, 400, 'Age must be 4–17.');
    sets.push('age = ?'); vals.push(b.age);
  }
  if (b.device !== undefined) {
    if (!VALID_DEVICES.includes(b.device)) return sendErr(res, 400, 'Invalid device.');
    sets.push('device = ?'); vals.push(b.device);
  }
  if (b.dailyLimitMinutes !== undefined) { sets.push('daily_limit_minutes = ?'); vals.push(b.dailyLimitMinutes); }
  // Internet on/off + downtime: "Parent can block browsing and set
  // downtime remotely." Not a system-wide kill switch — the child's
  // phone enforces the rule on itself once it syncs.
  if (b.internetOn !== undefined) { sets.push('internet_on = ?'); vals.push(b.internetOn ? 1 : 0); }
  if (b.downtimeStart !== undefined) { sets.push('downtime_start = ?'); vals.push(b.downtimeStart); }
  if (b.downtimeEnd !== undefined) { sets.push('downtime_end = ?'); vals.push(b.downtimeEnd); }
  if (!sets.length) return sendErr(res, 400, 'Nothing to update.');
  vals.push(found.child.id);
  await db.run(`UPDATE children SET ${sets.join(', ')} WHERE id = ?`, vals);
  res.json(rowToChild(await db.get('SELECT * FROM children WHERE id = ?', [found.child.id])));
});

app.delete('/api/children/:id', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  // Removing a whole child profile removes their history with it.
  // PostgreSQL cascade fires the permanent-record triggers, so this
  // sets the same bypass restore uses, inside one transaction.
  // Individual alert/arrival records still cannot be deleted.
  await db.transaction(async (tx) => {
    await tx.raw("SET LOCAL beso.allow_restore = 'on'");
    await tx.run('DELETE FROM children WHERE id = ?', [found.child.id]);
  });
  res.json({ ok: true, deleted: found.child.id });
});

// ---------------------------------------------------------------- app catalogue
// Monitored apps = time/limits/downtime/blocking only. Beso cannot
// and will not read messages inside these apps (Shaun, 2026-12-22;
// docs/PRIVACY_AND_ENCRYPTION.md).
app.get('/api/app-catalogue', requireParent, async (req, res) => {
  res.json({
    note: 'Monitored means time, limits, downtime and blocking only — Beso cannot and will not read messages inside these apps.',
    apps: APP_CATALOGUE,
  });
});

// Quick-add for existing children: adds any catalogue apps that have
// no rule yet, and never touches existing rules (a parent's custom
// limit, e.g. 1 minute, survives exactly as set).
app.post('/api/children/:id/rules/catalogue', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const existing = await db.all(
    'SELECT app_name FROM rules WHERE child_id = ? AND app_name IS NOT NULL', [found.child.id]);
  const have = new Set(existing.map((r) => r.app_name.toLowerCase()));
  const added = [];
  for (const app of APP_CATALOGUE) {
    if (have.has(app.appName.toLowerCase())) continue;
    await db.run(
      'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, NULL, ?, ?, ?, FALSE)',
      [uid(), found.child.id, app.androidPackage, app.appName, app.defaultLimitMinutes]);
    added.push(app.appName);
  }
  res.json({ ok: true, added, alreadyThere: APP_CATALOGUE.length - added.length });
});

// ---------------------------------------------------------------- rules
app.get('/api/children/:id/rules', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  // Rules are shown in the parent's own app order (same order as the
  // Today list, Shaun 2026-12-06); apps with no saved order go last.
  const rows = await db.all(
    `SELECT r.*, ao.sort_order FROM rules r
     LEFT JOIN app_order ao ON ao.child_id = r.child_id AND ao.app_name = r.app_name
     WHERE r.child_id = ?
     ORDER BY (ao.sort_order IS NULL), ao.sort_order, r.updated_at DESC`,
  [found.child.id]);
  res.json(rows.map((r) => ({
    id: r.id, childId: r.child_id, appToken: r.app_token, androidPackage: r.android_package,
    appName: r.app_name, limitMinutes: r.limit_minutes, blocked: Boolean(r.blocked), updatedAt: r.updated_at,
  })));
});

app.post('/api/children/:id/rules', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { appName, appToken, androidPackage, limitMinutes, blocked } = req.body || {};
  const id = uid();
  await db.run(
    'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)',
  [id, found.child.id, appToken || null, androidPackage || null, appName || null, limitMinutes ?? null, blocked ? 1 : 0]);
  res.status(201).json({ id, childId: found.child.id, appName: appName || null, limitMinutes: limitMinutes ?? null, blocked: Boolean(blocked) });
});

app.patch('/api/rules/:id', requireParent, async (req, res) => {
  const rule = await db.get('SELECT * FROM rules WHERE id = ?', [req.params.id]);
  if (!rule) return sendErr(res, 404, 'Rule not found.');
  const found = await childInFamily(req, rule.child_id);
  if (!found) return sendErr(res, 404, 'Rule not found.');
  const b = req.body || {};
  const sets = [];
  const vals = [];
  if (b.limitMinutes !== undefined) { sets.push('limit_minutes = ?'); vals.push(b.limitMinutes); }
  if (b.blocked !== undefined) { sets.push('blocked = ?'); vals.push(b.blocked ? 1 : 0); }
  if (b.appName !== undefined) { sets.push('app_name = ?'); vals.push(b.appName); }
  if (!sets.length) return sendErr(res, 400, 'Nothing to update.');
  sets.push("updated_at = now()");
  vals.push(req.params.id);
  await db.run(`UPDATE rules SET ${sets.join(', ')} WHERE id = ?`, vals);
  res.json({ ok: true });
});

app.delete('/api/rules/:id', requireParent, async (req, res) => {
  const rule = await db.get('SELECT * FROM rules WHERE id = ?', [req.params.id]);
  if (!rule) return sendErr(res, 404, 'Rule not found.');
  if (!await childInFamily(req, rule.child_id)) return sendErr(res, 404, 'Rule not found.');
  await db.run('DELETE FROM rules WHERE id = ?', [req.params.id]);
  // Keep the two lists in sync (Shaun, 2026-12-06): removing the
  // rule also removes the app from the child's Today list.
  if (rule.app_name) {
    await db.run('DELETE FROM usage_daily WHERE child_id = ? AND date = ? AND app_name = ?', [rule.child_id, todayStr(), rule.app_name]);
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------- alerts
// Creation: parent token OR a child device token (from pairing). The
// device token is scoped to one child, so a child device can only
// create alerts about itself — and only word/child/time/place.
app.post('/api/alerts', async (req, res) => {
  try {
    assertNoForbiddenFields(req.body);
  } catch (e) { return sendErr(res, e.status || 400, e.message); }
  const { childId, word, broadPlace, tier, groupId, time } = req.body || {};
  if (!childId || !word || !VALID_PLACES.includes(broadPlace) || !['red', 'amber'].includes(tier) || !groupId) {
    return sendErr(res, 400, 'An alert needs childId, word, broadPlace, tier (red/amber) and groupId.');
  }
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = await parentFromToken(token);
  const device = await childFromDeviceToken(token);
  if (parent) {
    if (!await childInFamily({ parent }, childId)) return sendErr(res, 404, 'Child not found.');
  } else if (device) {
    if (device.child_id !== childId) return sendErr(res, 403, 'A device token can only create alerts for its own child.');
  } else {
    return sendErr(res, 401, 'Not signed in. A parent token or a paired child device token is required.');
  }
  const id = uid();
  await db.run(
    'INSERT INTO alerts (id, child_id, word, broad_place, tier, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  [id, childId, word, broadPlace, tier, groupId, time || nowIso()]);
  res.status(201).json(rowToAlert(await db.get('SELECT * FROM alerts WHERE id = ?', [id])));
});

app.get('/api/alerts', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return res.json([]);
  const { childId, acknowledged, tier } = req.query;
  // Acknowledged state comes from alert_acknowledgements — the alert
  // row itself is a permanent record and is never edited.
  let sql = `SELECT a.*, (ack.id IS NOT NULL) AS acknowledged
             FROM alerts a JOIN children c ON c.id = a.child_id
             LEFT JOIN alert_acknowledgements ack
               ON ack.alert_id = a.id AND ack.parent_id = ?
             WHERE c.family_id = ?`;
  const vals = [req.parent.id, family.id];
  if (childId) { sql += ' AND a.child_id = ?'; vals.push(childId); }
  if (acknowledged !== undefined) {
    sql += acknowledged === 'true' ? ' AND ack.id IS NOT NULL' : ' AND ack.id IS NULL';
  }
  if (tier) { sql += ' AND a.tier = ?'; vals.push(tier); }
  sql += ' ORDER BY a.created_at DESC LIMIT 200';
  res.json((await db.all(sql, vals)).map(rowToAlert));
});

app.post('/api/alerts/:id/acknowledge', requireParent, async (req, res) => {
  const row = await db.get('SELECT * FROM alerts WHERE id = ?', [req.params.id]);
  if (!row || !await childInFamily(req, row.child_id)) return sendErr(res, 404, 'Alert not found.');
  await db.run(
    'INSERT INTO alert_acknowledgements (id, alert_id, parent_id) VALUES (?, ?, ?) ON CONFLICT (alert_id, parent_id) DO NOTHING',
    [uid(), req.params.id, req.parent.id],
  );
  res.json(rowToAlert({ ...row, acknowledged: 1 }));
});

// Alert records are permanent (Shaun, 2026-12-20: records "not
// changeable") — they cannot be deleted, by the API or directly in
// the database (triggers in schema.sql). Acknowledge an alert once
// it has been dealt with; it stays in the history. This route stays
// so old dashboard versions get a clear answer instead of a 404.
app.delete('/api/alerts/:id', requireParent, async (req, res) => {
  return sendErr(res, 403, 'Alert records are permanent and cannot be deleted. Acknowledge it instead — it stays in the history.');
});

// ---------------------------------------------------------------- help
// "I need help" (Shaun, 2026-12-22): the child taps the help button
// and confirms; the server writes a permanent record of ONLY which
// child and when — no message content is accepted or stored — and
// the parent sees it at the top of the Alerts tab (badge counts
// help requests not seen yet, like arrivals).
function rowToHelpRequest(r) {
  return {
    id: r.id, childId: r.child_id,
    ...(r.child_name !== undefined ? { childName: r.child_name } : {}),
    createdAt: r.created_at,
  };
}

app.post('/api/child/help', async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const device = await childFromDeviceToken(token);
  if (!device) return sendErr(res, 401, 'A paired child device token is required.');
  // Any body is ignored entirely: a help request is child + time only.
  const id = uid();
  await db.run('INSERT INTO help_requests (id, child_id) VALUES (?, ?)', [id, device.child_id]);
  const row = await db.get('SELECT * FROM help_requests WHERE id = ?', [id]);
  res.status(201).json({ ok: true, ...rowToHelpRequest(row) });
});

app.get('/api/help-requests', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return res.json([]);
  const rows = await db.all(
    `SELECT h.*, c.name AS child_name
     FROM help_requests h JOIN children c ON c.id = h.child_id
     WHERE c.family_id = ?
     ORDER BY h.created_at DESC LIMIT 50`,
  [family.id]);
  res.json(rows.map(rowToHelpRequest));
});

// Help records are permanent too — route kept for a clear answer.
app.delete('/api/help-requests/:id', requireParent, async (req, res) => {
  return sendErr(res, 403, 'Help request records are permanent and cannot be deleted.');
});

// ---------------------------------------------------------------- test tools
// Child-side TEST tools (Shaun, 2026-12-22): clearly-labelled
// simulation so the alert flow can be proved before real device
// monitoring exists. Nothing here watches a real app (e.g.
// Messenger) — the child types/adds minutes by hand, standing in
// for what the real app will one day check on the child's phone.
// Privacy rules are identical to the real thing: simulated text is
// checked in memory and never stored, logged or returned; the
// child is never told which watch word matched (the list is
// confidential); an alert stores only word/child/time/broad place.
async function requireDevice(req, res) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const device = await childFromDeviceToken(token);
  if (!device) { sendErr(res, 401, 'A paired child device token is required.'); return null; }
  return device;
}

// Case-, apostrophe- and punctuation-insensitive normalisation, so
// "dont tell anyone" matches the watch phrase "don't tell anyone".
function normaliseForMatch(s) {
  return ' ' + String(s || '')
    .toLowerCase()
    .replace(/['’‘`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim() + ' ';
}

app.post('/api/child/simulate-typing', async (req, res) => {
  const device = await requireDevice(req, res);
  if (!device) return;
  const text = String((req.body || {}).text || '');
  if (!text.trim()) return sendErr(res, 400, 'Type something first.');
  if (text.length > 2000) return sendErr(res, 400, 'That is too long to check — try a shorter sentence.');
  const haystack = normaliseForMatch(text);
  const words = await db.all(
    'SELECT * FROM watch_words WHERE family_id = ? AND enabled = TRUE', [device.family_id]);
  const seen = new Set();
  const matched = [];
  for (const w of words) {
    const needle = normaliseForMatch(w.word);
    if (needle.trim().length < 2 || seen.has(needle)) continue;
    // Whole-phrase match: padded spaces on both sides.
    if (haystack.includes(needle)) { seen.add(needle); matched.push(w); }
  }
  for (const w of matched) {
    await db.run(
      'INSERT INTO alerts (id, child_id, word, broad_place, tier, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    // broadPlace: 'child app' is the closest existing valid value —
    // the simulation stands in for checking inside the child's app.
    [uid(), device.child_id, w.word, 'child app', w.tier, w.group_id, nowIso()]);
  }
  // Neutral either way: never reveal whether/what matched.
  res.json({ ok: true, matched: matched.length > 0, count: matched.length });
});

// The child's apps today: per-app rules merged with today's usage,
// so an app with a limit shows even before any use is recorded.
async function childAppsToday(childId) {
  const rules = await db.all(
    'SELECT * FROM rules WHERE child_id = ? AND app_name IS NOT NULL ORDER BY app_name', [childId]);
  const usage = await db.all(
    'SELECT * FROM usage_daily WHERE child_id = ? AND date = ?', [childId, todayStr()]);
  const byName = new Map();
  for (const r of rules) {
    byName.set(r.app_name, {
      appName: r.app_name, limitMinutes: r.limit_minutes ?? null,
      usedMinutes: 0, blocked: Boolean(r.blocked),
    });
  }
  for (const u of usage) {
    const existing = byName.get(u.app_name);
    if (existing) {
      existing.usedMinutes = u.minutes_today;
      if (existing.limitMinutes == null) existing.limitMinutes = u.limit_minutes ?? null;
    } else {
      byName.set(u.app_name, {
        appName: u.app_name, limitMinutes: u.limit_minutes ?? null,
        usedMinutes: u.minutes_today, blocked: false,
      });
    }
  }
  return [...byName.values()].sort((a, b) => a.appName.localeCompare(b.appName));
}

app.get('/api/child/apps', async (req, res) => {
  const device = await requireDevice(req, res);
  if (!device) return;
  res.json({ date: todayStr(), apps: await childAppsToday(device.child_id) });
});

function rowToLimitAlert(r) {
  return {
    id: r.id, childId: r.child_id,
    ...(r.child_name !== undefined ? { childName: r.child_name } : {}),
    appName: r.app_name, limitMinutes: r.limit_minutes,
    usedMinutes: r.used_minutes, createdAt: r.created_at,
  };
}

// Simulate app use: add minutes to today's usage for one app. The
// first time usage goes OVER the app's limit today, a permanent
// limit alert is written for the parent (one per child/app/day —
// further adds do not spam). At exactly the limit: no alert yet.
app.post('/api/child/simulate-usage', async (req, res) => {
  const device = await requireDevice(req, res);
  if (!device) return;
  const appName = String((req.body || {}).appName || '').trim();
  const minutes = (req.body || {}).minutes;
  if (!appName) return sendErr(res, 400, 'Pick an app first.');
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    return sendErr(res, 400, 'Add between 1 and 240 minutes at a time.');
  }
  const apps = await childAppsToday(device.child_id);
  const app = apps.find((a) => a.appName === appName);
  if (!app) return sendErr(res, 400, 'That app is not on your list — ask your parent to add it first.');
  const result = await db.transaction(async (tx) => {
    const row = await tx.get(
      `INSERT INTO usage_daily (id, child_id, date, app_name, category, minutes_today, limit_minutes, last_used)
       VALUES (?, ?, ?, ?, '', ?, ?, ?)
       ON CONFLICT (child_id, date, app_name) DO UPDATE SET
         minutes_today = usage_daily.minutes_today + EXCLUDED.minutes_today,
         limit_minutes = COALESCE(EXCLUDED.limit_minutes, usage_daily.limit_minutes),
         last_used = EXCLUDED.last_used
       RETURNING minutes_today, limit_minutes`,
    [uid(), device.child_id, todayStr(), appName, minutes, app.limitMinutes, nowIso()]);
    const used = row.minutes_today;
    const limit = app.limitMinutes ?? row.limit_minutes ?? null;
    let limitAlertCreated = false;
    if (limit != null && used > limit) {
      const existing = await tx.get(
        `SELECT id FROM limit_alerts
         WHERE child_id = ? AND app_name = ? AND created_at::date = ?::date LIMIT 1`,
      [device.child_id, appName, todayStr()]);
      if (!existing) {
        await tx.run(
          'INSERT INTO limit_alerts (id, child_id, app_name, limit_minutes, used_minutes) VALUES (?, ?, ?, ?, ?)',
        [uid(), device.child_id, appName, limit, used]);
        limitAlertCreated = true;
      }
    }
    return { used, limit, limitAlertCreated };
  });
  res.json({
    ok: true, appName, usedMinutes: result.used, limitMinutes: result.limit,
    overLimit: result.limit != null && result.used > result.limit,
    limitAlertCreated: result.limitAlertCreated,
  });
});

app.get('/api/limit-alerts', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return res.json([]);
  const rows = await db.all(
    `SELECT l.*, c.name AS child_name
     FROM limit_alerts l JOIN children c ON c.id = l.child_id
     WHERE c.family_id = ?
     ORDER BY l.created_at DESC LIMIT 50`,
  [family.id]);
  res.json(rows.map(rowToLimitAlert));
});

// Limit records are permanent too — route kept for a clear answer.
app.delete('/api/limit-alerts/:id', requireParent, async (req, res) => {
  return sendErr(res, 403, 'Limit alert records are permanent and cannot be deleted.');
});

// ---------------------------------------------------------------- messages
// Parent-to-child messages (Shaun, 2026-12-06). The parent writes the
// text; the child's phone receives it and the child taps "Got it".
// Status flow: sent -> delivered -> read. Delivered means the child's
// phone/app fetched it; read means the child tapped "Got it" — that tap
// is the read receipt, because merely displaying text cannot prove a
// child looked at it. On a real iPhone the message arrives as a loud
// push notification (Apple does not let a third-party app force a
// full-screen popup over another app); on Android an overlay can show
// it over whatever the child is doing. The local dashboard shows a
// labelled demo preview of what the child sees.
// This is NOT reading the child's messages: alerts still never store
// message text (see the privacy guard above).
function rowToMessage(r) {
  return {
    id: r.id, childId: r.child_id, text: r.text, status: r.status,
    createdAt: r.created_at, deliveredAt: r.delivered_at, readAt: r.read_at,
  };
}

app.post('/api/children/:id/messages', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const text = String((req.body || {}).text || '').trim();
  if (!text) return sendErr(res, 400, 'Type a message first.');
  if (text.length > 500) return sendErr(res, 400, 'Messages are limited to 500 characters.');
  const id = uid();
  await db.run(
    'INSERT INTO messages (id, child_id, family_id, text, status) VALUES (?, ?, ?, ?, ?)',
  [id, found.child.id, found.family.id, text, 'sent']);
  res.status(201).json(rowToMessage(await db.get('SELECT * FROM messages WHERE id = ?', [id])));
});

app.get('/api/children/:id/messages', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const rows = await db.all('SELECT * FROM messages WHERE child_id = ? ORDER BY created_at DESC LIMIT 50', [found.child.id]);
  res.json(rows.map(rowToMessage));
});

// The child's phone fetches its messages with its device token.
// Fetching marks them delivered (the phone has them now).
app.get('/api/child/messages', async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const device = await childFromDeviceToken(token);
  if (!device) return sendErr(res, 401, 'A paired child device token is required.');
  await db.run("UPDATE messages SET status = 'delivered', delivered_at = COALESCE(delivered_at, now()) WHERE child_id = ? AND status = 'sent'", [device.child_id]);
  const rows = await db.all('SELECT * FROM messages WHERE child_id = ? ORDER BY created_at DESC LIMIT 50', [device.child_id]);
  res.json(rows.map(rowToMessage));
});

// Mark a message read ("Got it"). A paired child device token is the
// real path; a parent token is accepted only for the dashboard's
// labelled demo preview, where the parent taps "Got it" as the child.
app.post('/api/children/:id/messages/:mid/read', async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = await parentFromToken(token);
  const device = await childFromDeviceToken(token);
  let childId = null;
  if (parent) {
    const found = await childInFamily({ parent }, req.params.id);
    if (!found) return sendErr(res, 404, 'Child not found.');
    childId = found.child.id;
  } else if (device) {
    if (device.child_id !== req.params.id) return sendErr(res, 403, 'A device token can only read its own messages.');
    childId = device.child_id;
  } else {
    return sendErr(res, 401, 'Not signed in.');
  }
  const row = await db.get('SELECT * FROM messages WHERE id = ? AND child_id = ?', [req.params.mid, childId]);
  if (!row) return sendErr(res, 404, 'Message not found.');
  await db.run("UPDATE messages SET status = 'read', delivered_at = COALESCE(delivered_at, now()), read_at = now() WHERE id = ?", [req.params.mid]);
  res.json(rowToMessage(await db.get('SELECT * FROM messages WHERE id = ?', [req.params.mid])));
});

// ---------------------------------------------------------------- watch words
app.get('/api/watch-words', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return res.json([]);
  const rows = await db.all('SELECT * FROM watch_words WHERE family_id = ? ORDER BY group_id, word', [family.id]);
  res.json(rows.map(rowToWatchWord));
});

app.get('/api/watch-words/groups', requireParent, async (req, res) => {
  res.json([
    { id: 'grooming', title: 'Grooming / predators', tier: 'red' },
    { id: 'self-harm', title: 'Self-harm', tier: 'red' },
    { id: 'eating-body', title: 'Eating & body image', tier: 'red' },
    { id: 'mood', title: 'Mood & mental health', tier: 'amber' },
    { id: 'bullying', title: 'Bullying', tier: 'amber' },
    { id: 'scams', title: 'Scams & danger', tier: 'red' },
  ]);
});

app.post('/api/watch-words', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return sendErr(res, 400, 'No family yet.');
  const { word, groupId, tier } = req.body || {};
  if (!word || !groupId || !['red', 'amber'].includes(tier)) {
    return sendErr(res, 400, 'A watch word needs word, groupId and tier (red/amber).');
  }
  const dup = await db.get(
    'SELECT id FROM watch_words WHERE family_id = ? AND lower(word) = lower(?)',
  [family.id, word.trim()]);
  if (dup) return sendErr(res, 409, 'That word is already in the library.');
  const id = uid();
  await db.run(
    'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, FALSE, TRUE, TRUE)',
  [id, family.id, word.trim(), groupId, tier]);
  res.status(201).json(rowToWatchWord(await db.get('SELECT * FROM watch_words WHERE id = ?', [id])));
});

app.patch('/api/watch-words/:id', requireParent, async (req, res) => {
  const family = await familyFor(req);
  const row = await db.get('SELECT * FROM watch_words WHERE id = ? AND family_id = ?', [req.params.id, family?.id]);
  if (!row) return sendErr(res, 404, 'Watch word not found.');
  const b = req.body || {};
  const sets = [];
  const vals = [];
  if (b.word !== undefined) {
    if (!String(b.word).trim()) return sendErr(res, 400, 'A word is required.');
    sets.push('word = ?'); vals.push(String(b.word).trim().toLowerCase());
  }
  if (b.groupId !== undefined) {
    if (!VALID_WORD_GROUPS.includes(b.groupId)) return sendErr(res, 400, 'Unknown word group.');
    sets.push('group_id = ?'); vals.push(b.groupId);
  }
  if (b.tier !== undefined) {
    if (!['red', 'amber'].includes(b.tier)) return sendErr(res, 400, 'Tier must be red or amber.');
    sets.push('tier = ?'); vals.push(b.tier);
  }
  if (b.enabled !== undefined) { sets.push('enabled = ?'); vals.push(b.enabled ? 1 : 0); }
  if (!sets.length) return sendErr(res, 400, 'Nothing to update.');
  vals.push(req.params.id);
  await db.run(`UPDATE watch_words SET ${sets.join(', ')} WHERE id = ?`, vals);
  res.json(rowToWatchWord(await db.get('SELECT * FROM watch_words WHERE id = ?', [req.params.id])));
});

app.delete('/api/watch-words/:id', requireParent, async (req, res) => {
  const family = await familyFor(req);
  const row = await db.get('SELECT * FROM watch_words WHERE id = ? AND family_id = ?', [req.params.id, family?.id]);
  if (!row) return sendErr(res, 404, 'Watch word not found.');
  // Any word can be removed, including defaults — restore brings it back.
  await db.run('DELETE FROM watch_words WHERE id = ?', [req.params.id]);
  res.json({ ok: true, deleted: row.word });
});

app.post('/api/watch-words/restore-defaults', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return sendErr(res, 400, 'No family yet.');
  const { groupId } = req.body || {};
  let restored = 0;
  for (const [word, g, tier] of DEFAULT_WATCH_WORDS) {
    if (groupId && g !== groupId) continue;
    const exists = await db.get(
      'SELECT id FROM watch_words WHERE family_id = ? AND lower(word) = lower(?)',
    [family.id, word]);
    if (!exists) {
      await db.run(
        'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, TRUE, FALSE, TRUE)',
      [uid(), family.id, word, g, tier]);
      restored += 1;
    }
  }
  res.json({ ok: true, restored });
});

// ---------------------------------------------------------------- places
// Safe places are hard physical addresses only (Shaun, 2026-12-06).
// No GPS coordinates are entered, shown or returned for a place.
// (The address lookup that used to turn an address into coordinates
// has been removed; "Look up address" now only opens Google Maps.)
app.get('/api/children/:id/places', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const rows = await db.all('SELECT * FROM places WHERE child_id = ?', [found.child.id]);
  res.json(rows.map((r) => ({
    id: r.id, childId: r.child_id, name: r.name,
    address: r.address || '', radiusMetres: r.radius_metres,
  })));
});

app.post('/api/children/:id/places', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { name, address, radiusMetres } = req.body || {};
  if (!name || !String(address || '').trim()) {
    return sendErr(res, 400, 'A place needs a name and a street address.');
  }
  const id = uid();
  await db.run('INSERT INTO places (id, child_id, name, address, radius_metres) VALUES (?, ?, ?, ?, ?)', [id, found.child.id, name, String(address).trim(), radiusMetres || 100]);
  // Look the coordinates up in the background, so arrival alerts can
  // work later. They are stored only in the database, never returned
  // by any places endpoint and never shown on any screen. If the
  // lookup fails, the place still saves as an address — it just
  // cannot trigger an arrival alert until it is re-saved.
  geocodeAddress(String(address).trim()).then(async (coords) => {
    if (coords) {
      await db.run('UPDATE places SET latitude = ?, longitude = ? WHERE id = ?', [coords.latitude, coords.longitude, id]);
    }
  }).catch(() => { /* address-only place; no arrival alerts for it */ });
  res.status(201).json({ id, childId: found.child.id, name, address: String(address).trim(), radiusMetres: radiusMetres || 100 });
});

app.patch('/api/places/:id', requireParent, async (req, res) => {
  const row = await db.get('SELECT * FROM places WHERE id = ?', [req.params.id]);
  if (!row || !await childInFamily(req, row.child_id)) return sendErr(res, 404, 'Place not found.');
  const b = req.body || {};
  const sets = [];
  const vals = [];
  if (b.name !== undefined) {
    if (!String(b.name).trim()) return sendErr(res, 400, 'A place needs a name.');
    sets.push('name = ?'); vals.push(String(b.name).trim());
  }
  if (b.address !== undefined) {
    if (!String(b.address).trim()) return sendErr(res, 400, 'A place needs a street address.');
    sets.push('address = ?'); vals.push(String(b.address).trim());
  }
  if (b.radiusMetres !== undefined) {
    if (!Number.isInteger(b.radiusMetres) || b.radiusMetres < 10) return sendErr(res, 400, 'Arrival radius must be 10 metres or more.');
    sets.push('radius_metres = ?'); vals.push(b.radiusMetres);
  }
  if (!sets.length) return sendErr(res, 400, 'Nothing to update.');
  vals.push(req.params.id);
  await db.run(`UPDATE places SET ${sets.join(', ')} WHERE id = ?`, vals);
  // If the address changed, look its coordinates up again in the
  // background so arrival alerts keep working. Never shown anywhere.
  if (b.address !== undefined) {
    geocodeAddress(String(b.address).trim()).then(async (coords) => {
      if (coords) {
        await db.run('UPDATE places SET latitude = ?, longitude = ? WHERE id = ?', [coords.latitude, coords.longitude, req.params.id]);
      }
    }).catch(() => { /* address-only place; no arrival alerts for it */ });
  }
  const updated = await db.get('SELECT * FROM places WHERE id = ?', [req.params.id]);
  res.json({
    id: updated.id, childId: updated.child_id, name: updated.name,
    address: updated.address || '', radiusMetres: updated.radius_metres,
  });
});

app.delete('/api/places/:id', requireParent, async (req, res) => {
  const row = await db.get('SELECT * FROM places WHERE id = ?', [req.params.id]);
  if (!row || !await childInFamily(req, row.child_id)) return sendErr(res, 404, 'Place not found.');
  // Removing a safe place removes its arrival history with it;
  // PostgreSQL cascade fires the permanent-record triggers, so set
  // the restore bypass inside one transaction (see delete child).
  await db.transaction(async (tx) => {
    await tx.raw("SET LOCAL beso.allow_restore = 'on'");
    await tx.run('DELETE FROM places WHERE id = ?', [req.params.id]);
  });
  res.json({ ok: true });
});

// The child's phone can SEE its safe places, but cannot add, change or
// delete them: there is no write endpoint that accepts a child device
// token — POST and DELETE above both require a parent token.
app.get('/api/child/places', async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const device = await childFromDeviceToken(token);
  if (!device) return sendErr(res, 401, 'A paired child device token is required.');
  const rows = await db.all('SELECT * FROM places WHERE child_id = ?', [device.child_id]);
  res.json(rows.map((r) => ({
    id: r.id, childId: r.child_id, name: r.name,
    address: r.address || '', radiusMetres: r.radius_metres,
  })));
});

// ---------------------------------------------------------------- arrivals
// When Mia gets to school, the parent is notified (Shaun, 2026-12-06).
// How it works, kept simple: the child's phone reports its position
// in the background; the server checks it against the safe places'
// coordinates (looked up once when the parent saved the address, and
// never shown anywhere). If the child is inside a place's radius and
// has not already been recorded there in the last hour, an arrival is
// recorded and the parent sees it on the dashboard. No coordinates
// are ever returned to a screen — only the place name, its street
// address, and the time.
async function geocodeAddress(address) {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(address)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const r = await fetch(url, {
      headers: { 'User-Agent': 'ConnectedNotConsumed/0.1 (parent dashboard)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!r.ok) return null;
    const results = await r.json();
    if (!results.length) return null;
    return { latitude: Number(results[0].lat), longitude: Number(results[0].lon) };
  } catch { return null; }
}

function distanceMetres(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

function rowToArrival(r) {
  return {
    id: r.id, childId: r.child_id, childName: r.child_name,
    placeId: r.place_id, placeName: r.place_name, placeAddress: r.place_address,
    arrivedAt: r.arrived_at,
  };
}

async function checkArrival(childId, latitude, longitude) {
  const places = await db.all(
    'SELECT * FROM places WHERE child_id = ? AND latitude IS NOT NULL AND longitude IS NOT NULL',
  [childId]);
  for (const p of places) {
    if (distanceMetres(latitude, longitude, p.latitude, p.longitude) > (p.radius_metres || 100)) continue;
    const recent = await db.get(
      "SELECT id FROM arrivals WHERE child_id = ? AND place_id = ? AND arrived_at >= now() - interval '1 hour'",
    [childId, p.id]);
    if (recent) return null; // Already recorded here in the last hour — no spam.
    const id = uid();
    await db.run('INSERT INTO arrivals (id, child_id, place_id) VALUES (?, ?, ?)', [id, childId, p.id]);
    const row = await db.get(
      `SELECT a.*, c.name AS child_name, p.name AS place_name, p.address AS place_address
       FROM arrivals a JOIN children c ON c.id = a.child_id
       JOIN places p ON p.id = a.place_id WHERE a.id = ?`,
    [id]);
    return rowToArrival(row);
  }
  return null;
}

app.get('/api/arrivals', requireParent, async (req, res) => {
  const family = await familyFor(req);
  if (!family) return res.json([]);
  const { childId } = req.query;
  let sql = `SELECT a.*, c.name AS child_name, p.name AS place_name, p.address AS place_address
             FROM arrivals a JOIN children c ON c.id = a.child_id
             JOIN places p ON p.id = a.place_id
             WHERE c.family_id = ?`;
  const vals = [family.id];
  if (childId) { sql += ' AND a.child_id = ?'; vals.push(childId); }
  sql += ' ORDER BY a.arrived_at DESC LIMIT 50';
  res.json((await db.all(sql, vals)).map(rowToArrival));
});

// Arrival records are permanent too (Shaun, 2026-12-20) — they
// cannot be deleted. Route kept for a clear answer, as with alerts.
app.delete('/api/arrivals/:id', requireParent, async (req, res) => {
  const row = await db.get('SELECT * FROM arrivals WHERE id = ?', [req.params.id]);
  if (!row) return sendErr(res, 404, 'Arrival not found.');
  if (!await childInFamily(req, row.child_id)) return sendErr(res, 404, 'Arrival not found.');
  return sendErr(res, 403, 'Arrival records are permanent and cannot be deleted.');
});

// Test button on the dashboard (labelled as a test): record an arrival
// for a place without needing the child's phone to report a position.
app.post('/api/children/:id/places/:pid/test-arrival', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const place = await db.get('SELECT * FROM places WHERE id = ? AND child_id = ?', [req.params.pid, found.child.id]);
  if (!place) return sendErr(res, 404, 'Place not found.');
  const id = uid();
  await db.run('INSERT INTO arrivals (id, child_id, place_id) VALUES (?, ?, ?)', [id, found.child.id, place.id]);
  const row = await db.get(
    `SELECT a.*, c.name AS child_name, p.name AS place_name, p.address AS place_address
     FROM arrivals a JOIN children c ON c.id = a.child_id
     JOIN places p ON p.id = a.place_id WHERE a.id = ?`,
  [id]);
  res.status(201).json(rowToArrival(row));
});

// ---------------------------------------------------------------- locations
app.post('/api/children/:id/locations', async (req, res) => {
  // Parent token, or the child's own device token.
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = await parentFromToken(token);
  const device = await childFromDeviceToken(token);
  let childId = req.params.id;
  if (parent) {
    if (!await childInFamily({ parent }, childId)) return sendErr(res, 404, 'Child not found.');
  } else if (device) {
    if (device.child_id !== childId) return sendErr(res, 403, 'A device token can only report its own location.');
  } else {
    return sendErr(res, 401, 'Not signed in.');
  }
  const { latitude, longitude } = req.body || {};
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return sendErr(res, 400, 'A location needs latitude and longitude.');
  }
  await pruneOldLocations();
  const id = uid();
  await db.run('INSERT INTO locations (id, child_id, latitude, longitude, recorded_at) VALUES (?, ?, ?, ?, ?)', [id, childId, latitude, longitude, nowIso()]);
  const arrival = await checkArrival(childId, latitude, longitude);
  res.status(201).json({ id, childId, latitude, longitude, recordedAt: nowIso(), arrival });
});

app.get('/api/children/:id/location/latest', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const row = await db.get('SELECT * FROM locations WHERE child_id = ? ORDER BY recorded_at DESC LIMIT 1', [found.child.id]);
  if (!row) return res.json(null);
  res.json({ latitude: row.latitude, longitude: row.longitude, recordedAt: row.recorded_at });
});

app.get('/api/children/:id/locations', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  await pruneOldLocations(); // Locations are kept for 30 days only.
  const days = Math.min(Math.max(Number(req.query.days || 1), 1), 30);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rows = await db.all(
    'SELECT * FROM locations WHERE child_id = ? AND recorded_at >= ? ORDER BY recorded_at DESC LIMIT 500',
  [found.child.id, since]);
  res.json(rows.map((r) => ({ latitude: r.latitude, longitude: r.longitude, recordedAt: r.recorded_at })));
});

// ---------------------------------------------------------------- usage
app.get('/api/children/:id/usage', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const date = req.query.date || todayStr();
  const rows = await db.all(
    'SELECT * FROM usage_daily WHERE child_id = ? AND date = ? ORDER BY minutes_today DESC',
  [found.child.id, date]);
  res.json({
    date,
    totalMinutes: rows.reduce((s, u) => s + u.minutes_today, 0),
    apps: rows.map((u) => ({
      appName: u.app_name, category: u.category, minutesToday: u.minutes_today,
      limitMinutes: u.limit_minutes, lastUsed: u.last_used,
    })),
  });
});

app.get('/api/children/:id/usage/week', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const rows = await db.all(
    `SELECT date, SUM(minutes_today) AS total FROM usage_daily
     WHERE child_id = ? AND date >= (now() AT TIME ZONE 'utc')::date - 6
     GROUP BY date ORDER BY date`,
  [found.child.id]);
  res.json(rows.map((r) => ({ date: r.date, totalMinutes: r.total })));
});

app.post('/api/children/:id/usage', async (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = await parentFromToken(token);
  const device = await childFromDeviceToken(token);
  if (parent) {
    if (!await childInFamily({ parent }, req.params.id)) return sendErr(res, 404, 'Child not found.');
  } else if (device) {
    if (device.child_id !== req.params.id) return sendErr(res, 403, 'A device token can only report its own usage.');
  } else {
    return sendErr(res, 401, 'Not signed in.');
  }
  const { appName, category, minutesToday, limitMinutes, date } = req.body || {};
  if (!appName || !Number.isInteger(minutesToday) || minutesToday < 0) {
    return sendErr(res, 400, 'Usage needs appName and minutesToday (0 or more).');
  }
  const day = date || todayStr();
  await db.run(
    `INSERT INTO usage_daily (id, child_id, date, app_name, category, minutes_today, limit_minutes, last_used)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (child_id, date, app_name) DO UPDATE SET
       minutes_today = EXCLUDED.minutes_today,
       category = EXCLUDED.category,
       limit_minutes = EXCLUDED.limit_minutes,
       last_used = EXCLUDED.last_used`,
  [uid(), req.params.id, day, appName, category || '', minutesToday, limitMinutes ?? null, nowIso()]);
  res.status(201).json({ ok: true, childId: req.params.id, date: day, appName, minutesToday });
});

// Remove an app from a child's Today list (Shaun, 2026-12-06): the
// parent taps Remove next to an app, today's usage row for it is
// deleted so it leaves the list, and its per-app rule is deleted
// too, so it leaves the Per-app rules list as well — the two lists
// stay in sync. (To block an app without removing it, use Block
// under Per-app rules instead.)
app.post('/api/children/:id/usage/remove', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { appName } = req.body || {};
  if (!appName) return sendErr(res, 400, 'An app name is required.');
  await db.run('DELETE FROM usage_daily WHERE child_id = ? AND date = ? AND app_name = ?', [found.child.id, todayStr(), appName]);
  await db.run('DELETE FROM rules WHERE child_id = ? AND app_name = ?', [found.child.id, appName]);
  res.json({ ok: true, childId: found.child.id, appName, removed: true });
});

// Change the time allowed on one app (Shaun, 2026-12-06): the parent
// taps + or − next to an app in the Today list. The step is 5 minutes.
// It updates the per-app rule (created if there is not one yet — that
// is what the child's phone enforces) and today's usage row, so the
// list shows the new limit straight away. A limit of 0 means no time
// allowed on that app.
app.post('/api/children/:id/usage/limit', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { appName, limitMinutes } = req.body || {};
  if (!appName || !Number.isInteger(limitMinutes) || limitMinutes < 0) {
    return sendErr(res, 400, 'An app name and a limit of 0 minutes or more are required.');
  }
  await db.run('UPDATE usage_daily SET limit_minutes = ? WHERE child_id = ? AND date = ? AND app_name = ?', [limitMinutes, found.child.id, todayStr(), appName]);
  const existing = await db.get('SELECT * FROM rules WHERE child_id = ? AND app_name = ?', [found.child.id, appName]);
  if (existing) {
    await db.run("UPDATE rules SET limit_minutes = ?, updated_at = now() WHERE id = ?", [limitMinutes, existing.id]);
  } else {
    await db.run(
      'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, NULL, NULL, ?, ?, FALSE)',
    [uid(), found.child.id, appName, limitMinutes]);
  }
  res.json({ ok: true, childId: found.child.id, appName, limitMinutes });
});

// Reset a child's limits to sensible defaults (Shaun, 2026-12-06):
// daily limit back to 180 minutes (3 hours), YouTube allowed 60
// minutes, every other app unlimited and unblocked. Today's usage
// figures are left alone — only the limits are reset.
app.post('/api/children/:id/usage/reset-limits', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const childId = found.child.id;
  await db.run('UPDATE children SET daily_limit_minutes = 180 WHERE id = ?', [childId]);
  await db.run("UPDATE usage_daily SET limit_minutes = CASE WHEN app_name = 'YouTube' THEN 60 ELSE NULL END WHERE child_id = ? AND date = ?", [childId, todayStr()]);
  await db.run("UPDATE rules SET limit_minutes = CASE WHEN app_name = 'YouTube' THEN 60 ELSE NULL END, blocked = FALSE WHERE child_id = ?", [childId]);
  res.json({ ok: true, childId, dailyLimitMinutes: 180, youTubeLimitMinutes: 60 });
});

// Save the parent's own order for the child's app list (Shaun,
// 2026-12-06): the parent holds an app and moves it up or down, and
// the dashboard sends the whole list in the new order. The live app
// uses the same endpoint with its press-and-hold drag list.
app.post('/api/children/:id/app-order', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { order } = req.body || {};
  if (!Array.isArray(order) || order.some((a) => typeof a !== 'string')) {
    return sendErr(res, 400, 'An order list of app names is required.');
  }
  await db.transaction(async (tx) => {
    await tx.run('DELETE FROM app_order WHERE child_id = ?', [found.child.id]);
    for (let i = 0; i < order.length; i += 1) {
      await tx.run('INSERT INTO app_order (child_id, app_name, sort_order) VALUES (?, ?, ?)',
        [found.child.id, order[i], i]);
    }
  });
  res.json({ ok: true, childId: found.child.id, order });
});

// ---------------------------------------------------------------- pairing
// Server generates the code and stores ONLY its SHA-256 hash — never the
// plain code. 10-minute expiry, 3 attempts, single-use (src/pairing/).
// The child types ONLY the code (Shaun, 2026-12-22): they cannot know
// their childId, so verify looks the pending code up by hash alone.
// childId is still accepted for back-compatibility; when it is given,
// wrong codes count attempts against that child's pending code as
// before. Without it a wrong code cannot be attributed to any child,
// so it gets a generic error and a per-address failure limit below
// stops code guessing. Expiry and single-use are unchanged.
const verifyFailures = new Map(); // ip -> [failure timestamps]
function verifyRateLimited(req) {
  const now = Date.now();
  const recent = (verifyFailures.get(req.ip) || []).filter((t) => now - t < 10 * 60 * 1000);
  verifyFailures.set(req.ip, recent);
  return recent.length >= 20;
}
function recordVerifyFailure(req) {
  const list = verifyFailures.get(req.ip) || [];
  list.push(Date.now());
  verifyFailures.set(req.ip, list);
}

app.post('/api/children/:id/pairing/generate', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  // A fresh code replaces any earlier one still waiting for this
  // child, so only one code per child is ever live.
  await db.run("UPDATE pairing_codes SET status = 'expired' WHERE child_id = ? AND status = 'pending'", [found.child.id]);
  const code = String(Math.floor(100000 + crypto.randomInt(900000)));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const id = uid();
  await db.run(
    'INSERT INTO pairing_codes (id, family_id, child_id, code_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
  [id, found.family.id, found.child.id, codeHash, expiresAt]);
  // The plain code is returned ONCE, to the parent, to read out to the child.
  res.status(201).json({
    pairingId: id, childId: found.child.id, code, formattedCode: `${code.slice(0, 3)} ${code.slice(3)}`,
    expiresAt, attemptsAllowed: 3,
  });
});

// Pairing status for the parent's Pair tab (Shaun, 2026-12-22): the
// dashboard polls this while a code is on screen so the parent sees
// "paired" the moment the child enters it. Never exposes the code or
// its hash — only whether the child is paired and whether a code is
// still waiting, with its expiry.
app.get('/api/children/:id/pairing/status', requireParent, async (req, res) => {
  const found = await childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const pending = await db.get(
    "SELECT expires_at FROM pairing_codes WHERE child_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
  [found.child.id]);
  const codeExpiresAt = pending ? new Date(pending.expires_at).toISOString() : null;
  res.json({
    childId: found.child.id,
    paired: Boolean(found.child.paired),
    pairedAt: found.child.paired_at ? new Date(found.child.paired_at).toISOString() : null,
    codePending: Boolean(pending) && new Date(codeExpiresAt).getTime() > Date.now(),
    codeExpiresAt,
  });
});

app.post('/api/pairing/verify', async (req, res) => {
  const { childId, code } = req.body || {};
  if (!code) return sendErr(res, 400, 'The 6-digit code is required.');
  const clean = String(code).replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(clean)) return sendErr(res, 400, 'The code is 6 numbers — check it and try again.');
  if (verifyRateLimited(req)) {
    return sendErr(res, 429, 'Too many tries. Wait a few minutes, then ask the parent for a new code.');
  }
  const codeHash = crypto.createHash('sha256').update(clean).digest('hex');
  // Code-only lookup by hash; childId, when supplied, narrows it to
  // that child (back-compatible with the original contract).
  const matches = childId
    ? await db.all(
      "SELECT * FROM pairing_codes WHERE child_id = ? AND code_hash = ? AND status = 'pending' ORDER BY created_at DESC",
    [childId, codeHash])
    : await db.all(
      "SELECT * FROM pairing_codes WHERE code_hash = ? AND status = 'pending' ORDER BY created_at DESC",
    [codeHash]);
  // The same 6 digits live for two different children at once is
  // vanishingly unlikely, but never guess which child it belongs to.
  if (new Set(matches.map((m) => m.child_id)).size > 1) {
    recordVerifyFailure(req);
    return sendErr(res, 400, 'That code does not match. Ask the parent for a new code.');
  }
  const row = matches[0];
  // Wrong code: with a childId, count an attempt against that
  // child's most recent pending code, as before. Code-only wrong
  // codes cannot be attributed, so they only feed the rate limit.
  if (!row) {
    recordVerifyFailure(req);
    if (childId) {
      const pending = await db.get(
        "SELECT * FROM pairing_codes WHERE child_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
      [childId]);
      if (pending) {
        const attempts = pending.attempts + 1;
        const exhausted = attempts >= 3;
        await db.run('UPDATE pairing_codes SET attempts = ?, status = ? WHERE id = ?', [attempts, exhausted ? 'expired' : 'pending', pending.id]);
        return sendErr(res, 400, exhausted ? 'Too many attempts. Ask the parent for a new code.' : 'That code does not match. Try again.');
      }
    }
    return sendErr(res, 400, 'That code does not match. Check the numbers and try again, or ask the parent for a new code.');
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await db.run("UPDATE pairing_codes SET status = 'expired' WHERE id = ?", [row.id]);
    recordVerifyFailure(req);
    return sendErr(res, 400, 'That code has expired. Ask the parent for a new code.');
  }
  if (row.attempts >= 3) {
    await db.run("UPDATE pairing_codes SET status = 'expired' WHERE id = ?", [row.id]);
    recordVerifyFailure(req);
    return sendErr(res, 400, 'Too many attempts. Ask the parent for a new code.');
  }
  await db.run("UPDATE pairing_codes SET status = 'accepted' WHERE id = ?", [row.id]);
  await db.run("UPDATE pairing_codes SET status = 'used' WHERE id = ?", [row.id]);
  await db.run('UPDATE children SET paired = TRUE, paired_at = ? WHERE id = ?', [nowIso(), row.child_id]);
  const deviceToken = await createDeviceToken(row.child_id, row.family_id);
  const child = await db.get('SELECT name FROM children WHERE id = ?', [row.child_id]);
  res.json({
    ok: true, childId: row.child_id, childName: child ? child.name : '',
    familyId: row.family_id, deviceToken,
    message: 'Paired. Next: turn on permissions on the child’s phone with the parent present — see the setup guide.',
  });
});

// ---------------------------------------------------------------- errors
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error.' });
});

(async () => {
  try {
    await init();
    seeded = await seedIfEmpty();
  } catch (err) {
    // A database that is not running / wrong password is a setup
    // problem, not a crash: say what to check, in plain English,
    // with no stack trace.
    if (err.friendly) {
      console.error(`\nBeso could not start.\n\n${err.message}\n`);
    } else {
      console.error('Failed to start the database:', err);
    }
    process.exit(1);
  }
  app.listen(PORT, HOST, () => {
    console.log(`Beso local backend running at http://${HOST}:${PORT}/`);
    console.log(`Dashboard: http://${HOST}:${PORT}/`);
    console.log(`Database: ${describe()}`);
    if (seeded) {
      console.log('Seeded demo data (first run). Demo login: demo@connectednotconsumed.app / demo1234');
      console.log('Delete the demo account before any real use — see server/README.md.');
    }
  });
})();
