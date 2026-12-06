# Family Controls (Distribution) Entitlement — Request Draft

> Submit one request per bundle ID, through Apple's Family Controls
> (Distribution) request form, signed in as the Account Holder of the
> Apple Developer account that owns the app. Do this **early** — Apple
> reviews each manually (commonly days to weeks), and you cannot ship to
> TestFlight or the App Store until all are approved.

## Bundle IDs (4 requests)

| # | Bundle ID | What it is |
|---|---|---|
| 1 | `com.shaunmccredie.connectednotconsumed` | The app |
| 2 | `com.shaunmccredie.connectednotconsumed.ShieldConfiguration` | Shield Configuration extension |
| 3 | `com.shaunmccredie.connectednotconsumed.ShieldAction` | Shield Action extension |
| 4 | `com.shaunmccredie.connectednotconsumed.ActivityMonitor` | Device Activity Monitor extension |

Change the bundle IDs first if the final app ID is different — the
requests, the App IDs, and `app.json` must all match exactly.

## Suggested request text (adapt per bundle ID)

> **App name:** Connected, Not Consumed
> **Bundle ID:** [one of the four above]
> **Use case:** Connected, Not Consumed is a parental-control app for
> families. Parents use it to set screen-time limits and downtime for
> their children's iPhones and iPads, block apps and web domains, and
> receive safety alerts when a watch word is used in the supervised
> browser. We need FamilyControls to let parents pick apps, categories
> and web domains to limit (FamilyActivityPicker, opaque tokens);
> ManagedSettings to shield those picks; and DeviceActivity to run
> schedules and usage thresholds in a DeviceActivityMonitor extension.
>
> **Privacy:** We use opaque tokens only — the app never learns which
> apps a child has installed, and it never reads, stores, or shows a
> child's messages. An alert notifies the parent only of which key word
> was used and which child (plus time and broad place), so the parent
> can have a conversation with the child. Children's data is never sold
> or used for advertising. Location is kept for 30 days. Parents can
> delete a child or the whole account in the app.
>
> **Target audience:** Parents and carers of children aged 5–17, in
> Australia and other English-speaking markets, with 20 languages
> including Arabic (RTL).
>
> **Why Screen Time data is not used for anything else:** Screen Time
> data is used only to enforce the parent's own limits and to show the
> parent their child's usage totals. It is not used for advertising,
> profiling, or any purpose outside usage management.

## After approval

1. Enable Family Controls (Distribution) under Additional Capabilities
   for each App ID in the developer portal.
2. Regenerate the distribution provisioning profile for each.
3. Attach one App Group to all four targets.
4. Rebuild and test on a real iPhone — the frameworks do not work in
   the Simulator.
