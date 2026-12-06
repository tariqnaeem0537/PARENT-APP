# Native Build Plan — Connected, Not Consumed

**Status: scaffold (0.1.0).** Screens, data model, watch-word library, backend
design, pairing flow and setup guide are in this repo. The native device
integrations are **stubbed, not working on a device**. Nothing here has been run on a phone,
submitted to Apple or Google, or deployed to a live server.

## Architecture

```
Parent phone (React Native, Expo SDK 57)
  ├─ Parent dashboard / child profiles / controls / alerts / watch words /
  │  language / accessibility
  ├─ iOS native module (Swift)
  │    FamilyControls → authorisation + FamilyActivityPicker (opaque tokens)
  │    ManagedSettings → shield (block) apps / categories / web domains
  │    DeviceActivity → schedules, usage thresholds, DeviceActivityMonitor ext.
  ├─ Android native module (Kotlin)
  │    UsageStatsManager → app usage, per-app + daily limits
  │    AccessibilityService + overlay → block foreground app in real time
  │    VpnService → supervised web filtering (in-app / supervised browser only)
  │    DevicePolicyManager (limited) → device-admin style restrictions where allowed
  └─ Backend (Supabase — see src/backend/)
       families / children / rules / alerts / places
       Realtime sync parent ↔ child, push notifications (FCM/APNs)

Child phone / iPad (same app, "child" role)
  ├─ iOS: Screen Time authorisation (.child, via Family Sharing)
  ├─ Android: UsageStats + Accessibility + location permissions, foreground service
  └─ Location (expo-location, background, with consent + battery notes)
```

One codebase (React Native + Expo), with platform-specific native modules
behind a common interface in `src/native/`. The shared UI never touches
platform APIs directly — it calls `src/native/screenTime.ts` /
`src/native/androidControls.ts`, which are stubs today.

## Pairing and setup flow — built in the scaffold

Parent shows a 6-digit code (10 minutes, 3 attempts, single-use);
child installs the same app, taps "I'm a child", enters the code, and
is linked to the family. Then the setup guide runs on the child's
device, with the parent present: install → pair → permissions →
test together. Files: `src/pairing/` (`pairing.ts`, `PairingScreen.tsx`,
`ChildJoinScreen.tsx`, `README.md`), `src/setup/` (`SetupGuideScreen.tsx`,
`PermissionChecklist.tsx`, `permissions.ts`, `README.md`), written guide
`docs/SETUP_GUIDE.md`, `linkChild` in `src/lib/store.ts`, `paired` /
`pairedAt` on `Child`, and a `pairing_codes` table (code hash only) in
`src/backend/schema.sql`. Home shows "Not paired yet" for unpaired
children, with "Pair a child's phone" and setup-guide links; Child
Controls has a setup-guide link too.

**Still to be wired up (live backend + real devices):** server-side
code generation and verification (hash, expiry, attempts), a device
token in SecureStore, the real QR code, and permission checks that
query the phone instead of manual ticks. Codes in this scaffold are
local/demo only. Permissions must be turned on on the child's device
with the parent present — never remotely — and iOS Screen Time cannot
be tested in the Simulator.

## What works on iOS vs Android

| Feature | iOS | Android |
|---|---|---|
| Screen-time limits, per-app / category | Yes, via Screen Time API (FamilyControls + DeviceActivity + ManagedSettings). Needs Family Controls (Distribution) entitlement, per bundle ID, manual Apple approval (days–weeks). Real device only; Simulator cannot test it. | Yes, via UsageStatsManager + AccessibilityService + overlay. No Apple-style entitlement, but Google Play Families policy + Accessibility API rules apply. Real device only for reliable testing. |
| Block apps / shield | Yes — ManagedSettings shield, opaque tokens. The app never learns app names/bundle IDs. | Yes — overlay / redirect to home when a blocked app comes to foreground. |
| Internet browsing on/off (remote) | Partly. Shield Safari / browsers / web domains, set downtime. **No system-wide kill-switch** for all Wi-Fi / mobile data from a third-party app. | Partly / more. Block browsers, VPN web filter for supervised browsing, downtime. Still no true system-wide internet kill-switch from a consumer app. |
| Location tracking | Yes — expo-location, Always permission, background. Parent sees map + safe places. | Yes — same, plus foreground service for reliability. |

