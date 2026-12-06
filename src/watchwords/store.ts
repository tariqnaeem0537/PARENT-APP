// Watch-word store — add / remove any word, restore defaults.
// Defaults are the automatic starting list. A parent may subtract ANY
// word, including defaults, and add their own in any language.
// Removing a word never deletes it from the default library —
// restoreDefaults() brings it back. Matching is case-insensitive and
// trims whitespace; duplicates (case-insensitive) are rejected.

import { DEFAULT_WATCH_WORDS, WATCH_WORD_GROUPS } from './defaults';
import type { WatchWord, WatchWordGroupId } from './defaults';

export interface WatchWordState {
  words: WatchWord[];
  groups: { id: WatchWordGroupId; enabled: boolean }[];
}

export function initialState(): WatchWordState {
  return {
    words: [...DEFAULT_WATCH_WORDS],
    groups: WATCH_WORD_GROUPS.map((g) => ({ id: g.id, enabled: g.enabled })),
  };
}

export function addWord(state: WatchWordState, word: string, groupId: WatchWordGroupId): WatchWordState {
  const clean = word.trim().toLowerCase();
  if (!clean) throw new Error('Enter a word or phrase first.');
  const duplicate = state.words.some((w) => w.word.toLowerCase() === clean && w.groupId === groupId);
  if (duplicate) throw new Error('That word is already in this group.');
  const custom: WatchWord = {
    id: `custom-${Date.now()}`,
    word: word.trim(),
    groupId,
    tier: 'amber',
    isDefault: false,
    isCustom: true,
  };
  return { ...state, words: [...state.words, custom] };
}

export function removeWord(state: WatchWordState, wordId: string): WatchWordState {
  // Any word may be removed, default or custom. Restore brings it back.
  return { ...state, words: state.words.filter((w) => w.id !== wordId) };
}

export function restoreDefaults(state: WatchWordState, groupId?: WatchWordGroupId): WatchWordState {
  const toRestore = DEFAULT_WATCH_WORDS.filter(
    (d) => (!groupId || d.groupId === groupId) && !state.words.some((w) => w.id === d.id),
  );
  return { ...state, words: [...state.words, ...toRestore] };
}

export function toggleGroup(state: WatchWordState, groupId: WatchWordGroupId, enabled: boolean): WatchWordState {
  return {
    ...state,
    groups: state.groups.map((g) => (g.id === groupId ? { ...g, enabled } : g)),
  };
}

export function activeWords(state: WatchWordState): WatchWord[] {
  const enabled = new Set(state.groups.filter((g) => g.enabled).map((g) => g.id));
  return state.words.filter((w) => enabled.has(w.groupId));
}
