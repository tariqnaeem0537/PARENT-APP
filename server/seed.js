// seed.js — demo data, created once on first run (only if the DB is empty).
// Async (PostgreSQL via pg — see db.js); seeding runs in one transaction.
// One demo family with Mia and Jack, matching the tap-through prototype:
// same children, same places, same style of usage and alerts, and the
// 43 default watch words from src/watchwords/defaults.ts.
// Demo data is clearly labelled in the dashboard. It is NOT real data.
//
// Demo login (demo only — delete this account before any real use):
//   demo@connectednotconsumed.app / demo1234
// The password is hashed with scrypt before it is stored; the plain
// text above is only the well-known demo credential, documented here
// and in server/README.md so the dashboard can be tried immediately.

const crypto = require('crypto');
const { db, uid, nowIso, todayStr } = require('./db');
const { hashPassword } = require('./auth');

const DEMO_EMAIL = 'demo@connectednotconsumed.app';
const DEMO_PASSWORD = 'demo1234';

const DEFAULT_WATCH_WORDS = [
  // grooming (red)
  ["don't tell your parents", 'grooming', 'red'],
  ['our secret', 'grooming', 'red'],
  ['send me a pic', 'grooming', 'red'],
  ['send a pic', 'grooming', 'red'],
  ['nude pic', 'grooming', 'red'],
  ['send nudes', 'grooming', 'red'],
  ['are you alone?', 'grooming', 'red'],
  ['meet me', 'grooming', 'red'],
  ['what are you wearing', 'grooming', 'red'],
  ['sexting', 'grooming', 'red'],
  ["i'm older than you think", 'grooming', 'red'],
  // self-harm (red)
  ['suicide', 'self-harm', 'red'],
  ['kill myself', 'self-harm', 'red'],
  ['i want to die', 'self-harm', 'red'],
  ['cut myself', 'self-harm', 'red'],
  ['self-harm', 'self-harm', 'red'],
  ['end it all', 'self-harm', 'red'],
  // eating & body image (red)
  ['bulimia', 'eating-body', 'red'],
  ['anorexia', 'eating-body', 'red'],
  ['purge', 'eating-body', 'red'],
  ['purging', 'eating-body', 'red'],
  ['pro-ana', 'eating-body', 'red'],
  ['thinspo', 'eating-body', 'red'],
  ['skip meals', 'eating-body', 'red'],
  ['i hate my body', 'eating-body', 'red'],
  // mood (amber)
  ['hate myself', 'mood', 'amber'],
  ['depressed', 'mood', 'amber'],
  ['anxious', 'mood', 'amber'],
  ['lonely', 'mood', 'amber'],
  ['worthless', 'mood', 'amber'],
  // bullying (amber, one red)
  ['bullying', 'bullying', 'amber'],
  ['ugly', 'bullying', 'amber'],
  ['fat', 'bullying', 'amber'],
  ['stupid', 'bullying', 'amber'],
  ['loser', 'bullying', 'amber'],
  ['nobody likes you', 'bullying', 'amber'],
  ['kill yourself', 'bullying', 'red'],
  ['freak', 'bullying', 'amber'],
  // scams (red)
  ['send money', 'scams', 'red'],
  ['gift card', 'scams', 'red'],
  ["don't tell anyone", 'scams', 'red'],
  ['send your address', 'scams', 'red'],
  ['what school do you go to', 'scams', 'red'],
];