## How remote internet blocking actually works — honest wording

Use this exact wording everywhere the feature is described, in the app, the store listing and marketing — do **not** say "Parent can switch off the child's internet completely":

> **Parent can block browsing and set downtime remotely.**

How it works, in plain words: one phone cannot directly switch off another phone's internet. When a parent taps "Internet off", that rule goes from the parent's phone to the server, the server pushes it to the child's phone, and the child's phone enforces it on itself — using Screen Time (ManagedSettings / DeviceActivity) on iPhone/iPad, or Usage Access / Accessibility / VPN filtering on Android.

There is no true system-wide Wi-Fi / mobile-data kill switch from a third-party app. Blocking only works while the child's app is installed and its permissions stay on. If the child deletes the app or turns permissions off, enforcement stops — the real app should send a tamper alert ("permissions were turned off at …") so the parent knows. A new rule sent while the child is offline only reaches them when they are back online; downtime schedules already on the child's phone still run offline.
| Keyword alerts | **Only in the supervised browser / in-app text.** iOS apps cannot read iMessage, WhatsApp, Instagram DMs, Safari, or what a child types in other apps. See below. | More than iOS, but still limited: supervised browser, in-app text, Notification Listener (with permission, and only for notifications the child receives — not message content in other apps). Google Play restricts Accessibility use for surveillance. Reading another app's messages is not a saleable feature on either store. |
| Spoken alerts (blind/low-vision) | Yes — expo-speech, phone's built-in voice, in the chosen language. | Yes — same. |
| Buzz + flash (deaf/hard-of-hearing) | Yes, in the installed app (expo-haptics / vibration). Web pages cannot vibrate reliably on iPhone. | Yes — vibration + flash, widely supported. |
| Language (20), RTL Arabic | Yes — i18n, saved choice. Watch words typed in any language. | Yes — same. |

## Keyword monitoring — what it can and cannot do

This is the part Shaun and any future developer must not over-promise.

**Can do (and is in the design):**

- Monitor text typed / searched **inside our own supervised browser** and
  inside the app itself.
- Match against the default tiered watch-word library (grooming, self-harm,
  eating & body image, mood, bullying, scams), plus parent-added words.
- Send a **notification-only alert**: `{ word, childId, time, broadPlace }`.
  No message text, no sender/recipient, no conversation — see
  `src/lib/privacy.ts`. The alert is a prompt for a parent–child conversation.

**Cannot do (on iOS, and should not be sold as a feature):**

- Read iMessages, WhatsApp, Instagram / TikTok / Snapchat DMs, Safari
  history, or keystrokes in other apps.
- Read a child's messages in any form — Shaun has confirmed the parent
  must **not** be able to read messages.
- Use MDM (Mobile Device Management) for a consumer parental-control app.
  Apple removed apps that did this; MDM is for enterprise-owned devices.
- On Android, use AccessibilityService to surveil other apps' content.
  Google Play's Accessibility API policy prohibits using it to read other
  apps' text for monitoring, and the Families policy restricts children's
  data collection.

If a future platform change opens a legitimate, consented, on-device
keyword path, it must be re-assessed against store policy and Shaun's
privacy rule before it is added.

## Watch words — defaults

`src/watchwords/defaults.ts` is the automatic default library, grouped and
tiered (red = notify immediately, amber = review). Shaun's words are in
there, plus suggested additions. A parent can add or subtract **any** word
(including defaults) and restore defaults per group. See
`src/watchwords/README.md`.

## Backend sync (outline only — no live server)

