# Apple & Android Launch Plan — Connected, Not Consumed

> **General information, not legal advice.** App store rules and prices
> change. Re-check Apple's and Google's own pages at each step, and get a
> qualified adviser to review the privacy policy, terms and child-safety
> answers before you submit. Figures below are as checked 1 Dec 2026.

## 0. Decisions first (Shaun)

| Decision | Options | Recommendation |
|---|---|---|
| Seller | Individual (Shaun McCredie) vs company (Pty Ltd) | Individual is faster; company protects you personally and shows the company name. A company needs a legal entity + D-U-N-S number before either store will enrol it as an organisation. |
| Price | Free trial + subscription vs one-off | Subscription (free trial, then monthly/yearly) — it pays for the sync server. **Price to be confirmed by Shaun — nothing is set in this repo.** |
| Backend | Supabase vs Firebase | Supabase (see `src/backend/README.md`). |
| Launch order | iOS first, then Android | iOS first — the Family Controls entitlement is the long pole. Start Android in parallel once iOS is in TestFlight. |
| Store name | "Connected, Not Consumed" or shorter | "Connected, Not Consumed". |

## 1. Apple — App Store

### Accounts & fees
- Apple Developer Program: **US$99 per membership year** (local price shown at enrolment).
- Apple Account with two-factor authentication, legal name, email, phone, address.
- Organisation: legal entity, D-U-N-S number, a person with legal binding authority, work email on your domain, public website.

### The entitlement (do this early — it is the long pole)
- Request **Family Controls (Distribution)** per bundle ID — app + 3 extensions = 4 requests (see `docs/ENTITLEMENT_REQUEST.md`).
- Apple reviews each manually, commonly days to weeks. Enable the capability on each App ID once approved, regenerate the distribution provisioning profile.
- **Do not submit to TestFlight / App Store until all four are approved.**

### Build & upload
- Mac with Xcode. `npm install`, `npx expo prebuild`, `npx expo run:ios` (real iPhone — Simulator cannot test Screen Time).
- Upload with Xcode / Transporter. From April 2027, iOS apps must be built with the iOS & iPadOS 27 SDK or later — re-check at build time.

### Store listing (App Store Connect)
- Name, description, keywords, support URL, privacy policy URL.
- **App icon:** 1024×1024 PNG, no transparency — `assets/icon.png` is ready (approved design: gender-neutral adult protecting a gender-neutral child, teal/coral).
- **Screenshots:** 1–10 per device size (JPEG/PNG, no transparency). At least one for iPhone with Dynamic Island, and one for iPad 13-inch if the app runs on iPad. Capture: Home dashboard, child Today, Controls (internet switch), Location map, Alerts (notification-only), Watch words, Language, Access.
- App Privacy details (what you collect, including via third-party SDKs), age rating questionnaire.
- **Account deletion:** any app that lets people create an account must let them start deleting it inside the app (Guideline 5.1.1(v)).
- Review: Apple typically reviews at least 50% in under 24 hours and 90% in under 48 hours. Expect at least one rejection round for a child-safety app — fix, resubmit, keep the review notes honest about what keyword monitoring can and cannot do.

### Apple review risks for this app (be honest in the notes)
- Family Controls entitlement not approved → build fails distribution signing.
- Keyword monitoring described as reading messages → rejection. The listing and review notes must say: alerts are notification-only (word + child + time + broad place), in the supervised browser / in-app text only; the parent cannot read messages.
- MDM use → rejection. Do not use MDM for a consumer app.
- Kids Category links / purchases not behind a parental gate → rejection (Guideline 1.3).

## 2. Google Play — Android

### Accounts & fees
- Play Console developer account: **US$25 one-time**.
- Identity verification for everyone (Google may ask for government ID and a card in your legal name). Organisations need a D-U-N-S number.
- **New personal accounts:** before going live you must run a **closed test with at least 12 testers for 14 days in a row**, then apply for production access (usually reviewed in 7 days or less). Organisation accounts are exempt. Plan ~3 weeks or more for a brand-new personal account.

### Build & upload
- Android App Bundle (.aab). New apps must target Android 16 (API 36) or higher — re-check at build time.
- Upload via Play Console. Reviews can take up to 7 days or longer in exceptional cases.