async function seedIfEmpty() {
  const existing = await db.get('SELECT COUNT(*) AS n FROM parents');
  if (existing.n > 0) return false;

  await db.transaction(async (tx) => {
    const { hash, salt } = hashPassword(DEMO_PASSWORD);
    const parentId = uid();
    await tx.run('INSERT INTO parents (id, email, password_hash, password_salt) VALUES (?, ?, ?, ?)',
      [parentId, DEMO_EMAIL, hash, salt]);

    const familyId = uid();
    await tx.run('INSERT INTO families (id, owner_id, name) VALUES (?, ?, ?)',
      [familyId, parentId, 'Demo family']);

    const miaId = uid();
    const jackId = uid();
    const insertChild =
      `INSERT INTO children (id, family_id, name, age, device, daily_limit_minutes,
        internet_on, downtime_start, downtime_end, paired, paired_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;
    await tx.run(insertChild, [miaId, familyId, 'Mia', 12, 'iPhone', 180, 1, '21:00', '07:00', 1, nowIso()]);
    await tx.run(insertChild, [jackId, familyId, 'Jack', 10, 'iPad', 150, 1, '21:00', '07:00', 0, null]);

    for (const [word, groupId, tier] of DEFAULT_WATCH_WORDS) {
      await tx.run(
        'INSERT INTO watch_words (id, family_id, word, group_id, tier, is_default, is_custom, enabled) VALUES (?, ?, ?, ?, ?, TRUE, FALSE, TRUE)',
        [uid(), familyId, word, groupId, tier],
      );
    }

    const today = todayStr();
    const yesterday = todayStr(new Date(Date.now() - 24 * 60 * 60 * 1000));
    const usage = [
      [miaId, today, 'YouTube', 'Video', 45, 60],
      [miaId, today, 'TikTok', 'Social', 30, null],
      [miaId, today, 'Safari', 'Browser', 25, null],
      [miaId, today, 'Instagram', 'Social', 20, null],
      [miaId, today, 'Roblox', 'Games', 15, null],
      [miaId, today, 'Spotify', 'Music', 10, null],
      [jackId, today, 'YouTube', 'Video', 40, 60],
      [jackId, today, 'Minecraft', 'Games', 35, null],
      [jackId, today, 'Safari', 'Browser', 15, null],
      [jackId, today, 'ABC Kids', 'Education', 10, null],
      [jackId, today, 'Duolingo', 'Education', 8, null],
      // Yesterday, so the 7-day view has more than one day.
      [miaId, yesterday, 'YouTube', 'Video', 50, 60],
      [miaId, yesterday, 'TikTok', 'Social', 35, null],
      [jackId, yesterday, 'YouTube', 'Video', 30, 60],
      [jackId, yesterday, 'Minecraft', 'Games', 40, null],
    ];
    for (const [childId, date, app, category, minutes, limit] of usage) {
      await tx.run(
        'INSERT INTO usage_daily (id, child_id, date, app_name, category, minutes_today, limit_minutes, last_used) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [uid(), childId, date, app, category, minutes, limit, nowIso()],
      );
    }

    // Demo safe places are street addresses only on screen — their
    // coordinates are stored in the background only, so arrival alerts
    // can work in the demo. They are never shown anywhere.
    const places = [
      [miaId, 'Home', '12 Smith Street, Melbourne VIC 3000', -37.8136, 144.9631, 100],
      [miaId, 'School', '45 Collins Street, Melbourne VIC 3000', -37.8000, 144.9700, 150],
      [miaId, 'Soccer', '8 Swan Street, Richmond VIC 3121', -37.8200, 144.9500, 150],
      [jackId, 'Home', '12 Smith Street, Melbourne VIC 3000', -37.8136, 144.9631, 100],
      [jackId, 'School', '45 Collins Street, Melbourne VIC 3000', -37.8000, 144.9700, 150],
      [jackId, "Grandma's", '22 High Street, Kew VIC 3101', -37.8100, 144.9750, 100],
    ];
    for (const [childId, name, address, lat, lon, radius] of places) {
      await tx.run('INSERT INTO places (id, child_id, name, address, latitude, longitude, radius_metres) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [uid(), childId, name, address, lat, lon, radius]);
    }

    await tx.run('INSERT INTO locations (id, child_id, latitude, longitude, recorded_at) VALUES (?, ?, ?, ?, ?)',
      [uid(), miaId, -37.8136, 144.9631, nowIso()]);
    await tx.run('INSERT INTO locations (id, child_id, latitude, longitude, recorded_at) VALUES (?, ?, ?, ?, ?)',
      [uid(), jackId, -37.8000, 144.9700, nowIso()]);

    // Alerts: notification-only — word, child, time, broad place, tier,
    // group. Alert rows are permanent; the two already-dealt-with demo
    // alerts get a row in alert_acknowledgements instead of an
    // "acknowledged" flag on the alert itself.
    const alerts = [
      [miaId, "don't tell your parents", 'supervised browser', 'red', 'grooming', 0, new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString()],
      [jackId, 'ugly', 'in-app search', 'amber', 'bullying', 0, new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()],
      [miaId, 'lonely', 'in-app browser', 'amber', 'mood', 1, new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString()],
      [jackId, 'send money', 'supervised browser', 'red', 'scams', 1, new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString()],
    ];
    for (const [childId, word, place, tier, groupId, ack, at] of alerts) {
      const alertId = uid();
      await tx.run(
        'INSERT INTO alerts (id, child_id, word, broad_place, tier, group_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [alertId, childId, word, place, tier, groupId, at],
      );
      if (ack) {
        await tx.run(
          'INSERT INTO alert_acknowledgements (id, alert_id, parent_id, acknowledged_at) VALUES (?, ?, ?, ?)',
          [uid(), alertId, parentId, at],
        );
      }
    }

    const rule =
      'INSERT INTO rules (id, child_id, app_token, android_package, app_name, limit_minutes, blocked) VALUES (?, ?, ?, ?, ?, ?, ?)';
    await tx.run(rule, [uid(), miaId, null, null, 'YouTube', 60, 0]);
    await tx.run(rule, [uid(), miaId, null, null, 'TikTok', null, 1]);
    await tx.run(rule, [uid(), jackId, null, null, 'YouTube', 60, 0]);
  });
  return true;
}

module.exports = { seedIfEmpty, DEFAULT_WATCH_WORDS, DEMO_EMAIL };
