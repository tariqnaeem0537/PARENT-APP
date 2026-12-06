# Setup guide — Connected, Not Consumed

**For parents. Do this with your child, holding their phone. About 10
minutes. You will need their device charged, and your Apple ID /
Google account handy.**

Nothing in this guide can be done remotely from your phone, and the app
cannot turn a permission on by itself — Apple and Google both require
the person holding the phone to tap Allow. That is by design, and it is
also why a child cannot quietly turn the protection off without you
noticing: most of these settings ask for the parent's approval to change.

## Step 1 — Install the app on your child's phone or iPad

Download **Connected, Not Consumed** from the App Store (iPhone / iPad)
or Google Play (Android) on your child's device. Open it and tap
**"I'm a child"**.

## Step 2 — Pair it with your phone

1. On **your** phone, open the app, go to your child's profile and tap
   **"Pair a child's phone"**.
2. You will see a 6-digit code, for example `123 456`. It lasts
   **10 minutes** and allows **3 tries**. If it runs out, tap "Get a
   new code".
3. Your child types the code into their app and taps **"Join my
   family"**. (A QR code option is added at first build — typing the
   numbers always works.)
4. When the code is accepted, their device is linked to your family.
   Pairing links a device to a family — it does not let you read their
   messages. You are only ever notified of which key word was used and
   which child, plus the time and the broad place it was seen.

## Step 3 — Turn on the permissions (on your child's device)

Work through the checklist in the app's setup guide. The exact steps
are shown there, per device. In short:

### iPhone / iPad

| Permission | Why | How |
|---|---|---|
| Apple Family Sharing — you as organiser / guardian | Apple only allows Screen Time controls for a child in your family group | Parent iPhone: Settings → Family → add the child. Under-13s get a child Apple ID you create. |
| Screen Time authorisation (FamilyControls) | Lets the app set time limits and block apps / categories | On the child's device: Setup guide → "Turn on Screen Time" → approve with the parent's Apple ID. Needs Apple's Family Controls approval first. |
| Location — Always | So you can see where they are, and get arrival alerts for home / school | Child's device: Settings → Privacy & Security → Location Services → Connected, Not Consumed → "Always". |
| Notifications | So your child sees "time is nearly up" warnings on their own phone | Child's device: Settings → Notifications → Connected, Not Consumed → Allow Notifications. |

### Android

| Permission | Why | How |
|---|---|---|
| Usage access | Lets the app see how long each app has been used, so limits work | Child's device: Settings → Apps → Special app access → Usage access → Connected, Not Consumed → Allow. |
| Accessibility service | Lets the app step in the moment a blocked app is opened | Child's device: Settings → Accessibility → Installed services → Connected, Not Consumed → on. Only used to block apps — never to read other apps. |
| Display over other apps | Lets the app show the "time is up" screen over a blocked app | Child's device: Settings → Apps → Special app access → Display over other apps → Allow. |
| Location — Allow all the time | So you can see where they are, and get arrival alerts | Child's device: Settings → Location → App permissions → Connected, Not Consumed → "Allow all the time". |
| Notifications | So your child sees "time is nearly up" warnings | Child's device: Settings → Notifications → Connected, Not Consumed → Allow. |

If a permission stays off, the guide tells you what still works — for
example, without Location the map and safe-place alerts do not work,
but time limits still do.

## Step 4 — Test it together

Do this with your child, so they know what to expect:

1. On your phone, set their daily limit to **1 minute**, wait, and
   check their phone shows "time is up". Then put the limit back.
2. Walk to a safe place (home or school) and check the arrival shows
   on your map.
3. Agree together what happens when a watch word is used: you get a
   notification with the word and their name, then you talk about it
   together. You never read their messages.

## What cannot be done

- **Remotely:** permissions cannot be turned on from the parent's phone.
  If your child is away from you, wait until you are together.
- **In the Simulator:** iOS Screen Time cannot be tested in the iOS
  Simulator at all. Step 4 needs a real iPhone or iPad.
- **Without the backend:** pairing and syncing rules between phones
  needs the live server (Supabase / Firebase). Until it is connected,
  pairing in the app is a local demo — the code is generated on the
  parent's phone and is not verified by a server. Do not rely on it
  until the backend is live.
- **Secretly:** the app cannot read your child's messages in iMessage,
  WhatsApp, Instagram or any other app, and it is not designed to. If a
  word is used in the supervised browser, you are notified of the word
  and the child — that is the prompt for a conversation.

## If something goes wrong

- **Code expired / too many tries:** tap "Get a new code" on the
  parent's phone and start Step 2 again.
- **"Screen Time won't turn on":** check the child is in your Family
  Sharing group, you are the organiser / guardian, and the Family
  Controls entitlement has been approved (see
  `docs/ENTITLEMENT_REQUEST.md`).
- **"Usage access won't stay on" (Android):** some phones turn it off
  to save battery. Open the app once a day, and turn off battery
  optimisation for it in Settings → Battery.
- **Location stops updating:** check Location is still "Always" /
  "Allow all the time", and that Low Power Mode / battery saver is not
  pausing it.