### Store listing (Play Console)
- **Icon:** 512×512 px. **Feature graphic:** 1024×500 px.
- **Screenshots:** 2–8 phone screenshots, short description (80 chars), full description (4,000 chars), support email.
- **Data safety form** (mandatory, even if you collect no data) + privacy policy link. Must match what the app actually does, including SDKs.
- **Target Audience and Content:** declare children in the target audience accurately; complete the IARC content rating questionnaire.
- **Account deletion:** in-app deletion path **and** a web page where users can request deletion, declared in the Data safety form.
- **Families policy:** disclose all children's personal/sensitive data collection (location, usage, alerts), use only certified ad SDKs for children (in practice: no ads to children), no personalised ads, no AAID / IMEI / MAC etc. transmitted from children, no SDKs not approved for child-directed services unless behind a neutral age screen and not collecting children's data.

### Google Play review risks for this app
- AccessibilityService used to read other apps' text / surveil messages → rejection. Keyword monitoring is supervised-browser / in-app only.
- UsageStats / overlay / VPN permissions not explained in the listing and in-app → rejection or removal.
- Data safety form not matching the app's actual collection → rejection.

## 3. Privacy & legal (general information, not legal advice)

- **Privacy policy:** required by both stores, in App Store Connect / Play Console **and** inside the app. Draft: `docs/PRIVACY_POLICY_DRAFT.md` — get it reviewed by a qualified adviser.
- **COPPA (US):** covers apps directed at children under 13, and general-audience apps that know they collect children's data. Parental consent, data minimisation, no selling children's data.
- **GDPR (EU/UK):** lawful basis, parental consent for under-16s (varies by member state), data minimisation, right to deletion.
- **Australia:** Privacy Act (note the small-business exemption does not remove the stores' privacy-policy requirement), Australian Consumer Law (refunds, subscription traps — from 1 July 2027 users must be able to cancel easily), eSafety / Online Safety Act.
- **Children's data rules for this app:** collect the minimum — usage totals, location, alerts `{ word, childId, time, broadPlace }`. Never collect message content, never sell children's data, never use it for ads. Location retained 30 days, then deleted. Account deletion removes the family and all its data.
- **Subscriptions:** disclose price, trial, renewal and cancellation clearly in both stores and in the app; honour Apple/Google refund policies and Australian Consumer Law.

## 4. Screenshots list (capture from the real app, not the prototype)

| # | Screen | iPhone | iPad | Android phone |
|---|---|---|---|---|
| 1 | Home — family dashboard | ✓ | ✓ | ✓ |
| 2 | Child — Today (usage) | ✓ | ✓ | ✓ |
| 3 | Child — Controls (internet switch) | ✓ | ✓ | ✓ |
| 4 | Child — Location map | ✓ | ✓ | ✓ |
| 5 | Alerts (notification-only) | ✓ | — | ✓ |
| 6 | Watch words | ✓ | — | ✓ |
| 7 | Language | ✓ | — | ✓ |
| 8 | Access (spoken / buzz) | ✓ | — | ✓ |

## 5. Testing checklist

- [ ] Real iPhone + real iPad, iOS 16+; real Android phone + tablet.
- [ ] TestFlight (iOS) internal testers, then external testers.
- [ ] Play closed test (≥12 testers, 14 days) for a new personal account.
- [ ] Test with real families, including blind/low-vision and deaf/hard-of-hearing parents (spoken + buzz).
- [ ] Test in Spanish and Arabic (RTL) as well as English.
- [ ] Test: time limit hit → shield appears; internet off → browsers blocked; downtime → shield; location → map + safe-place arrival; red alert → push + spoken + buzz; remove a default word → alert stops; restore defaults → alert returns.
- [ ] Test account deletion end-to-end (in-app + web).
- [ ] Test offline / poor signal: rules already on the child's device must still apply.

## 6. Launch checklist

- [ ] Decisions in §0 made (seller, price, backend, order, name).
- [ ] Apple Developer Program active; Google Play Console active.
- [ ] Family Controls (Distribution) — all 4 bundle IDs approved.
- [ ] Backend project created (Supabase/Firebase), RLS on, `.env` set, no credentials committed.
- [ ] Privacy policy + terms published at a public URL; reviewed by an adviser.
- [ ] App Privacy (Apple) + Data safety (Google) completed and matching the app.
- [ ] Account deletion in-app + web page (Google) working.
- [ ] Icon 1024×1024 PNG (Apple) + 512×512 icon + feature graphic (Google).
- [ ] Screenshots captured (see §4).
- [ ] TestFlight / Play testing done; crashes fixed.
- [ ] Store listings written (honest about keyword limits — supervised browser / in-app only, no message reading, no system-wide internet kill-switch).
- [ ] Submit Apple → fix review feedback → submit Google → fix feedback.
- [ ] Launch post ready (reuse the ebook launch copy style: families, connection, not fear).
- [ ] Support email monitored; plan for first-week bug fixes and store-review replies.
- [ ] Maintenance plan: keep SDK / target API levels current, update watch-word library, respond to reviews.

## 7. Competitor comparison — one page (prices as checked 1 Dec 2026, US prices, verify before buying)

You are not first to parental controls. You are first to *this* version of it: less spying, more conversation.

| App | Best for | Child devices | Price (US, as checked) | What it does that yours does not / does differently |
|---|---|---|---|---|
| **Apple Screen Time** | iPhone/iPad-only families | iPhone, iPad, Mac | Free, built in | Deepest iOS integration, Communication Safety. No cross-platform dashboard, no watch-word alerts, no Android. |
| **Google Family Link** | Android-only families | Android, Chromebook | Free | Deep Android integration, location, app approvals. Very limited on iPhone. No watch-word alerts. |
| **Qustodio** | Mixed-device all-rounder | Android, iOS, Windows, macOS, Chromebook, Kindle | From $59.95/yr; Complete $99.95–$104.95/yr | Widest device coverage, full activity timeline — browsing history, search, app use, and on Android call/SMS. Parent sees *everything*, not just alerts. |
| **Bark** | Alert-based monitoring of messages/social | Android, iOS, Chromebook, connected accounts | $14/mo or $99/yr | Closest to yours on alerts. Scans texts, email and 30+ social/chat platforms with AI and flags bullying, self-harm, predators, sexual content. Gives a snippet + a nudge to talk. It *reads* the content to scan it; yours never does. |
| **Aura** | Family security bundle | iOS 16+, Android 12+, Windows (games) | Kids $10/mo billed annually, unlimited kids/devices | Content blocking + identity protection, VPN, antivirus for the whole family. Also owns Qustodio. |
| **OurPact** | Schedule-driven app blocking | iOS, Android | $69.99/yr, up to 20 devices | Live GPS, screenshots of the child's screen, AI flagging in screenshots. More surveillance, less conversation. |
| **Net Nanny** | Real-time web filtering | Windows, macOS, iOS (Android not currently supported) | $39.99/yr for 1 desktop; $54.99/yr for 5 devices | Oldest web-filtering name. No Android child support at time of checking. |
| **Norton Family** | Budget / Norton 360 households | Windows, Android, iOS | $49.99 first year | Web filtering, School Time, location. Best if you already pay for Norton. |
| **Mobicip** | Cheapest broad filtering | iOS, Android, Windows, Mac, Chromebook, Kindle | From $2.99/mo | Low price, broad platforms, schedules + location. No alert-first design. |
| **Canopy** | Blocking explicit content without reading messages | Android, iOS, desktop | From $8.33/mo billed annually | Filters explicit text/images before they load, including inside AI chatbots. Closest to yours on privacy, but no screen-time / location / watch-word library. |
| **AirDroid Parental Control** | Live context on Android | Child: Android (+ basic iOS); parent: Android, iOS, web | $59.99/yr, up to 10 devices | Live screen mirroring, remote camera, one-way audio. Watching the moment, not alerts. |

### Where Connected, Not Consumed wins — use this in the listing

1. **Notification-only, by design.** Bark scans messages to alert you; Qustodio shows the full activity timeline. Yours is word + child + time (+ broad place), *never* the message, never the sender, and the alert is a prompt to talk. That is a privacy selling point, not a missing feature — especially under Australia's draft Children's Online Privacy Code (parental consent under 15, privacy-by-default, data minimisation, notify the child they are being monitored).
2. **Default words the parent controls.** A 43-word tiered default library (grooming, self-harm, eating & body image, mood, bullying, scams), add or subtract *any* word, restore defaults per group. Competitors use AI categories, not a parent-editable word list.
3. **Accessibility built in.** Spoken alerts for blind/low-vision parents, buzz + flash for deaf/hard-of-hearing parents. Not a headline feature in any competitor above.
4. **20 languages, Arabic RTL.** Most competitors are English-first.
5. **Australian, tied to the book.** *Connected, Not Consumed* as the brand, Australian help routes (eSafety, Kids Helpline 1800 55 1800), AUD pricing. The big apps are US-first.

### Honest gaps vs competitors (do not hide these)

- No Windows / macOS / Chromebook child support at launch — iOS + Android only.
- No AI scanning of messages/social DMs — by design, and Apple/Google would not allow it anyway on iOS.
- No live screen mirroring, no screenshots of the child's screen.
- Smaller team / no 24/7 support at launch — say so in the listing, and set expectations in the support email.
