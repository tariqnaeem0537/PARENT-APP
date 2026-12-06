# Android native module — UsageStats / Accessibility / overlay / VPN

**Status: stub only. Nothing here runs on a device yet.**

## How Android blocking works (no official "block this app" API)

Every parental-control app on Android converges on the same pattern:

| Piece | API | Job |
|---|---|---|
| Usage tracking | `UsageStatsManager` (`PACKAGE_USAGE_STATS`) | Daily / per-app usage, launch counts, last-used. Polled, ~500 ms delayed. |
| Real-time blocking | `AccessibilityService` (`TYPE_WINDOW_STATE_CHANGED`) + foreground service + full-screen overlay | Detect the foreground app, show a blocking overlay, or redirect home. |
| Web filtering | `VpnService` | Filter web traffic in the supervised browser only. |
| Device restrictions | `DevicePolicyManager` (limited) | Device-admin style restrictions where allowed. |

## Permissions — each granted by the parent in system Settings

- Usage Stats Access
- Overlay permission (`SYSTEM_ALERT_WINDOW`)
- Device Admin (where used)
- VPN Service
- Notification Listener (only if used — and only for notifications, not message content)
- Accessibility Service
- Location (fine + background, for the tracker)
- Notifications (`POST_NOTIFICATIONS`)

## Google Play rules — do not break these

- **AccessibilityService must not be used to read other apps' text or
  surveil a child's messages.** Google's Accessibility API policy
  prohibits using it to autonomously act, change settings, or circumvent
  privacy controls. Keyword monitoring is for the **supervised browser /
  in-app text only**.
- **Families policy:** if children are in the target audience, disclose
  all collection of children's personal/sensitive information (location,
  usage, alerts — including via SDKs), use only approved ad SDKs (in
  practice: no ads to children at all), answer Target Audience / Data
  safety / IARC accurately, and do not transmit AAID, IMEI, MAC, etc.
  from children.
- **No MDM-style control** of a consumer device. No reading other apps'
  messages, no keystroke logging.
- New apps must target Android 16 (API 36) or higher at the time of
  writing — re-check at build time.

## Recommended implementation

React Native with native Kotlin modules, or a library such as
`expo-app-blocker` (unifies iOS + Android behind one API: iOS
FamilyControls, Android UsageStats + overlay). Keep the TypeScript
interface in `src/native/androidControls.ts` — the shared UI calls that,
never the native module directly.

## What "internet off" means on Android

Block browsers, apply the VPN web filter for supervised browsing, and
enforce downtime. It is **not** a system-wide internet kill-switch.
Say that plainly in the store listing.
