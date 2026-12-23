# Beso — Native App Scaffold

A parental-control app for children's phones and iPads (and Android), by Shaun McCredie.
Same theme as the ebook *Connected, Not Consumed* — the app is Beso, from the makers of that book.

> **Status: scaffold, not a working native app yet — but the local
> backend + parent dashboard now work.**
> The screens, data model, watch-word library and backend design are here,
> and `server/` is a real Express + SQLite backend with a working parent
> dashboard at http://localhost:3000/ (see "Local backend" below).
> The iOS Screen Time and Android UsageStats integrations are **stubbed and
> documented, not working on a device**. They need a Mac + Xcode, an Apple
> Developer account, and Apple's Family Controls (Distribution) entitlement
> approval before they can run at all. See `NATIVE_BUILD_PLAN.md`.

## What the app does (Shaun's design rules — do not change without him)

- Manages a child's phone / iPad time, what they're looking at, and for how long.
- Location tracker so a parent knows where a child is, plus safe places.
- Parent can block browsing and set downtime remotely. (Not a system-wide internet kill-switch — see NATIVE_BUILD_PLAN.md.)
- Key "predator" words immediately notify the parent — plus bulimia, suicide,
  bullying, ugly, and the suggested words in `src/watchwords/`.
- **Privacy rule (confirmed by Shaun): the parent is NOT able to read messages.**
  An alert notifies only **which key word was used and which child** (plus
  time and broad place, e.g. supervised browser). No message text, no
  sender/recipient, no conversation. The alert is a prompt for parent and
  child to have a conversation. There is no message-text field anywhere in
  this codebase — by design.
- The previously discussed watch words are the **automatic default**; a
  parent can add or subtract any word, and restore defaults.
- Language: 20 languages, UI switches, Arabic RTL, watch words can be typed
  in any language.
- Accessibility: spoken alerts read serious alerts aloud (blind/low-vision);
  serious alerts buzz and flash (deaf/hard-of-hearing).
- **Pairing and setup flow (built in the scaffold, local/demo until the
  backend is live):** parent shows a 6-digit code (10 minutes, 3 tries),
  child installs the same app, taps "I'm a child" and enters the code —
  see `src/pairing/` and `src/setup/`, plus the written guide in
  `docs/SETUP_GUIDE.md`. Permissions must be turned on on the child's
  device with the parent present; they cannot be done remotely, and
  iOS Screen Time cannot be tested in the Simulator.
- **Local backend (works now, 2026-12-06):** `server/` — Express +
  SQLite, no cloud account needed. Run `cd server && npm install &&
  npm start`, then open http://localhost:3000/ for the parent
  dashboard (demo login: `demo@connectednotconsumed.app` / `demo1234`).
  The mobile app talks to it via `src/backend/client.ts` — set
  `EXPO_PUBLIC_API_URL=http://localhost:3000` in `.env`. Pairing codes
  are now generated and verified server-side (hash only, 10-minute
  expiry, 3 attempts, single-use). Supabase (Sydney region) is still
  the recommended production path — see `src/backend/README.md`.
- App icon: one gender-neutral adult in a protective pose around one
  gender-neutral child, arm wrapped closely, teal and coral.
  `assets/icon.png` is the 1024×1024 PNG version (App Store size).

## Project layout

```
connected-not-consumed-app/
  package.json / app.json / tsconfig.json
  assets/icon.png            # 1024x1024 PNG, approved icon
  src/
    screens/                 # Parent dashboard, child Today/Controls/Location,
                             # Alerts, WatchWords, Language, Access
    components/              # ChildCard, AlertCard, InternetSwitch, etc.
    lib/                     # types, store, notifications, privacy guard
    native/
      ios/                   # FamilyControls / ManagedSettings / DeviceActivity STUBS
      android/               # UsageStats / Accessibility / overlay / VPN STUBS
    backend/                 # Supabase data model + API types (no live server)
                             # + client.ts (fetch client for the LOCAL backend)
    pairing/                 # 6-digit pairing code, PairingScreen, ChildJoinScreen
                             # (client flow — server verification now live in server/)
    setup/                   # SetupGuideScreen + permission checklist (iOS/Android)
    watchwords/              # Default tiered library + add/remove/restore logic
    accessibility/           # Spoken alerts + buzz/flash
    i18n/                    # 20-language list, RTL, language switching
  server/                    # LOCAL backend (works now): Express + SQLite,
                             # parent dashboard at http://localhost:3000/
  docs/
    APPLE_ANDROID_LAUNCH_PLAN.md
    PRIVACY_POLICY_DRAFT.md
    ENTITLEMENT_REQUEST.md   # Family Controls (Distribution) request text
    SETUP_GUIDE.md           # Step-by-step parent guide: pairing + permissions
  NATIVE_BUILD_PLAN.md
```

## Local backend — run it now (no cloud account)

```bash
cd ~/workspace/connected-not-consumed-app/server
npm install
npm start          # http://localhost:3000/ — parent dashboard + API
```

Demo login: `demo@connectednotconsumed.app` / `demo1234` (demo only).
Full API list, privacy enforcement and verified results:
`server/README.md`. The mobile app uses `src/backend/client.ts` with
`EXPO_PUBLIC_API_URL=http://localhost:3000` in `.env`.

