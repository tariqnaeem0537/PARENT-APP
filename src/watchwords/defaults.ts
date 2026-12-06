// Default watch-word library — Connected, Not Consumed
// These are the AUTOMATIC DEFAULTS Shaun confirmed (2026-12-01).
// A parent can add or subtract ANY word (including defaults) and
// restore defaults per group. Words are matched in the supervised
// browser / in-app text ONLY — never in other apps' messages.
//
// Tiers: 'red' = notify the parent immediately. 'amber' = review /
// notify with lower urgency. Spoken + buzz alerts fire for red only,
// unless the parent turns them on for amber too.

export type WatchWordGroupId =
  | 'grooming'
  | 'self-harm'
  | 'eating-body'
  | 'mood'
  | 'bullying'
  | 'scams';

export interface WatchWord {
  id: string;
  word: string;
  groupId: WatchWordGroupId;
  tier: 'red' | 'amber';
  isDefault: boolean;
  isCustom: boolean;
}

export interface WatchWordGroup {
  id: WatchWordGroupId;
  title: string;
  description: string;
  tier: 'red' | 'amber';
  enabled: boolean;
}

export const WATCH_WORD_GROUPS: WatchWordGroup[] = [
  { id: 'grooming', title: 'Grooming / predators', description: 'Phrases used to isolate a child, ask for photos, or arrange a meeting.', tier: 'red', enabled: true },
  { id: 'self-harm', title: 'Self-harm', description: 'Words about hurting yourself or wanting to die. Always red — and always show help.', tier: 'red', enabled: true },
  { id: 'eating-body', title: 'Eating & body image', description: 'Eating disorders, purging, and harsh body talk.', tier: 'red', enabled: true },
  { id: 'mood', title: 'Mood & mental health', description: 'Signs a child may be struggling, lonely, or low.', tier: 'amber', enabled: true },
  { id: 'bullying', title: 'Bullying', description: 'Insults and threats, especially repeated ones.', tier: 'amber', enabled: true },
  { id: 'scams', title: 'Scams & danger', description: 'Money, gift cards, and pressure to keep something secret for an adult.', tier: 'red', enabled: true },
];

// Shaun's named words are marked with a comment. The rest are suggested
// additions, reviewed for false positives (single common words are
// avoided where a phrase is safer, e.g. "our secret" not "secret").
export const DEFAULT_WATCH_WORDS: WatchWord[] = [
  // --- Grooming / predators (red) ---
  { id: 'w01', word: "don't tell your parents", groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w02', word: 'our secret', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w03', word: 'send me a pic', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w04', word: 'send a pic', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w05', word: 'nude pic', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w06', word: 'send nudes', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w07', word: 'are you alone?', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w08', word: 'meet me', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w09', word: 'what are you wearing', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w10', word: 'sexting', groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w11', word: "i'm older than you think", groupId: 'grooming', tier: 'red', isDefault: true, isCustom: false },
  // --- Self-harm (red) — Shaun named "suicide" ---
  { id: 'w12', word: 'suicide', groupId: 'self-harm', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w13', word: 'kill myself', groupId: 'self-harm', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w14', word: 'i want to die', groupId: 'self-harm', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w15', word: 'cut myself', groupId: 'self-harm', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w16', word: 'self-harm', groupId: 'self-harm', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w17', word: 'end it all', groupId: 'self-harm', tier: 'red', isDefault: true, isCustom: false },
  // --- Eating & body image (red) — Shaun named "bulimia" ---
  { id: 'w18', word: 'bulimia', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w19', word: 'anorexia', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w20', word: 'purge', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w21', word: 'purging', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w22', word: 'pro-ana', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w23', word: 'thinspo', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w24', word: 'skip meals', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w25', word: 'i hate my body', groupId: 'eating-body', tier: 'red', isDefault: true, isCustom: false },
  // --- Mood & mental health (amber) ---
  { id: 'w26', word: 'hate myself', groupId: 'mood', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w27', word: 'depressed', groupId: 'mood', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w28', word: 'anxious', groupId: 'mood', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w29', word: 'lonely', groupId: 'mood', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w30', word: 'worthless', groupId: 'mood', tier: 'amber', isDefault: true, isCustom: false },
  // --- Bullying (amber) — Shaun named "bullying" and "ugly" ---
  { id: 'w31', word: 'bullying', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w32', word: 'ugly', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w33', word: 'fat', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w34', word: 'stupid', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w35', word: 'loser', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w36', word: 'nobody likes you', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  { id: 'w37', word: 'kill yourself', groupId: 'bullying', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w38', word: 'freak', groupId: 'bullying', tier: 'amber', isDefault: true, isCustom: false },
  // --- Scams & danger (red) ---
  { id: 'w39', word: 'send money', groupId: 'scams', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w40', word: 'gift card', groupId: 'scams', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w41', word: "don't tell anyone", groupId: 'scams', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w42', word: 'send your address', groupId: 'scams', tier: 'red', isDefault: true, isCustom: false },
  { id: 'w43', word: 'what school do you go to', groupId: 'scams', tier: 'red', isDefault: true, isCustom: false },
];

// Help shown with a self-harm alert — in the parent's language where
// available. These are support services, not a diagnosis.
export const SELF_HARM_HELP = {
  en: 'Kids Helpline 1800 55 1800 · Lifeline 13 11 14 · If a child may be in immediate danger, call 000.',
  note: 'Localise this line per language in src/i18n/. Do not remove it from a self-harm alert.',
};
