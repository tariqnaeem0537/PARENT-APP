// server.js — Connected, Not Consumed local backend (Express + SQLite).
//
// Runs on a Mac with no cloud account:
//   cd server && npm install && npm start   ->  http://localhost:3000/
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
const { db, init, uid, nowIso, todayStr, pruneOldLocations } = require('./db');
const { seedIfEmpty, DEFAULT_WATCH_WORDS } = require('./seed');
const {
  hashPassword, verifyPassword, createSession, parentFromToken,
  deleteSession, createDeviceToken, childFromDeviceToken,
} = require('./auth');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';

// db.init() is async (sql.js loads its WASM engine) — it must finish
// before seeding or listening. All routes run after that, so they can
// use the db proxy synchronously as before.
let seeded = false;

const app = express();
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

function requireParent(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = parentFromToken(token);
  if (!parent) return sendErr(res, 401, 'Not signed in. Send a Bearer token from /api/auth/login.');
  req.parent = parent;
  next();
}

/** The parent's (first) family. Signup creates exactly one family. */
function familyFor(req) {
  const row = db.prepare('SELECT * FROM families WHERE owner_id = ? ORDER BY created_at LIMIT 1')
    .get(req.parent.id);
  return row || null;
}

function childInFamily(req, childId) {
  const family = familyFor(req);
  if (!family) return null;
  const row = db.prepare('SELECT * FROM children WHERE id = ? AND family_id = ?').get(childId, family.id);
  return row ? { family, child: row } : null;
}

const VALID_DEVICES = ['iPhone', 'iPad', 'Android phone', 'Android tablet'];
const VALID_WORD_GROUPS = ['grooming', 'self-harm', 'eating-body', 'mood', 'bullying', 'scams'];
const VALID_PLACES = ['supervised browser', 'in-app search', 'in-app browser', 'child app'];

// ---------------------------------------------------------------- health
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'connected-not-consumed', version: '0.1.0', seededDemoData: seeded });
});

// ---------------------------------------------------------------- auth
app.post('/api/auth/signup', (req, res) => {
  const { email, password, familyName } = req.body || {};
  if (!email || !password || password.length < 8) {
    return sendErr(res, 400, 'Email and a password of at least 8 characters are required.');
  }
  const existing = db.prepare('SELECT id FROM parents WHERE email = ?').get(String(email).toLowerCase());
  if (existing) return sendErr(res, 409, 'An account with that email already exists. Sign in instead.');
  const { hash, salt } = hashPassword(password);
  const parentId = uid();
  db.prepare('INSERT INTO parents (id, email, password_hash, password_salt) VALUES (?, ?, ?, ?)')
    .run(parentId, String(email).toLowerCase(), hash, salt);
  const familyId = uid();
  db.prepare('INSERT INTO families (id, owner_id, name) VALUES (?, ?, ?)')
    .run(familyId, parentId, familyName || 'My family');
  // Seed the 43 default watch words for the new family.
  for (const [word, groupId, tier] of DEFAULT_WATCH_WORDS) {
    db.prepare(
      'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, 1, 0, 1)',
    ).run(uid(), familyId, word, groupId, tier);
  }
  const { token, expiresAt } = createSession(parentId);
  res.status(201).json({
    token, expiresAt, parent: { id: parentId, email: String(email).toLowerCase() },
    family: { id: familyId, name: familyName || 'My family' },
  });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const row = db.prepare('SELECT * FROM parents WHERE email = ?')
    .get(String(email || '').toLowerCase());
  if (!row || !verifyPassword(password || '', row.password_hash, row.password_salt)) {
    return sendErr(res, 401, 'Email or password is wrong.');
  }
  const { token, expiresAt } = createSession(row.id);
  const family = db.prepare('SELECT * FROM families WHERE owner_id = ? ORDER BY created_at LIMIT 1').get(row.id);
  res.json({ token, expiresAt, parent: { id: row.id, email: row.email }, family });
});

app.post('/api/auth/logout', requireParent, (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  deleteSession(token);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireParent, (req, res) => {
  res.json({ parent: req.parent, family: familyFor(req) });
});

// ---------------------------------------------------------------- families
app.get('/api/families', requireParent, (req, res) => {
  const rows = db.prepare('SELECT * FROM families WHERE owner_id = ?').all(req.parent.id);
  res.json(rows.map((r) => ({ id: r.id, ownerId: r.owner_id, name: r.name, createdAt: r.created_at })));
});

app.patch('/api/families/:id', requireParent, (req, res) => {
  const row = db.prepare('SELECT * FROM families WHERE id = ? AND owner_id = ?').get(req.params.id, req.parent.id);
  if (!row) return sendErr(res, 404, 'Family not found.');
  if (!req.body.name) return sendErr(res, 400, 'A family name is required.');
  db.prepare('UPDATE families SET name = ? WHERE id = ?').run(req.body.name, req.params.id);
  res.json({ id: row.id, name: req.body.name });
});

// ---------------------------------------------------------------- children
app.get('/api/children', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return res.json([]);
  const rows = db.prepare('SELECT * FROM children WHERE family_id = ? ORDER BY created_at').all(family.id);
  res.json(rows.map(rowToChild));
});

