// auth.js — local parent auth for the local backend only.
// Passwords are hashed with scrypt (salted, per account) and never stored
// in plain text. Login returns a random bearer token stored only as a
// SHA-256 hash in the sessions table, expiring after 30 days.
// No real credentials exist in this repo; the only seeded account is the
// demo account in seed.js, which must be deleted before any real use.

const crypto = require('crypto');
const { db } = require('./db');

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { hash, salt };
}

function verifyPassword(password, hash, salt) {
  const check = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(hash, 'hex');
  return stored.length === check.length && crypto.timingSafeEqual(stored, check);
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/** Create a session for a parent and return the plain token (shown once). */
async function createSession(parentId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + TOKEN_TTL_MS).toISOString();
  await db.run('INSERT INTO sessions (token_hash, parent_id, expires_at) VALUES (?, ?, ?)',
    [sha256(token), parentId, expiresAt]);
  return { token, expiresAt };
}

/** Look up a parent from a bearer token. Returns null if invalid/expired. */
async function parentFromToken(token) {
  if (!token) return null;
  const row = await db.get('SELECT parent_id, expires_at FROM sessions WHERE token_hash = ?',
    [sha256(token)]);
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return null;
  return (await db.get('SELECT id, email, created_at FROM parents WHERE id = ?', [row.parent_id])) || null;
}

async function deleteSession(token) {
  if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
}

/** A child's device token, issued when a pairing code is verified. */
async function createDeviceToken(childId, familyId) {
  const token = `child_${crypto.randomBytes(24).toString('hex')}`;
  await db.run('INSERT INTO device_tokens (token_hash, child_id, family_id) VALUES (?, ?, ?)',
    [sha256(token), childId, familyId]);
  return token;
}

async function childFromDeviceToken(token) {
  if (!token || !token.startsWith('child_')) return null;
  const row = await db.get('SELECT child_id, family_id FROM device_tokens WHERE token_hash = ?',
    [sha256(token)]);
  return row || null;
}

module.exports = {
  hashPassword, verifyPassword, createSession, parentFromToken,
  deleteSession, createDeviceToken, childFromDeviceToken,
};
