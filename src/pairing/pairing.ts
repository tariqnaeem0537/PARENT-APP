// pairing.ts — parent ↔ child device pairing (client flow, scaffold).
//
// STATUS: client flow only — LOCAL / DEMO codes until the backend is live.
// This file generates and checks a 6-digit pairing code on the device so
// the screens can be built, tested and walked through. In the real app the
// code MUST be generated and verified by the server (Supabase/Firebase):
// the server stores only a hash of the code, checks expiry and attempts,
// and links the child's device to the family. A code generated on the
// parent's phone alone proves nothing to a server — do not ship this
// local-only flow as the production pairing. See src/backend/README.md
// and docs/SETUP_GUIDE.md, and the pairing_codes table in
// src/backend/schema.sql.
//
// What pairing does here:
//  1. Parent creates a child profile, then taps "Pair a child's phone".
//  2. Parent gets a 6-digit code, valid for 10 minutes, 3 attempts max.
//  3. Child installs the same app, taps "I'm a child", enters the code.
//  4. The code is accepted, the child is marked paired, and the parent
//     is taken to the setup guide (permissions on the child's device).
//  5. Only then can rules, limits and alerts sync — and only once the
//     live backend exists. Until then, pairing is a local demo state.
//
// Privacy: pairing carries NO content from the child's phone. It links
// a device to a family (child id + device type only). Alerts stay
// notification-only: { word, childId, time, broadPlace } — see
// src/lib/privacy.ts. No pairing code, token or device id is ever shown
// to another family, and codes expire and are single-use.

export type PairingStatus = 'pending' | 'accepted' | 'expired' | 'used';

export interface PairingCode {
  /** The 6-digit code the parent reads out / child types in. */
  code: string;
  /** Child profile this code is for. */
  childId: string;
  /** Family the code belongs to. */
  familyId: string;
  createdAt: string; // ISO timestamp
  expiresAt: string; // ISO timestamp, createdAt + 10 minutes
  attempts: number;
  status: PairingStatus;
}

/** How long a code lives, and how many wrong guesses are allowed. */
export const PAIRING_CODE_TTL_MINUTES = 10;
export const PAIRING_CODE_MAX_ATTEMPTS = 3;

/** A code is 6 digits, first digit 1–9 so it is never read as "012345". */
export function generatePairingCode(
  childId: string,
  familyId: string,
  now: Date = new Date(),
): PairingCode {
  // NOTE (production): generate the code server-side and store only its
  // hash. This local generator exists so the flow can be tested before
  // the backend is live. Use crypto.getRandomValues in the real app.
  const digits = String(Math.floor(100000 + Math.random() * 900000));
  const createdAt = now;
  const expiresAt = new Date(createdAt.getTime() + PAIRING_CODE_TTL_MINUTES * 60_000);
  return {
    code: digits,
    childId,
    familyId,
    createdAt: createdAt.toISOString(),
    expiresAt: expiresAt.toISOString(),
    attempts: 0,
    status: 'pending',
  };
}

export function isPairingCodeExpired(
  pairing: PairingCode,
  now: Date = new Date(),
): boolean {
  return pairing.status === 'expired' || now.getTime() > new Date(pairing.expiresAt).getTime();
}

/** Display form: "123 456" — easier to read out loud to a child. */
export function formatPairingCode(code: string): string {
  const clean = code.replace(/\D/g, '');
  return clean.length === 6 ? `${clean.slice(0, 3)} ${clean.slice(3)}` : clean;
}

export function normalisePairingCode(input: string): string {
  return input.replace(/[\s-]/g, '');
}

export type PairingCheck =
  | { ok: true; pairing: PairingCode }
  | { ok: false; reason: 'wrong-code' | 'expired' | 'too-many-attempts' | 'already-used'; pairing: PairingCode };

/**
 * Check a code the child typed against the code the parent generated.
 * Returns a new PairingCode (attempts / status updated) — never mutates
 * the input. Wrong codes count against the 3-attempt limit.
 */
export function checkPairingCode(
  pairing: PairingCode,
  entered: string,
  now: Date = new Date(),
): PairingCheck {
  if (pairing.status === 'used' || pairing.status === 'accepted') {
    return { ok: false, reason: 'already-used', pairing };
  }
  if (pairing.attempts >= PAIRING_CODE_MAX_ATTEMPTS) {
    return { ok: false, reason: 'too-many-attempts', pairing: { ...pairing, status: 'expired' } };
  }
  if (isPairingCodeExpired(pairing, now)) {
    return { ok: false, reason: 'expired', pairing: { ...pairing, status: 'expired' } };
  }
  const clean = normalisePairingCode(entered);
  if (clean !== pairing.code) {
    const attempts = pairing.attempts + 1;
    const exhausted = attempts >= PAIRING_CODE_MAX_ATTEMPTS;
    return {
      ok: false,
      reason: 'wrong-code',
      pairing: { ...pairing, attempts, status: exhausted ? 'expired' : 'pending' },
    };
  }
  return { ok: true, pairing: { ...pairing, status: 'accepted' } };
}

/** Mark a code as used once the child device has been linked. */
export function markPairingCodeUsed(pairing: PairingCode): PairingCode {
  return { ...pairing, status: 'used' };
}