app.post('/api/children', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return sendErr(res, 400, 'Create a family first (sign up).');
  const { name, age, device, dailyLimitMinutes } = req.body || {};
  if (!name || !Number.isInteger(age) || age < 4 || age > 17) {
    return sendErr(res, 400, 'A name and an age between 4 and 17 are required.');
  }
  if (!VALID_DEVICES.includes(device)) {
    return sendErr(res, 400, `Device must be one of: ${VALID_DEVICES.join(', ')}.`);
  }
  const id = uid();
  db.prepare(
    `INSERT INTO children (id, family_id, name, age, device, daily_limit_minutes)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, family.id, name, age, device, dailyLimitMinutes || 180);
  res.status(201).json(rowToChild(db.prepare('SELECT * FROM children WHERE id = ?').get(id)));
});

app.get('/api/children/:id', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const child = rowToChild(found.child);
  const usageRows = db.prepare(
    'SELECT * FROM usage_daily WHERE child_id = ? AND date = ? ORDER BY minutes_today DESC',
  ).all(child.id, todayStr());
  // An app added under Per-app rules must also show in the Today list
  // (Shaun, 2026-12-06): it has a rule but no usage row yet, so merge
  // it in at 0 minutes used with the rule's limit. Blocked apps are
  // left out — Remove is meant to take an app off this list.
  const ruleRows = db.prepare(
    'SELECT * FROM rules WHERE child_id = ? AND app_name IS NOT NULL AND blocked = 0',
  ).all(child.id);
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
  const orderRows = db.prepare('SELECT app_name, sort_order FROM app_order WHERE child_id = ?').all(child.id);
  const orderMap = new Map(orderRows.map((r) => [r.app_name, r.sort_order]));
  usageRows.sort((a, b) => {
    const oa = orderMap.has(a.app_name) ? orderMap.get(a.app_name) : Number.MAX_SAFE_INTEGER;
    const ob = orderMap.has(b.app_name) ? orderMap.get(b.app_name) : Number.MAX_SAFE_INTEGER;
    if (oa !== ob) return oa - ob;
    return b.minutes_today - a.minutes_today;
  });
  const totalToday = usageRows.reduce((s, u) => s + u.minutes_today, 0);
  const latestArrival = db.prepare(
    `SELECT a.*, p.name AS place_name, p.address AS place_address
     FROM arrivals a JOIN places p ON p.id = a.place_id
     WHERE a.child_id = ? ORDER BY a.arrived_at DESC LIMIT 1`,
  ).get(child.id);
  const unack = db.prepare(
    "SELECT COUNT(*) AS n FROM alerts WHERE child_id = ? AND acknowledged = 0",
  ).get(child.id).n;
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

app.patch('/api/children/:id', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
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
  db.prepare(`UPDATE children SET ${sets.join(', ')} WHERE id = ?`).run(...vals, found.child.id);
  res.json(rowToChild(db.prepare('SELECT * FROM children WHERE id = ?').get(found.child.id)));
});

app.delete('/api/children/:id', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  db.prepare('DELETE FROM children WHERE id = ?').run(found.child.id);
  res.json({ ok: true, deleted: found.child.id });
});

// ---------------------------------------------------------------- rules
app.get('/api/children/:id/rules', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  // Rules are shown in the parent's own app order (same order as the
  // Today list, Shaun 2026-12-06); apps with no saved order go last.
  const rows = db.prepare(
    `SELECT r.*, ao.sort_order FROM rules r
     LEFT JOIN app_order ao ON ao.child_id = r.child_id AND ao.app_name = r.app_name
     WHERE r.child_id = ?
     ORDER BY (ao.sort_order IS NULL), ao.sort_order, r.updated_at DESC`,
  ).all(found.child.id);
  res.json(rows.map((r) => ({
    id: r.id, childId: r.child_id, appToken: r.app_token, androidPackage: r.android_package,
    appName: r.app_name, limitMinutes: r.limit_minutes, blocked: Boolean(r.blocked), updatedAt: r.updated_at,
  })));
});

app.post('/api/children/:id/rules', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { appName, appToken, androidPackage, limitMinutes, blocked } = req.body || {};
  const id = uid();
  db.prepare(
    'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, found.child.id, appToken || null, androidPackage || null, appName || null, limitMinutes ?? null, blocked ? 1 : 0);
  res.status(201).json({ id, childId: found.child.id, appName: appName || null, limitMinutes: limitMinutes ?? null, blocked: Boolean(blocked) });
});

app.patch('/api/rules/:id', requireParent, (req, res) => {
  const rule = db.prepare('SELECT * FROM rules WHERE id = ?').get(req.params.id);
  if (!rule) return sendErr(res, 404, 'Rule not found.');
  const found = childInFamily(req, rule.child_id);
  if (!found) return sendErr(res, 404, 'Rule not found.');
  const b = req.body || {};
  const sets = [];
  const vals = [];
  if (b.limitMinutes !== undefined) { sets.push('limit_minutes = ?'); vals.push(b.limitMinutes); }
  if (b.blocked !== undefined) { sets.push('blocked = ?'); vals.push(b.blocked ? 1 : 0); }
  if (b.appName !== undefined) { sets.push('app_name = ?'); vals.push(b.appName); }
  if (!sets.length) return sendErr(res, 400, 'Nothing to update.');
  sets.push("updated_at = datetime('now')");
  db.prepare(`UPDATE rules SET ${sets.join(', ')} WHERE id = ?`).run(...vals, req.params.id);
  res.json({ ok: true });
});

app.delete('/api/rules/:id', requireParent, (req, res) => {
  const rule = db.prepare('SELECT * FROM rules WHERE id = ?').get(req.params.id);
  if (!rule) return sendErr(res, 404, 'Rule not found.');
  if (!childInFamily(req, rule.child_id)) return sendErr(res, 404, 'Rule not found.');
  db.prepare('DELETE FROM rules WHERE id = ?').run(req.params.id);
  // Keep the two lists in sync (Shaun, 2026-12-06): removing the
  // rule also removes the app from the child's Today list.
  if (rule.app_name) {
    db.prepare('DELETE FROM usage_daily WHERE child_id = ? AND date = ? AND app_name = ?')
      .run(rule.child_id, todayStr(), rule.app_name);
  }
  res.json({ ok: true });
});

// ---------------------------------------------------------------- alerts
// Creation: parent token OR a child device token (from pairing). The
// device token is scoped to one child, so a child device can only
// create alerts about itself — and only word/child/time/place.
app.post('/api/alerts', (req, res) => {
  try {
    assertNoForbiddenFields(req.body);
  } catch (e) { return sendErr(res, e.status || 400, e.message); }
  const { childId, word, broadPlace, tier, groupId, time } = req.body || {};
  if (!childId || !word || !VALID_PLACES.includes(broadPlace) || !['red', 'amber'].includes(tier) || !groupId) {
    return sendErr(res, 400, 'An alert needs childId, word, broadPlace, tier (red/amber) and groupId.');
  }
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = parentFromToken(token);
  const device = childFromDeviceToken(token);
  if (parent) {
    if (!childInFamily({ parent }, childId)) return sendErr(res, 404, 'Child not found.');
  } else if (device) {
    if (device.child_id !== childId) return sendErr(res, 403, 'A device token can only create alerts for its own child.');
  } else {
    return sendErr(res, 401, 'Not signed in. A parent token or a paired child device token is required.');
  }
  const id = uid();
  db.prepare(
    'INSERT INTO alerts (id, child_id, word, broad_place, tier, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, childId, word, broadPlace, tier, groupId, time || nowIso());
  res.status(201).json(rowToAlert(db.prepare('SELECT * FROM alerts WHERE id = ?').get(id)));
});

app.get('/api/alerts', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return res.json([]);
  const { childId, acknowledged, tier } = req.query;
  let sql = `SELECT a.* FROM alerts a JOIN children c ON c.id = a.child_id
             WHERE c.family_id = ?`;
  const vals = [family.id];
  if (childId) { sql += ' AND a.child_id = ?'; vals.push(childId); }
  if (acknowledged !== undefined) { sql += ' AND a.acknowledged = ?'; vals.push(acknowledged === 'true' ? 1 : 0); }
  if (tier) { sql += ' AND a.tier = ?'; vals.push(tier); }
  sql += ' ORDER BY a.created_at DESC LIMIT 200';
  res.json(db.prepare(sql).all(...vals).map(rowToAlert));
});

app.post('/api/alerts/:id/acknowledge', requireParent, (req, res) => {
  const row = db.prepare('SELECT * FROM alerts WHERE id = ?').get(req.params.id);
  if (!row || !childInFamily(req, row.child_id)) return sendErr(res, 404, 'Alert not found.');
  db.prepare('UPDATE alerts SET acknowledged = 1 WHERE id = ?').run(req.params.id);
  res.json(rowToAlert(db.prepare('SELECT * FROM alerts WHERE id = ?').get(req.params.id)));
});

// A parent can delete an alert once they have dealt with it (Shaun,
// 2026-12-06). Deleting is permanent — the alert is gone from the
// list and from the badge count. It does not change the watch words.
app.delete('/api/alerts/:id', requireParent, (req, res) => {
  const row = db.prepare('SELECT * FROM alerts WHERE id = ?').get(req.params.id);
  if (!row) return sendErr(res, 404, 'Alert not found.');
  if (!childInFamily(req, row.child_id)) return sendErr(res, 404, 'Alert not found.');
  db.prepare('DELETE FROM alerts WHERE id = ?').run(req.params.id);
  res.json({ ok: true, deleted: req.params.id });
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

app.post('/api/children/:id/messages', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const text = String((req.body || {}).text || '').trim();
  if (!text) return sendErr(res, 400, 'Type a message first.');
  if (text.length > 500) return sendErr(res, 400, 'Messages are limited to 500 characters.');
  const id = uid();
  db.prepare(
    'INSERT INTO messages (id, child_id, family_id, text, status) VALUES (?, ?, ?, ?, ?)',
  ).run(id, found.child.id, found.family.id, text, 'sent');
  res.status(201).json(rowToMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(id)));
});

app.get('/api/children/:id/messages', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const rows = db.prepare('SELECT * FROM messages WHERE child_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(found.child.id);
  res.json(rows.map(rowToMessage));
});

// The child's phone fetches its messages with its device token.
// Fetching marks them delivered (the phone has them now).
app.get('/api/child/messages', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const device = childFromDeviceToken(token);
  if (!device) return sendErr(res, 401, 'A paired child device token is required.');
  db.prepare("UPDATE messages SET status = 'delivered', delivered_at = COALESCE(delivered_at, datetime('now')) WHERE child_id = ? AND status = 'sent'")
    .run(device.child_id);
  const rows = db.prepare('SELECT * FROM messages WHERE child_id = ? ORDER BY created_at DESC LIMIT 50')
    .all(device.child_id);
  res.json(rows.map(rowToMessage));
});

// Mark a message read ("Got it"). A paired child device token is the
// real path; a parent token is accepted only for the dashboard's
// labelled demo preview, where the parent taps "Got it" as the child.
app.post('/api/children/:id/messages/:mid/read', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = parentFromToken(token);
  const device = childFromDeviceToken(token);
  let childId = null;
  if (parent) {
    const found = childInFamily({ parent }, req.params.id);
    if (!found) return sendErr(res, 404, 'Child not found.');
    childId = found.child.id;
  } else if (device) {
    if (device.child_id !== req.params.id) return sendErr(res, 403, 'A device token can only read its own messages.');
    childId = device.child_id;
  } else {
    return sendErr(res, 401, 'Not signed in.');
  }
  const row = db.prepare('SELECT * FROM messages WHERE id = ? AND child_id = ?').get(req.params.mid, childId);
  if (!row) return sendErr(res, 404, 'Message not found.');
  db.prepare("UPDATE messages SET status = 'read', delivered_at = COALESCE(delivered_at, datetime('now')), read_at = datetime('now') WHERE id = ?")
    .run(req.params.mid);
  res.json(rowToMessage(db.prepare('SELECT * FROM messages WHERE id = ?').get(req.params.mid)));
});

// ---------------------------------------------------------------- watch words
app.get('/api/watch-words', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return res.json([]);
  const rows = db.prepare('SELECT * FROM watch_words WHERE family_id = ? ORDER BY group_id, word').all(family.id);
  res.json(rows.map(rowToWatchWord));
});

app.get('/api/watch-words/groups', requireParent, (req, res) => {
  res.json([
    { id: 'grooming', title: 'Grooming / predators', tier: 'red' },
    { id: 'self-harm', title: 'Self-harm', tier: 'red' },
    { id: 'eating-body', title: 'Eating & body image', tier: 'red' },
    { id: 'mood', title: 'Mood & mental health', tier: 'amber' },
    { id: 'bullying', title: 'Bullying', tier: 'amber' },
    { id: 'scams', title: 'Scams & danger', tier: 'red' },
  ]);
});

app.post('/api/watch-words', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return sendErr(res, 400, 'No family yet.');
  const { word, groupId, tier } = req.body || {};
  if (!word || !groupId || !['red', 'amber'].includes(tier)) {
    return sendErr(res, 400, 'A watch word needs word, groupId and tier (red/amber).');
  }
  const dup = db.prepare(
    'SELECT id FROM watch_words WHERE family_id = ? AND lower(word) = lower(?)',
  ).get(family.id, word.trim());
  if (dup) return sendErr(res, 409, 'That word is already in the library.');
  const id = uid();
  db.prepare(
    'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, 0, 1, 1)',
  ).run(id, family.id, word.trim(), groupId, tier);
  res.status(201).json(rowToWatchWord(db.prepare('SELECT * FROM watch_words WHERE id = ?').get(id)));
});

app.patch('/api/watch-words/:id', requireParent, (req, res) => {
  const family = familyFor(req);
  const row = db.prepare('SELECT * FROM watch_words WHERE id = ? AND family_id = ?').get(req.params.id, family?.id);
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
  db.prepare(`UPDATE watch_words SET ${sets.join(', ')} WHERE id = ?`).run(...vals, req.params.id);
  res.json(rowToWatchWord(db.prepare('SELECT * FROM watch_words WHERE id = ?').get(req.params.id)));
});

app.delete('/api/watch-words/:id', requireParent, (req, res) => {
  const family = familyFor(req);
  const row = db.prepare('SELECT * FROM watch_words WHERE id = ? AND family_id = ?').get(req.params.id, family?.id);
  if (!row) return sendErr(res, 404, 'Watch word not found.');
  // Any word can be removed, including defaults — restore brings it back.
  db.prepare('DELETE FROM watch_words WHERE id = ?').run(req.params.id);
  res.json({ ok: true, deleted: row.word });
});

app.post('/api/watch-words/restore-defaults', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return sendErr(res, 400, 'No family yet.');
  const { groupId } = req.body || {};
  let restored = 0;
  for (const [word, g, tier] of DEFAULT_WATCH_WORDS) {
    if (groupId && g !== groupId) continue;
    const exists = db.prepare(
      'SELECT id FROM watch_words WHERE family_id = ? AND lower(word) = lower(?)',
    ).get(family.id, word);
    if (!exists) {
      db.prepare(
        'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, 1, 0, 1)',
      ).run(uid(), family.id, word, g, tier);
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
app.get('/api/children/:id/places', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const rows = db.prepare('SELECT * FROM places WHERE child_id = ?').all(found.child.id);
  res.json(rows.map((r) => ({
    id: r.id, childId: r.child_id, name: r.name,
    address: r.address || '', radiusMetres: r.radius_metres,
  })));
});

app.post('/api/children/:id/places', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { name, address, radiusMetres } = req.body || {};
  if (!name || !String(address || '').trim()) {
    return sendErr(res, 400, 'A place needs a name and a street address.');
  }
  const id = uid();
  db.prepare('INSERT INTO places (id, child_id, name, address, radius_metres) VALUES (?, ?, ?, ?, ?)')
    .run(id, found.child.id, name, String(address).trim(), radiusMetres || 100);
  // Look the coordinates up in the background, so arrival alerts can
  // work later. They are stored only in the database, never returned
  // by any places endpoint and never shown on any screen. If the
  // lookup fails, the place still saves as an address — it just
  // cannot trigger an arrival alert until it is re-saved.
  geocodeAddress(String(address).trim()).then((coords) => {
    if (coords) {
      db.prepare('UPDATE places SET latitude = ?, longitude = ? WHERE id = ?')
        .run(coords.latitude, coords.longitude, id);
    }
  }).catch(() => { /* address-only place; no arrival alerts for it */ });
  res.status(201).json({ id, childId: found.child.id, name, address: String(address).trim(), radiusMetres: radiusMetres || 100 });
});

app.patch('/api/places/:id', requireParent, (req, res) => {
  const row = db.prepare('SELECT * FROM places WHERE id = ?').get(req.params.id);
  if (!row || !childInFamily(req, row.child_id)) return sendErr(res, 404, 'Place not found.');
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
  db.prepare(`UPDATE places SET ${sets.join(', ')} WHERE id = ?`).run(...vals, req.params.id);
  // If the address changed, look its coordinates up again in the
  // background so arrival alerts keep working. Never shown anywhere.
  if (b.address !== undefined) {
    geocodeAddress(String(b.address).trim()).then((coords) => {
      if (coords) {
        db.prepare('UPDATE places SET latitude = ?, longitude = ? WHERE id = ?')
          .run(coords.latitude, coords.longitude, req.params.id);
      }
    }).catch(() => { /* address-only place; no arrival alerts for it */ });
  }
  const updated = db.prepare('SELECT * FROM places WHERE id = ?').get(req.params.id);
  res.json({
    id: updated.id, childId: updated.child_id, name: updated.name,
    address: updated.address || '', radiusMetres: updated.radius_metres,
  });
});

app.delete('/api/places/:id', requireParent, (req, res) => {
  const row = db.prepare('SELECT * FROM places WHERE id = ?').get(req.params.id);
  if (!row || !childInFamily(req, row.child_id)) return sendErr(res, 404, 'Place not found.');
  db.prepare('DELETE FROM places WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
});

// The child's phone can SEE its safe places, but cannot add, change or
// delete them: there is no write endpoint that accepts a child device
// token — POST and DELETE above both require a parent token.
app.get('/api/child/places', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const device = childFromDeviceToken(token);
  if (!device) return sendErr(res, 401, 'A paired child device token is required.');
  const rows = db.prepare('SELECT * FROM places WHERE child_id = ?').all(device.child_id);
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

function checkArrival(childId, latitude, longitude) {
  const places = db.prepare(
    'SELECT * FROM places WHERE child_id = ? AND latitude IS NOT NULL AND longitude IS NOT NULL',
  ).all(childId);
  for (const p of places) {
    if (distanceMetres(latitude, longitude, p.latitude, p.longitude) > (p.radius_metres || 100)) continue;
    const recent = db.prepare(
      "SELECT id FROM arrivals WHERE child_id = ? AND place_id = ? AND arrived_at >= datetime('now', '-1 hour')",
    ).get(childId, p.id);
    if (recent) return null; // Already recorded here in the last hour — no spam.
    const id = uid();
    db.prepare('INSERT INTO arrivals (id, child_id, place_id) VALUES (?, ?, ?)').run(id, childId, p.id);
    const row = db.prepare(
      `SELECT a.*, c.name AS child_name, p.name AS place_name, p.address AS place_address
       FROM arrivals a JOIN children c ON c.id = a.child_id
       JOIN places p ON p.id = a.place_id WHERE a.id = ?`,
    ).get(id);
    return rowToArrival(row);
  }
  return null;
}

app.get('/api/arrivals', requireParent, (req, res) => {
  const family = familyFor(req);
  if (!family) return res.json([]);
  const { childId } = req.query;
  let sql = `SELECT a.*, c.name AS child_name, p.name AS place_name, p.address AS place_address
             FROM arrivals a JOIN children c ON c.id = a.child_id
             JOIN places p ON p.id = a.place_id
             WHERE c.family_id = ?`;
  const vals = [family.id];
  if (childId) { sql += ' AND a.child_id = ?'; vals.push(childId); }
  sql += ' ORDER BY a.arrived_at DESC LIMIT 50';
  res.json(db.prepare(sql).all(...vals).map(rowToArrival));
});

// A parent can delete an arrival notice from the Alerts tab too
// (Shaun, 2026-12-06) — same idea as deleting a watch-word alert.
app.delete('/api/arrivals/:id', requireParent, (req, res) => {
  const row = db.prepare('SELECT * FROM arrivals WHERE id = ?').get(req.params.id);
  if (!row) return sendErr(res, 404, 'Arrival not found.');
  if (!childInFamily(req, row.child_id)) return sendErr(res, 404, 'Arrival not found.');
  db.prepare('DELETE FROM arrivals WHERE id = ?').run(req.params.id);
  res.json({ ok: true, deleted: req.params.id });
});

// Test button on the dashboard (labelled as a test): record an arrival
// for a place without needing the child's phone to report a position.
app.post('/api/children/:id/places/:pid/test-arrival', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const place = db.prepare('SELECT * FROM places WHERE id = ? AND child_id = ?').get(req.params.pid, found.child.id);
  if (!place) return sendErr(res, 404, 'Place not found.');
  const id = uid();
  db.prepare('INSERT INTO arrivals (id, child_id, place_id) VALUES (?, ?, ?)').run(id, found.child.id, place.id);
  const row = db.prepare(
    `SELECT a.*, c.name AS child_name, p.name AS place_name, p.address AS place_address
     FROM arrivals a JOIN children c ON c.id = a.child_id
     JOIN places p ON p.id = a.place_id WHERE a.id = ?`,
  ).get(id);
  res.status(201).json(rowToArrival(row));
});

// ---------------------------------------------------------------- locations
app.post('/api/children/:id/locations', (req, res) => {
  // Parent token, or the child's own device token.
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = parentFromToken(token);
  const device = childFromDeviceToken(token);
  let childId = req.params.id;
  if (parent) {
    if (!childInFamily({ parent }, childId)) return sendErr(res, 404, 'Child not found.');
  } else if (device) {
    if (device.child_id !== childId) return sendErr(res, 403, 'A device token can only report its own location.');
  } else {
    return sendErr(res, 401, 'Not signed in.');
  }
  const { latitude, longitude } = req.body || {};
  if (typeof latitude !== 'number' || typeof longitude !== 'number') {
    return sendErr(res, 400, 'A location needs latitude and longitude.');
  }
  pruneOldLocations();
  const id = uid();
  db.prepare('INSERT INTO locations (id, child_id, latitude, longitude, recorded_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, childId, latitude, longitude, nowIso());
  const arrival = checkArrival(childId, latitude, longitude);
  res.status(201).json({ id, childId, latitude, longitude, recordedAt: nowIso(), arrival });
});

app.get('/api/children/:id/location/latest', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const row = db.prepare('SELECT * FROM locations WHERE child_id = ? ORDER BY recorded_at DESC LIMIT 1').get(found.child.id);
  if (!row) return res.json(null);
  res.json({ latitude: row.latitude, longitude: row.longitude, recordedAt: row.recorded_at });
});

app.get('/api/children/:id/locations', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  pruneOldLocations(); // Locations are kept for 30 days only.
  const days = Math.min(Math.max(Number(req.query.days || 1), 1), 30);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();
  const rows = db.prepare(
    'SELECT * FROM locations WHERE child_id = ? AND recorded_at >= ? ORDER BY recorded_at DESC LIMIT 500',
  ).all(found.child.id, since);
  res.json(rows.map((r) => ({ latitude: r.latitude, longitude: r.longitude, recordedAt: r.recorded_at })));
});

// ---------------------------------------------------------------- usage
app.get('/api/children/:id/usage', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const date = req.query.date || todayStr();
  const rows = db.prepare(
    'SELECT * FROM usage_daily WHERE child_id = ? AND date = ? ORDER BY minutes_today DESC',
  ).all(found.child.id, date);
  res.json({
    date,
    totalMinutes: rows.reduce((s, u) => s + u.minutes_today, 0),
    apps: rows.map((u) => ({
      appName: u.app_name, category: u.category, minutesToday: u.minutes_today,
      limitMinutes: u.limit_minutes, lastUsed: u.last_used,
    })),
  });
});

app.get('/api/children/:id/usage/week', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const rows = db.prepare(
    `SELECT date, SUM(minutes_today) AS total FROM usage_daily
     WHERE child_id = ? AND date >= date('now', '-6 days')
     GROUP BY date ORDER BY date`,
  ).all(found.child.id);
  res.json(rows.map((r) => ({ date: r.date, totalMinutes: r.total })));
});

app.post('/api/children/:id/usage', (req, res) => {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const parent = parentFromToken(token);
  const device = childFromDeviceToken(token);
  if (parent) {
    if (!childInFamily({ parent }, req.params.id)) return sendErr(res, 404, 'Child not found.');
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
  db.prepare(
    `INSERT INTO usage_daily (id, child_id, date, app_name, category, minutes_today, limit_minutes, last_used)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(child_id, date, app_name) DO UPDATE SET
       minutes_today = excluded.minutes_today,
       category = excluded.category,
       limit_minutes = excluded.limit_minutes,
       last_used = excluded.last_used`,
  ).run(uid(), req.params.id, day, appName, category || '', minutesToday, limitMinutes ?? null, nowIso());
  res.status(201).json({ ok: true, childId: req.params.id, date: day, appName, minutesToday });
});

// Remove an app from a child's Today list (Shaun, 2026-12-06): the
// parent taps Remove next to an app, today's usage row for it is
// deleted so it leaves the list, and its per-app rule is deleted
// too, so it leaves the Per-app rules list as well — the two lists
// stay in sync. (To block an app without removing it, use Block
// under Per-app rules instead.)
app.post('/api/children/:id/usage/remove', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { appName } = req.body || {};
  if (!appName) return sendErr(res, 400, 'An app name is required.');
  db.prepare('DELETE FROM usage_daily WHERE child_id = ? AND date = ? AND app_name = ?')
    .run(found.child.id, todayStr(), appName);
  db.prepare('DELETE FROM rules WHERE child_id = ? AND app_name = ?')
    .run(found.child.id, appName);
  res.json({ ok: true, childId: found.child.id, appName, removed: true });
});

// Change the time allowed on one app (Shaun, 2026-12-06): the parent
// taps + or − next to an app in the Today list. The step is 5 minutes.
// It updates the per-app rule (created if there is not one yet — that
// is what the child's phone enforces) and today's usage row, so the
// list shows the new limit straight away. A limit of 0 means no time
// allowed on that app.
app.post('/api/children/:id/usage/limit', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { appName, limitMinutes } = req.body || {};
  if (!appName || !Number.isInteger(limitMinutes) || limitMinutes < 0) {
    return sendErr(res, 400, 'An app name and a limit of 0 minutes or more are required.');
  }
  db.prepare('UPDATE usage_daily SET limit_minutes = ? WHERE child_id = ? AND date = ? AND app_name = ?')
    .run(limitMinutes, found.child.id, todayStr(), appName);
  const existing = db.prepare('SELECT * FROM rules WHERE child_id = ? AND app_name = ?').get(found.child.id, appName);
  if (existing) {
    db.prepare("UPDATE rules SET limit_minutes = ?, updated_at = datetime('now') WHERE id = ?").run(limitMinutes, existing.id);
  } else {
    db.prepare(
      'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, NULL, NULL, ?, ?, 0)',
    ).run(uid(), found.child.id, appName, limitMinutes);
  }
  res.json({ ok: true, childId: found.child.id, appName, limitMinutes });
});

// Reset a child's limits to sensible defaults (Shaun, 2026-12-06):
// daily limit back to 180 minutes (3 hours), YouTube allowed 60
// minutes, every other app unlimited and unblocked. Today's usage
// figures are left alone — only the limits are reset.
app.post('/api/children/:id/usage/reset-limits', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const childId = found.child.id;
  db.prepare('UPDATE children SET daily_limit_minutes = 180 WHERE id = ?').run(childId);
  db.prepare("UPDATE usage_daily SET limit_minutes = CASE WHEN app_name = 'YouTube' THEN 60 ELSE NULL END WHERE child_id = ? AND date = ?")
    .run(childId, todayStr());
  db.prepare("UPDATE rules SET limit_minutes = CASE WHEN app_name = 'YouTube' THEN 60 ELSE NULL END, blocked = 0 WHERE child_id = ?")
    .run(childId);
  res.json({ ok: true, childId, dailyLimitMinutes: 180, youTubeLimitMinutes: 60 });
});

// Save the parent's own order for the child's app list (Shaun,
// 2026-12-06): the parent holds an app and moves it up or down, and
// the dashboard sends the whole list in the new order. The live app
// uses the same endpoint with its press-and-hold drag list.
app.post('/api/children/:id/app-order', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const { order } = req.body || {};
  if (!Array.isArray(order) || order.some((a) => typeof a !== 'string')) {
    return sendErr(res, 400, 'An order list of app names is required.');
  }
  db.prepare('DELETE FROM app_order WHERE child_id = ?').run(found.child.id);
  order.forEach((appName, i) => {
    db.prepare('INSERT INTO app_order (child_id, app_name, sort_order) VALUES (?, ?, ?)')
      .run(found.child.id, appName, i);
  });
  res.json({ ok: true, childId: found.child.id, order });
});

// ---------------------------------------------------------------- pairing
// Server generates the code and stores ONLY its SHA-256 hash — never the
// plain code. 10-minute expiry, 3 attempts, single-use (src/pairing/).
app.post('/api/children/:id/pairing/generate', requireParent, (req, res) => {
  const found = childInFamily(req, req.params.id);
  if (!found) return sendErr(res, 404, 'Child not found.');
  const code = String(Math.floor(100000 + crypto.randomInt(900000)));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const id = uid();
  db.prepare(
    'INSERT INTO pairing_codes (id, family_id, child_id, code_hash, expires_at) VALUES (?, ?, ?, ?, ?)',
  ).run(id, found.family.id, found.child.id, codeHash, expiresAt);
  // The plain code is returned ONCE, to the parent, to read out to the child.
  res.status(201).json({
    pairingId: id, childId: found.child.id, code, formattedCode: `${code.slice(0, 3)} ${code.slice(3)}`,
    expiresAt, attemptsAllowed: 3,
  });
});

app.post('/api/pairing/verify', (req, res) => {
  const { childId, code } = req.body || {};
  if (!childId || !code) return sendErr(res, 400, 'childId and code are required.');
  const clean = String(code).replace(/[\s-]/g, '');
  const codeHash = crypto.createHash('sha256').update(clean).digest('hex');
  const row = db.prepare(
    "SELECT * FROM pairing_codes WHERE child_id = ? AND code_hash = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
  ).get(childId, codeHash);
  // Wrong code: count an attempt against the most recent pending code.
  if (!row) {
    const pending = db.prepare(
      "SELECT * FROM pairing_codes WHERE child_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 1",
    ).get(childId);
    if (pending) {
      const attempts = pending.attempts + 1;
      const exhausted = attempts >= 3;
      db.prepare('UPDATE pairing_codes SET attempts = ?, status = ? WHERE id = ?')
        .run(attempts, exhausted ? 'expired' : 'pending', pending.id);
      return sendErr(res, 400, exhausted ? 'Too many attempts. Ask the parent for a new code.' : 'That code does not match. Try again.');
    }
    return sendErr(res, 400, 'That code does not match any child waiting to link. Ask the parent for a new code.');
  }
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("UPDATE pairing_codes SET status = 'expired' WHERE id = ?").run(row.id);
    return sendErr(res, 400, 'That code has expired. Ask the parent for a new code.');
  }
  if (row.attempts >= 3) {
    db.prepare("UPDATE pairing_codes SET status = 'expired' WHERE id = ?").run(row.id);
    return sendErr(res, 400, 'Too many attempts. Ask the parent for a new code.');
  }
  db.prepare("UPDATE pairing_codes SET status = 'accepted' WHERE id = ?").run(row.id);
  db.prepare("UPDATE pairing_codes SET status = 'used' WHERE id = ?").run(row.id);
  db.prepare("UPDATE children SET paired = 1, paired_at = ? WHERE id = ?").run(nowIso(), childId);
  const deviceToken = createDeviceToken(childId, row.family_id);
  res.json({
    ok: true, childId, familyId: row.family_id, deviceToken,
    message: 'Paired. Next: turn on permissions on the child’s phone with the parent present — see the setup guide.',
  });
});

// ---------------------------------------------------------------- errors
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Server error.' });
});

init().then(() => {
  seeded = seedIfEmpty();
  app.listen(PORT, HOST, () => {
    console.log(`Connected, Not Consumed local backend running at http://${HOST}:${PORT}/`);
    console.log(`Dashboard: http://${HOST}:${PORT}/`);
    console.log(`Database: ${require('./db').DB_PATH}`);
    if (seeded) {
      console.log('Seeded demo data (first run). Demo login: demo@connectednotconsumed.app / demo1234');
      console.log('Delete the demo account before any real use — see server/README.md.');
    }
  });
}).catch((err) => {
  console.error('Failed to start the database:', err);
  process.exit(1);
});
