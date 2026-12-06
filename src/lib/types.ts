// Shared types — Connected, Not Consumed (native scaffold, v0.1.0)
// PRIVACY RULE (Shaun, confirmed 2026-12-01):
// An alert notifies ONLY which key word was used and which child
// (plus time and broad place). No message text, no sender/recipient,
// no conversation. There is deliberately NO message-text field anywhere
// in this codebase.

export type AlertTier = 'red' | 'amber';

export type BroadPlace =
  | 'supervised browser'
  | 'in-app search'
  | 'in-app browser'
  | 'child app';

export interface Child {
  id: string;
  name: string;
  age: number;
  device: 'iPhone' | 'iPad' | 'Android phone' | 'Android tablet';
  dailyLimitMinutes: number;
  internetOn: boolean;
  downtimeStart: string; // "21:00"
  downtimeEnd: string; // "07:00"
  homePlaceId?: string;
  /** True once the child's device has been paired (6-digit code) — see src/pairing/. */
  paired?: boolean;
  /** ISO timestamp the device was paired, if paired. */
  pairedAt?: string;
}

export interface AppUsage {
  childId: string;
  appName: string;
  category: string;
  minutesToday: number;
  limitMinutes: number | null;
  lastUsed: string; // ISO time
}

/** Notification-only alert. Deliberately minimal. */
export interface WatchWordAlert {
  id: string;
  word: string; // the matched key word / phrase — the ONLY content
  childId: string;
  time: string; // ISO timestamp
  broadPlace: BroadPlace;
  tier: AlertTier;
  groupId: string;
  acknowledged: boolean;
  // NOTE: no messageText, no sender, no recipient, no conversation.
  // Do not add those fields. See src/lib/privacy.ts.
}

export interface SafePlace {
  id: string;
  childId: string;
  name: string; // Home, School, Soccer
  address: string; // Street address only — no coordinates (Shaun, 2026-12-06)
  radiusMetres: number;
}

export interface LocationUpdate {
  childId: string;
  latitude: number;
  longitude: number;
  time: string; // ISO timestamp
  placeName?: string;
}

export type LanguageCode =
  | 'en' | 'es' | 'fr' | 'de' | 'it' | 'pt' | 'zh' | 'ja' | 'ko' | 'ar'
  | 'hi' | 'vi' | 'th' | 'id' | 'fil' | 'tr' | 'nl' | 'pl' | 'ru' | 'uk';

export interface FamilySettings {
  language: LanguageCode;
  spokenAlerts: boolean;
  buzzForSeriousAlerts: boolean;
}
