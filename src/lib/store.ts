// Family store — in-memory for the scaffold.
// The real app replaces this with Supabase (see src/backend/README.md).
// Children, rules, alerts and watch words sync via the backend; the
// store shape here matches the backend tables.
import type { Child, WatchWordAlert } from './types';
import type { PairingCode } from '../pairing/pairing';
import { markPairingCodeUsed } from '../pairing/pairing';

export interface FamilyState {
  children: Child[];
  alerts: WatchWordAlert[];
  /** Pairing codes issued by the parent (local/demo until the backend is live). */
  pairings: PairingCode[];
}

export const EMPTY_STATE: FamilyState = { children: [], alerts: [], pairings: [] };

/**
 * linkChild — mark a child as paired after their code was accepted.
 * Also marks that code used, so it cannot be reused. In the real app
 * the server does this verification and linking; this local version
 * exists so the flow can be walked through before the backend is live.
 * Returns a new state — never mutates the input.
 */
export function linkChild(state: FamilyState, pairing: PairingCode): FamilyState {
  const used = markPairingCodeUsed(pairing);
  return {
    ...state,
    children: state.children.map((c) =>
      c.id === pairing.childId
        ? { ...c, paired: true, pairedAt: new Date().toISOString() }
        : c,
    ),
    pairings: state.pairings.map((p) => (p.code === pairing.code && p.childId === pairing.childId ? used : p)),
  };
}

/** Children whose device has not been paired yet — Home shows this plainly. */
export function unpairedChildren(state: FamilyState): Child[] {
  return state.children.filter((c) => !c.paired);
}
