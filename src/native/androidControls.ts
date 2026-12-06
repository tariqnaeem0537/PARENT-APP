// Android controls — STUB ONLY. Not working on a device.
// The real implementation is Kotlin, in android/app/src/main/java/
// (UsageStatsManager, AccessibilityService, overlay, VpnService).
// It CANNOT run until a developer builds it on a real Android device
// with Android Studio, requests the special permissions below through
// system settings (each must be granted by the parent), and passes
// Google Play review — including the Families policy.
//
// GOOGLE PLAY RULES TO RESPECT:
//  - AccessibilityService must NOT be used to read other apps' text,
//    surveil a child's messages, or autonomously change settings.
//    Google's Accessibility API policy prohibits that.
//  - UsageStats access (PACKAGE_USAGE_STATS) is a special permission,
//    granted in Settings, not a normal runtime permission.
//  - Overlay (SYSTEM_ALERT_WINDOW) is needed to show a blocking screen.
//  - VpnService is only for the supervised web filter — it must not
//    collect browsing data beyond what the privacy policy discloses.
//  - Families policy: disclose ALL children's personal/sensitive data
//    collection (location, usage, alerts), no personalised ads to
//    children, no AAID / device identifiers transmitted from children.

export type AndroidStatus = 'not-requested' | 'granted' | 'denied' | 'not-available';

export interface AndroidControlsApi {
  /** Check UsageStats permission. STUB. */
  checkUsageStats(): Promise<AndroidStatus>;
  /** Aggregate today's usage per app. STUB — returns []. */
  getTodayUsage(): Promise<{ packageName: string; minutes: number }[]>;
  /** Block an app when it comes to the foreground (overlay). STUB. */
  blockApp(packageName: string): Promise<void>;
  /** Unblock an app. STUB. */
  unblockApp(packageName: string): Promise<void>;
  /** Set a daily limit. STUB. */
  setDailyLimit(minutes: number): Promise<void>;
  /** Turn internet browsing off: block browsers + VPN web filter. STUB.
   *  NOTE: not a system-wide internet kill-switch. */
  setInternetBrowsing(on: boolean): Promise<void>;
}

export const androidControls: AndroidControlsApi = {
  async checkUsageStats() {
    console.warn('[STUB] Android UsageStats: no native module yet.');
    return 'not-available';
  },
  async getTodayUsage() {
    console.warn('[STUB] Android UsageStats: no native module yet.');
    return [];
  },
  async blockApp() {
    throw new Error('[STUB] Android app blocking is not implemented yet. See src/native/android/README.md.');
  },
  async unblockApp() {
    throw new Error('[STUB] Android app blocking is not implemented yet.');
  },
  async setDailyLimit() {
    throw new Error('[STUB] Android daily limit is not implemented yet.');
  },
  async setInternetBrowsing() {
    throw new Error('[STUB] Android web filter is not implemented yet. This is not a system-wide internet kill-switch.');
  },
};
