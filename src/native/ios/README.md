# iOS native module — FamilyControls / ManagedSettings / DeviceActivity

**Status: stub only. Nothing here runs on a device yet.**

## What Apple requires (in order)

1. A Mac with Xcode. `npx expo prebuild` generates `ios/` from `app.json`.
2. Apple Developer Program — US$99/year.
3. **Family Controls (Distribution) entitlement, approved per bundle ID.**
   With 3 extensions, that is 4 separate requests:
   - `com.shaunmccredie.connectednotconsumed` (the app)
   - `com.shaunmccredie.connectednotconsumed.ShieldConfiguration`
   - `com.shaunmccredie.connectednotconsumed.ShieldAction`
   - `com.shaunmccredie.connectednotconsumed.ActivityMonitor`
   Draft request text: `docs/ENTITLEMENT_REQUEST.md`.
   Apple reviews each manually — commonly days to weeks. Do not submit to
   TestFlight or the App Store until all four are approved, or the build
   will fail code signing for distribution.
4. Enable Family Controls (Distribution) on each App ID, regenerate the
   distribution provisioning profile, and attach one App Group to all four
   targets. The App Group is the only channel between the app and its
   extensions (they are separate processes, almost never running together).
5. A real iPhone (iOS 16+). The Screen Time frameworks **do not work in
   the Simulator**.
6. Family Sharing: guardian and child in the same family group; authorise
   Screen Time on the child's device (`.child` authorisation).

## Frameworks

| Framework | Job |
|---|---|
| `FamilyControls` | `AuthorizationCenter`, `FamilyActivityPicker` — returns a `FamilyActivitySelection` of **opaque tokens** (app / category / web-domain tokens). |
| `ManagedSettings` | `ManagedSettingsStore` — put tokens in `store.shield.applications` / `.applicationCategories` / `.webDomains` to block them. |
| `DeviceActivity` | Schedules + usage thresholds. Callbacks (`intervalDidStart`, `eventDidReachThreshold`) go to a `DeviceActivityMonitor` extension, not the app. |
| `ManagedSettingsUI` | `ShieldConfigurationDataSource` (block-screen styling) + `ShieldActionDelegate` (buttons on the block screen). |

## The opaque-token rule (privacy)

The picker returns tokens, not names. You cannot log which apps a child
uses, because you were never handed that information. The only way to show
a recognisable name/icon is to hand a token to a SwiftUI `Label` that
accepts it — the system, not your code, resolves it at render time.
**Never try to resolve, log, or upload tokens.** That would break Apple's
privacy design and risk rejection.

## Recommended implementation

Use `react-native-device-activity` (Expo module, wraps all four frameworks)
rather than hand-writing the Swift extensions from scratch, or write Swift
directly if you prefer full control. Either way, keep the TypeScript
interface in `src/native/screenTime.ts` — the shared UI calls that, never
the native module directly.

## What "internet off" means on iOS

Shield Safari, other browsers, and web domains, plus downtime. It is **not**
a system-wide Wi-Fi / mobile-data kill-switch — Apple does not allow a
third-party app to do that. Say that plainly in the store listing; do not
sell it as a kill-switch.
