// Backend API types — Supabase (outline, no live server).
// These mirror the tables in src/backend/README.md and schema.sql.
// No credentials, no client initialisation here — that belongs in a
// .env-backed client created at first build time.

import type { BroadPlace, WatchWordAlert } from '../lib/types';

export interface Family {
  id: string;
  ownerId: string;
  name: string;
  createdAt: string;
}

export interface ChildRow {
  id: string;
  familyId: string;
  name: string;
  age: number;
  device: string;
  dailyLimitMinutes: number;
  internetOn: boolean;
  downtimeStart: string;
  downtimeEnd: string;
  /** True once the child's device has been paired — see src/pairing/. */
  paired: boolean;
  pairedAt?: string | null;
  createdAt: string;
}

/** Pairing-code row. The server stores only a HASH of the code, never the code itself. */
export interface PairingCodeRow {
  id: string;
  familyId: string;
  childId: string;
  /** SHA-256 (or equivalent) hash of the 6-digit code. Never the plain code. */
  codeHash: string;
  expiresAt: string;
  attempts: number;
  status: 'pending' | 'accepted' | 'expired' | 'used';
  createdAt: string;
}

/** Alert row as stored in the backend. Notification-only, by design. */
export type AlertRow = Omit<WatchWordAlert, 'acknowledged'> & {
  acknowledged: boolean;
  // NOTE: no messageText, no sender, no recipient. Do not add them.
};

export interface RuleRow {
  id: string;
  childId: string;
  /** iOS opaque token — never a readable app name. */
  appToken?: string | null;
  androidPackage?: string | null;
  limitMinutes?: number | null;
  blocked: boolean;
  updatedAt: string;
}

export interface PlaceRow {
  id: string;
  childId: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMetres: number;
}

export interface LocationRow {
  id: string;
  childId: string;
  latitude: number;
  longitude: number;
  recordedAt: string;
}

export interface WatchWordRow {
  id: string;
  familyId: string;
  word: string;
  groupId: string;
  tier: 'red' | 'amber';
  isDefault: boolean;
  isCustom: boolean;
  enabled: boolean;
}

export type { BroadPlace };
