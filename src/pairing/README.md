# Pairing — how a child's phone is linked

Same app, two roles. The parent installs it and creates a family; the
child installs the same app on their phone or iPad, taps "I'm a child",
and enters a 6-digit code from the parent's phone.

## Files

- `pairing.ts` — code generation, expiry (10 minutes), 3-attempt limit,
  accept / expire / mark-used. Pure functions, no UI, no network.
- `PairingScreen.tsx` — parent view: shows the code, QR placeholder,
  expiry, "Get a new code", and the link to the setup guide.
- `ChildJoinScreen.tsx` — child view: enter the code, join the family,
  then on to the setup guide on that device.

## Status: client flow only — LOCAL / DEMO codes

This scaffold generates and checks codes on the device so the flow can
be built and walked through. **That is not production pairing.** In the
real app:

1. The **server** generates the code and stores only a hash of it, with
   `family_id`, `child_id`, `expires_at` and `attempts` — see the
   `pairing_codes` table in `src/backend/schema.sql` and the
   `PairingCodeRow` type in `src/backend/api.ts`.
2. The child sends the code they typed to the server; the server checks
   the hash, expiry and attempts, then links the device to the family.
3. The server issues a device token (stored in SecureStore) for later
   sync. The 6-digit code is single-use and never reused.
4. A code generated on the parent's phone alone proves nothing to a
   server — do not ship the local-only flow.

## Rules the flow must keep

- A code is 6 digits, valid 10 minutes, 3 wrong guesses then it expires.
- "Get a new code" invalidates the old one (the server must do this too).
- Pairing links a device to a family — child id + device type only.
  It carries no content from the child's phone.
- Pairing does **not** turn on permissions. That is the next step, on
  the child's device, with the parent present — see `src/setup/`.
- A child who is not yet paired shows as "Not paired yet" on Home, and
  rules do not apply to their device until pairing + permissions are done.

## QR code

The parent screen has a QR placeholder. A real QR code (encoding the
same code, or a short pairing link) is added at first build with a QR
library, once the backend can verify what it encodes. Scanning is a
convenience — typing the 6 digits always works.