**Update (2026-12-06): a local backend now exists in `server/`
(Express + SQLite, parent dashboard at http://localhost:3000/).
The outline below is the production (Supabase) design; the local
server mirrors it.**

Supabase (recommended) or Firebase. Tables: `families`, `children`,
`rules`, `alerts`, `places`, `usage_daily`, **`pairing_codes`** (code
hash only, 10-minute expiry, 3 attempts, single-use). Realtime for rule
changes, push via APNs / FCM for serious alerts. No children's message
content is stored — alerts store only `{ word, childId, time, broadPlace }`.
See `src/backend/README.md` and `src/backend/schema.sql`.

## What still needs a Mac + Xcode + accounts

1. **A Mac with Xcode** (Xcode 26 / iOS 26 SDK era, re-check at build time).
   `npx expo prebuild` generates the native projects; `npx expo run:ios`
   needs a real iPhone.
2. **Apple Developer Program** — US$99/year. Individual (seller = Shaun
   McCredie) or organisation (needs a legal entity + D-U-N-S number).
3. **Family Controls (Distribution) entitlement** — request per bundle ID
   (app + 3 extensions = 4 requests), manual Apple review, days–weeks.
   Draft request text: `docs/ENTITLEMENT_REQUEST.md`. Do **not** submit to
   TestFlight / App Store until it is approved.
4. **Google Play Console** — US$25 one-off. New personal accounts: closed
   test with ≥12 testers for 14 days before production access.
5. **Backend account** — Supabase or Firebase project, with real credentials
   in `.env` (never committed). This is also what turns pairing from a
   local/demo code into a server-verified link, with a device token.
6. **Real-device testing** — TestFlight (iOS) and Play testing tracks
   (Android), with real families, including blind/low-vision and
   deaf/hard-of-hearing parents. Pairing and the setup guide must be
   tested on a real child's phone, not the Simulator.
7. **Legal documents** — privacy policy, terms, App Privacy / Data safety
   answers, account deletion. Drafts in `docs/` are general information,
   not legal advice; get a qualified adviser to review them before launch.

## Decisions Shaun must make

| # | Decision | Options | Default if undecided |
|---|---|---|---|
| 1 | Developer account | Individual (Shaun McCredie) vs company (Pty Ltd) | Individual for speed; company for liability / seller name |
| 2 | Subscription price | Free trial + monthly / yearly; or one-off | Propose: 7-day free trial, then ~A$9.99/month or ~A$79/year — **to be confirmed by Shaun, not set here** |
| 3 | Backend provider | Supabase vs Firebase | Supabase (open, Postgres, Realtime) |
| 4 | Launch order | iOS first, then Android — or both together | iOS first (harder entitlement), Android in parallel once iOS is in TestFlight |
| 5 | Store name | "Connected, Not Consumed" or a shorter app name | "Connected, Not Consumed" |
| 6 | Free vs paid tier | Free (1 child, basic limits) + paid (unlimited, alerts, location) | To be confirmed by Shaun |

## File map

- `README.md` — setup, screens, privacy guardrail
- `NATIVE_BUILD_PLAN.md` — this file
- `src/lib/types.ts`, `src/lib/privacy.ts` — types + the notification-only guard
- `src/pairing/` — pairing code logic, parent + child screens
- `src/setup/` — setup guide + permission checklist (iOS/Android)
- `docs/SETUP_GUIDE.md` — written parent setup guide
- `src/watchwords/` — default library + add/remove/restore logic
- `src/native/ios/` — FamilyControls / ManagedSettings / DeviceActivity stubs
- `src/native/android/` — UsageStats / Accessibility / overlay / VPN stubs
- `src/backend/` — data model, API types, schema (no live server)
- `src/i18n/` — 20 languages, RTL
- `src/accessibility/` — spoken alerts + buzz/flash
- `docs/APPLE_ANDROID_LAUNCH_PLAN.md` — step-by-step launch plan
- `docs/PRIVACY_POLICY_DRAFT.md` — draft, not legal advice
- `docs/ENTITLEMENT_REQUEST.md` — Family Controls request text
