# Beso — Keyword Monitoring and Screen Time: Technical Decision Note

Written 2026-12-22, after Shaun asked two questions. Plain English, no
marketing. This note separates what is **possible**, what is
**policy-risky**, and what is **impossible**, so the decision rests on
facts. It sits under `docs/PRIVACY_AND_ENCRYPTION.md` — where the two
disagree, that document and Shaun's stated position win.

## Shaun's questions

1. The crux of the project: can apps like Messenger, TikTok or WhatsApp
   allow Beso to track the text the child types inside them, detect danger
   words, and alert the parent — once Beso is live in the iOS and Android
   environments?
2. Can Beso detect the screen time for those apps?

## Short answers

1. **No direct route exists.** There is no permission, API or partnership
   that lets Beso watch text typed inside another company's app. Two
   workarounds exist; both are policy-risky and both conflict with Shaun's
   privacy position (below).
2. **Yes — screen time per app is detectable on both platforms**, with
   real differences between Android and iPhone in what the parent sees.
   Details in the screen-time section.

## Shaun's position (confirmed 2026-12-22)

From `docs/PRIVACY_AND_ENCRYPTION.md`, recorded verbatim:

> I have zero desire to read their messages and never even want to try and
> add that ability! … NEVER is privacy to be compromised, all information
> is to be encrypted so that even I, the app owner, can never see what the
> users on my app are reading or where they are.

That is a design rule, not marketing. Any option below that requires
building the ability to see a child's typed text conflicts with it, even
if Beso promised only to check for danger words and store nothing else —
the capability itself is what Shaun said never to build.

## Question 1 — tracking text typed inside other apps

### The direct route: impossible

- Messenger, WhatsApp (Meta) and TikTok do not offer any permission,
  API or partnership programme that lets another app watch text typed
  inside them. There is nobody to apply to and no approval to win.
- The phone's operating system is built to prevent exactly this. Every
  app is **sandboxed** — sealed in its own box. Beso cannot see inside
  TikTok's box, and TikTok cannot see inside Beso's. This is deliberate:
  it is how phones stop one app spying on another.
- Going live on the App Store or Google Play changes none of this. Store
  approval grants Beso a listing, not access to other apps' contents.
- **Explicitly rejected:** pulling the child's iCloud backups using the
  child's Apple ID password, which is how some monitoring products claim
  to "read messages" on iPhone. It requires handling a child's account
  password, exposes far more than danger words, and breaks Shaun's
  position outright. Beso will not do this. (Already recorded in
  `docs/PRIVACY_AND_ENCRYPTION.md`.)

### Workaround A — Android Accessibility service: possible, policy-risky

- **How it works.** Android has an Accessibility service, built so people
  with disabilities can use their phones. It can see text on screen and
  text being typed in many apps. Some parental-control apps use it to
  check typed text against keyword lists.
- **Policy risk.** Google Play restricts Accessibility use: Beso would
  need a policy declaration, prominent in-app consent explaining exactly
  what is accessed, and Google can reject the app or remove it later if
  it judges the use non-compliant. The rules have tightened over time
  and can tighten again. (Verify current policy before launch — see
  Sources/notes.)
- **Fragility.** It depends on how each app draws its screens. When
  TikTok or WhatsApp changes its layout, detection can silently stop
  working until Beso is updated.
- **It sees more than danger words.** The service receives the text
  itself — whole messages, not just matches. Even if Beso checked in
  memory and stored only "word + child + time", the app would contain
  the ability to read what the child types in other apps. That is the
  ability Shaun said never to build.
- **Verdict:** technically possible on Android only; policy-risky;
  conflicts with Shaun's position. Not recommended.

### Workaround B — iOS custom keyboard with Full Access: possible, policy-risky

- **How it works.** iPhone allows custom keyboards. If the child uses
  Beso's keyboard and "Full Access" is switched on, the keyboard can see
  what is typed in other apps. Some monitoring products use this.
- **The child can switch it off.** Returning to the normal keyboard takes
  two taps, and nothing forces the Beso keyboard to stay selected.
  Password fields are excluded automatically.
- **Review risk.** Apple reviews keyboards with Full Access harshly,
  especially where typed text leaves the device. Rejection — or later
  removal — is a real risk. (Verify current App Store guidelines before
  launch — see Sources/notes.)
- **It sees everything typed.** Same problem as Workaround A: the
  capability is "read all typed text", not "notice danger words". That
  conflicts with Shaun's position.
- **Verdict:** technically possible on iPhone only; fragile and
  review-risky; conflicts with Shaun's position. Not recommended.

### Beso's chosen route: danger words inside Beso only

- Danger-word alerts come from **Beso's own supervised browser and
  search** — places where the child types and searches inside Beso
  itself, so no other app's sandbox is involved.
- An alert contains only **which word, which child, the time, and a
  broad place** — never the sentence, never who it was to or from. The
  typed sentence is not stored or shown to the parent. The watch-word
  list stays confidential from the child.
- In the real phone app, the alert reaches the parent by **instant push
  notification** (Apple/Google push), in seconds. The current web test
  checks every few seconds because a browser page cannot receive push
  the same way.