## Setup — exact commands (on a Mac, for iOS)

```bash
cd ~/workspace/connected-not-consumed-app
npm install
npx expo prebuild        # generates ios/ and android/ native projects
npx expo run:ios         # needs Xcode + a real iPhone; Simulator cannot test Screen Time
npx expo run:android     # needs Android Studio / a real Android device
npm run typecheck
```

Notes:

- `npm install` has **not** been run in this workspace. Dependencies in
  `package.json` are pinned to Expo SDK 57 / React Native 0.83-era versions;
  re-check the latest compatible versions when you first install.
- The iOS Screen Time frameworks do **not** work in the Simulator and need a
  real device, a paid Apple Developer account, and the Family Controls
  (Distribution) entitlement. See `docs/ENTITLEMENT_REQUEST.md`.
- Do not commit real credentials. There are none in this repo. Supabase URL /
  anon key go in `.env` (git-ignored) — see `src/backend/README.md`.

## Screens (matching the prototype)

| Screen | File | What it does |
|---|---|---|
| Home / Family dashboard | `src/screens/HomeScreen.tsx` | Children, today's time vs limit, place, alerts, internet switch, Add a child, "Pair a child's phone" + setup guide for unpaired children |
| Pairing (parent) | `src/pairing/PairingScreen.tsx` | 6-digit code (10 min, 3 tries), QR placeholder, link to setup guide |
| Join (child) | `src/pairing/ChildJoinScreen.tsx` | "I'm a child", enter the 6-digit code, join the family |
| Setup guide | `src/setup/SetupGuideScreen.tsx` | 4 steps: install, pair, permissions, test together — plus `PermissionChecklist.tsx` |
| Child — Today | `src/screens/ChildTodayScreen.tsx` | App-by-app usage, limits, 7-day chart |
| Child — Controls | `src/screens/ChildControlsScreen.tsx` | Internet switch, daily limit, downtime, per-app limits, Setup guide link, Remove this child (two taps) |
| Child — Location | `src/screens/ChildLocationScreen.tsx` | Map, safe places, Here now |
| Alerts | `src/screens/AlertsScreen.tsx` | Tiered alerts, notification-only, acknowledge / dismiss |
| Watch words | `src/screens/WatchWordsScreen.tsx` | Default library, add / remove any word, restore defaults |
| Language | `src/screens/LanguageScreen.tsx` | 20 languages, search, saved choice, RTL |
| Access | `src/screens/AccessScreen.tsx` | Spoken alerts, buzz for serious alerts, test buttons |

## Pairing and setup — what is built, what is not

Built in the scaffold (`src/pairing/`, `src/setup/`, `docs/SETUP_GUIDE.md`):

- 6-digit pairing code, 10 minutes, 3 attempts, single-use; parent
  screen, child "I'm a child" screen, `linkChild` in `src/lib/store.ts`,
  and a `pairing_codes` table (code **hash** only) in the backend schema.
- Setup guide: install → pair → permissions → test together, with a
  per-platform permission checklist (iOS Family Sharing / Screen Time /
  Location / Notifications; Android Usage access / Accessibility /
  overlay / Location / Notifications).

**Not yet built:** the device token flow is now server-side (a device
token is issued when a pairing code is verified — see `server/`), and
the real QR code and permission checks that query the phone instead of
manual ticks are still to come. Codes in the scaffold's client flow are
local/demo only; the server flow in `server/` is the live one.
Permissions must be turned on on the child's device with the parent
present — never remotely — and Screen Time cannot be tested in the iOS
Simulator.

## Privacy — the guardrail

`src/lib/privacy.ts` is the single place that defines what an alert may
contain: `{ word, childId, time, broadPlace }`. It explicitly forbids
message text, sender, recipient and conversation content. Every alert
created anywhere in the app must go through it. If a future feature would
need more than that, it must be approved by Shaun first — do not add it
silently.

## Privacy and encryption — Shaun's rule (2026-12-22)

Zero desire to read children's messages, and never add that ability.
Monitored apps (TikTok, Messenger, Snapchat, WhatsApp and the rest of the
catalogue) are monitored for **time, limits, downtime and blocking only**;
danger-word alerts come from Beso's browser/search and carry word + child +
time + broad place, never the message. Privacy is never compromised, and
production data must be encrypted so even the app owner cannot see what
users are reading or where they are. Full stance, current honest state
(passwords/codes/tokens hashed; end-to-end encryption **not built yet**)
and production design: `docs/PRIVACY_AND_ENCRYPTION.md`.
Why Beso cannot (and will not) track text typed inside TikTok/Messenger/
WhatsApp, the two policy-risky workarounds rejected, and how per-app
screen time genuinely works on Android vs iPhone:
`docs/KEYWORD_MONITORING_AND_SCREEN_TIME.md`.

## Next decisions (Shaun)

1. Individual vs company (Pty Ltd) developer account.
2. Subscription price (free trial? monthly / yearly?).
3. Backend provider: Supabase vs Firebase.
4. iOS first, or iOS + Android together?
5. App name on the stores: **Beso** — decided 2026-12-06. (The ebook keeps the name *Connected, Not Consumed*.)
