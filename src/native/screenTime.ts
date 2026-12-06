// iOS Screen Time — STUB ONLY. Not working on a device.
// This file is the TypeScript interface the shared UI calls.
// The real implementation is Swift, in ios/ConnectedNotConsumed/
// (FamilyControls, ManagedSettings, DeviceActivity + 3 extensions).
// It CANNOT run until:
//  1. A Mac with Xcode, `npx expo prebuild`, a real iPhone (Simulator cannot test Screen Time).
//  2. Apple Developer Program membership (US$99/year).
//  3. Family Controls (Distribution) entitlement approved per bundle ID
//     — app + 3 extensions = 4 requests. See docs/ENTITLEMENT_REQUEST.md.
//  4. Family Sharing set up, with the child in the same family group,
//     and Screen Time authorisation granted on the child's device.
//
// PRIVACY: FamilyActivityPicker returns OPAQUE TOKENS, not app names.
// The app can shield a token without ever learning which app it is.
// Do not try to resolve tokens to names, log them, or send them to a server.

export type ScreenTimeStatus =
  | 'not-requested'
  | 'denied'
  | 'approved'
  | 'not-available'; // e.g. Simulator, or entitlement not yet approved

export interface ScreenTimeApi {
  /** Ask for FamilyControls authorisation on the child's device. STUB: returns 'not-available'. */
  requestAuthorisation(): Promise<ScreenTimeStatus>;
  /** Open Apple's FamilyActivityPicker. STUB: throws — no native module yet. */
  pickAppsToLimit(): Promise<unknown>;
  /** Shield (block) the picked apps/categories/web domains. STUB. */
  shieldPicked(): Promise<void>;
  /** Remove shields. STUB. */
  unshieldAll(): Promise<void>;
  /** Set a daily limit (minutes) for the picked selection. STUB. */
  setDailyLimit(minutes: number): Promise<void>;
  /** Set downtime (bedtime) — shield everything in the window. STUB. */
  setDowntime(start: string, end: string): Promise<void>;
  /** Turn internet browsing off: shield Safari + browsers + web domains. STUB.
   *  NOTE: this is NOT a system-wide Wi-Fi/mobile-data kill-switch.
   *  Apple does not allow a third-party app to do that. */
  setInternetBrowsing(on: boolean): Promise<void>;
}

export const screenTime: ScreenTimeApi = {
  async requestAuthorisation() {
    console.warn('[STUB] iOS Screen Time: no native module yet. Needs Xcode + Family Controls entitlement.');
    return 'not-available';
  },
  async pickAppsToLimit() {
    throw new Error('[STUB] FamilyActivityPicker is not implemented yet. See src/native/ios/README.md.');
  },
  async shieldPicked() {
    throw new Error('[STUB] ManagedSettings shield is not implemented yet.');
  },
  async unshieldAll() {
    throw new Error('[STUB] ManagedSettings shield is not implemented yet.');
  },
  async setDailyLimit() {
    throw new Error('[STUB] DeviceActivity limit is not implemented yet.');
  },
  async setDowntime() {
    throw new Error('[STUB] DeviceActivity downtime is not implemented yet.');
  },
  async setInternetBrowsing() {
    throw new Error('[STUB] ManagedSettings web shield is not implemented yet. This is not a system-wide internet kill-switch.');
  },
};