- Honest limit, stated to parents plainly: words typed inside TikTok,
  Messenger, Snapchat or WhatsApp do **not** trigger alerts, because no
  app can see them. Beso does not imply otherwise.

## Question 2 — detecting screen time per app: yes

This is the part the platforms genuinely support. The parent grants
permission **on the child's phone, with the parent present** — it cannot
be switched on remotely, and that is deliberate on both platforms.

### Android

- **How.** Android's usage-stats system (UsageStatsManager) reports how
  many minutes each app was used, identified by the app's package name —
  so TikTok, Messenger, Snapchat, WhatsApp and the rest of the catalogue
  can each be measured separately. The parent grants "Usage Access"
  permission on the child's phone during setup.
- **What the parent sees.** Real per-app minutes for today (and history),
  reported to the Beso server, so the dashboard can show "TikTok
  47 minutes of 60" from anywhere. When a limit is passed, Beso alerts
  the parent; downtime/blocking is enforced on the child's phone by
  Beso's blocking design (overlay/block screen — see native stubs).
- **Accounts/entitlements.** No special Google entitlement for usage
  stats; a Google Play developer account is still needed to publish.
  Play's Families policy applies to children's apps generally.

### iPhone / iPad (iOS)

- **How.** Apple's Screen Time frameworks — FamilyControls,
  DeviceActivity and ManagedSettings. The parent picks the apps or
  categories to manage **on the child's device**. Apple hands Beso
  opaque tokens for those choices: Beso can limit and shield them, but
  it cannot silently list everything installed on the phone or freely
  read exact per-app minutes and send them to a server. That opacity is
  Apple's privacy design, and it is not negotiable.
- **What the parent sees.** Threshold events — "reached 60 minutes on
  TikTok", "limit reached, app shielded" — plus downtime and blocking
  enforced by iOS itself (the shield screen). Detailed activity reports
  are rendered **on the child's device** by Apple's report extension;
  exact minute-by-minute figures do not flow to the Beso server the way
  they can on Android.
- **Design implication for the dashboard.** On iPhone, show what Apple
  actually provides: limits set, thresholds reached, shield/downtime
  state, and limit-reached alerts — not invented exact minutes. On
  Android, exact per-app minutes can be shown. The dashboard copy must
  not promise iPhone parents Android-style figures.
- **Accounts/entitlements.** Paid Apple Developer account, plus Apple's
  **Family Controls (Distribution) entitlement**, approved by Apple per
  bundle ID (app plus extensions), with manual review. Without that
  approval, the iOS screen-time features cannot ship at all. Screen
  Time also cannot be tested in the iOS Simulator — a real device is
  required.

### Current state (honest)

- The native iOS and Android integrations are **stubs, documented not
  working** (`src/native/`). No real phone reports usage to Beso yet.
- Today's per-app minutes and limit alerts in testing come from the
  clearly-labelled **simulation test tools** in the web child view, not
  from measuring real apps.
- The monitored-apps catalogue (15 apps, default limits) is ready, so
  when the native work lands, the rules it enforces already exist.

## Recommendation and decision record

Do not make cross-app text tracking the crux. It is impossible by the
direct route, and both workarounds are policy-risky, fragile, and require
building exactly the message-reading ability Shaun ruled out. The promise
*"we cannot read your child's messages and never will"* is also what makes
parents trust Beso over products that imply spying they cannot do.

**The crux that works:** time control over the big apps (per-app time,
limits, downtime, blocking — exact minutes on Android, thresholds and
shields on iPhone) **+** danger-word alerts from Beso's supervised
browser/search **+** instant help — with privacy never compromised, and
production encryption so even the owner cannot see content or location.

**Decision (Shaun to confirm or change):**

- [ ] Confirmed — Beso will not track text typed inside other apps, by
      any workaround. Danger words are detected in Beso's browser/search
      only; screen time, limits and downtime cover TikTok, Messenger,
      Snapchat, WhatsApp and the rest of the catalogue.
      Signed: ____________  Date: ____________
- [ ] Changed — record what changes here, and update
      `docs/PRIVACY_AND_ENCRYPTION.md` first, in writing, knowing exactly
      what changes.

## Sources / notes

- Platform behaviour above (sandboxing, Accessibility, custom keyboards,
  UsageStatsManager, FamilyControls/DeviceActivity/ManagedSettings,
  opaque tokens, threshold events, on-device reports) is stated from
  general platform knowledge. **Policy statements must be verified
  against the current Apple App Store Review Guidelines, Family Controls
  entitlement terms, Google Play Accessibility and Families policies
  before launch** — store policies change, and the stricter rule wins
  (see Legal in `docs/PRIVACY_AND_ENCRYPTION.md`).
- No URLs are cited here deliberately, rather than risk stale or invented
  links. When verifying, use Apple's and Google's own developer
  documentation and policy pages, and record the verification date here.
- A lawyer reviews the privacy policy and this design before launch, as
  already recorded in `docs/PRIVACY_AND_ENCRYPTION.md`.
