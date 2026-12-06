// privacy.ts — THE guardrail for the whole app.
// Shaun's confirmed rule (2026-12-01): the parent is notified ONLY of
// which key word was used and which child (plus time and broad place).
// The parent must NOT be able to read messages.
//
// Every alert in the app must be created through createAlert().
// It refuses any input that looks like message content, a sender, or a
// recipient. If a future feature needs more than { word, childId, time,
// broadPlace }, Shaun must approve it first — do not add it silently.

import type { AlertTier, BroadPlace, WatchWordAlert } from './types';

const FORBIDDEN_KEYS = [
  'messageText', 'message', 'content', 'text', 'body',
  'sender', 'recipient', 'to', 'from', 'conversation', 'chat',
  'screenshot', 'photo', 'image', 'url',
];

export function createAlert(input: {
  word: string;
  childId: string;
  time?: string;
  broadPlace: BroadPlace;
  tier: AlertTier;
  groupId: string;
  // No other fields are accepted. In particular, do NOT pass message
  // content, sender, or recipient here.
  [key: string]: unknown;
}): WatchWordAlert {
  for (const key of Object.keys(input)) {
    if (FORBIDDEN_KEYS.includes(key)) {
      throw new Error(
        `Privacy guard: alert field "${key}" is forbidden. ` +
        `Alerts may contain only word, childId, time and broadPlace.`,
      );
    }
  }
  if (!input.word || !input.childId) {
    throw new Error('Privacy guard: alert needs a word and a childId.');
  }
  return {
    id: `alert-${Date.now()}`,
    word: input.word,
    childId: input.childId,
    time: input.time ?? new Date().toISOString(),
    broadPlace: input.broadPlace,
    tier: input.tier,
    groupId: input.groupId,
    acknowledged: false,
  };
}

/** Human-readable notification text. Word + child + time only. */
export function alertNotificationText(
  alert: WatchWordAlert,
  childName: string,
): string {
  const when = new Date(alert.time).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  const level = alert.tier === 'red' ? 'Serious alert' : 'Alert';
  return `${level} — ${childName} — "${alert.word}" — ${when} — ${alert.broadPlace}. ` +
    `Talk with ${childName} about it. No message is shown.`;
}
