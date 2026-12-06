# Watch words

The default library lives in `defaults.ts` — 43 words/phrases in 6 tiered
groups, and it is the **automatic default** for every new child.

| Group | Tier | Shaun's words | Suggested additions |
|---|---|---|---|
| Grooming / predators | Red | — | "don't tell your parents", "our secret", "send me a pic", "nude pic", "are you alone?", "meet me" |
| Self-harm | Red | suicide | "kill myself", "i want to die", "cut myself", "self-harm", "end it all" |
| Eating & body image | Red | bulimia | anorexia, purge/purging, pro-ana, thinspo, "skip meals", "i hate my body" |
| Mood & mental health | Amber | — | "hate myself", depressed, anxious, lonely, worthless |
| Bullying | Amber (one red) | bullying, ugly | fat, stupid, loser, "nobody likes you", "kill yourself" (red), freak |
| Scams & danger | Red | — | "send money", "gift card", "don't tell anyone", "send your address" |

Rules:

- **Add or subtract any word** — defaults included. `store.ts`:
  `addWord()`, `removeWord()`, `restoreDefaults()`, `toggleGroup()`.
- Removing a default does not delete it from the library; Restore defaults
  brings it back, per group or for all groups.
- Duplicates (case-insensitive) are rejected.
- Parents can type their own words **in any language** — matching is
  language-agnostic text matching in the supervised browser / in-app text.
- Matching happens **only** in the supervised browser and in-app text.
  It never reads iMessage, WhatsApp, Instagram, TikTok, Snapchat, Safari,
  or keystrokes in other apps.
- An alert contains only `{ word, childId, time, broadPlace }` — see
  `src/lib/privacy.ts`. No message text is stored or shown.
- Self-harm alerts always show help (Kids Helpline 1800 55 1800, Lifeline
  13 11 14 in Australia, 000 if a child may be in immediate danger).
  Localise that line per language — do not remove it.
