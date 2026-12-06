# Setup — pairing + permissions

## Pairing flow

`src/pairing/` — 6-digit code, 10 minutes, 3 attempts, single-use.
Parent screen (`PairingScreen.tsx`), child screen
(`ChildJoinScreen.tsx`), pure logic (`pairing.ts`). See
`src/pairing/README.md` for the full status: the client flow is built,
server verification is still to be wired up, and codes are local/demo
only until the backend is live.

## Setup guide

`SetupGuideScreen.tsx` walks a parent through, on the child's device:

1. Install the same app on the child's phone / iPad.
2. Pair it with the 6-digit code (or QR code, at first build).
3. Turn on the permissions for that platform (`PermissionChecklist.tsx`,
   data in `permissions.ts`).
4. Test it together: a 1-minute limit, a blocked app, a safe-place arrival.

The written parent guide is `docs/SETUP_GUIDE.md` — the same steps, in
words a parent can follow without the app open.

## Honest limits (do not soften these in the app copy)

- Permissions must be turned on **on the child's device, with the
  parent present**. They cannot be done remotely from the parent's phone,
  and the app cannot grant them by itself.
- iOS Screen Time cannot be tested in the Simulator — it needs a real
  iPhone or iPad, a paid Apple Developer account, and the Family
  Controls (Distribution) entitlement.
- A child who is not paired and whose permissions are not on is not
  managed yet — Home must show that plainly, not pretend otherwise.
- In this scaffold the permission ticks are manual. The finished app
  must check each permission against the system and only tick it when
  the phone says it is granted.
