// theme.ts — Beso shared design language (parent + child).
//
// Brand: warm teal + coral, from the app icon (teal background, coral
// adult figure, small coral heart). Rounded corners, generous spacing,
// large readable type, big touch targets. Friendly and calm — Beso is a
// family agreement, never surveillance, and the UI should feel that way
// on both phones.
//
// Child screens use the larger end of everything: body text is never
// below 15, buttons are at least 56 tall, and sentences stay short.

import { StyleSheet } from 'react-native';

export const colors = {
  /** Deep teal — headings, primary buttons. */
  tealDark: '#0B5E5A',
  /** Main teal — accents, progress, links. */
  teal: '#0F7A74',
  /** Pale teal wash — card highlights, selected states. */
  tealSoft: '#E1F2F0',
  /** Coral — warmth, hearts, the help button. */
  coral: '#FF7A66',
  /** Deeper coral for text on white (contrast). */
  coralDark: '#D94F3D',
  /** Pale coral wash. */
  coralSoft: '#FFE9E4',
  /** Warm cream page background. */
  background: '#FFF9F2',
  /** Card background. */
  card: '#FFFFFF',
  /** Main text — very dark teal, softer than black. */
  ink: '#173F3D',
  /** Secondary text. */
  muted: '#5A7370',
  /** Hairlines and card borders. */
  border: '#D9E9E6',
  /** Gentle amber for "nearly time" states — never alarm red for children. */
  amber: '#F2B544',
  amberSoft: '#FDF0D7',
  white: '#FFFFFF',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  md: 16,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

export const type = {
  /** Big friendly greeting. */
  display: { fontSize: 32, lineHeight: 38, fontWeight: '800' as const },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '800' as const },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '700' as const },
  body: { fontSize: 17, lineHeight: 24, fontWeight: '400' as const },
  bodyStrong: { fontSize: 17, lineHeight: 24, fontWeight: '700' as const },
  small: { fontSize: 15, lineHeight: 21, fontWeight: '400' as const },
  button: { fontSize: 18, lineHeight: 24, fontWeight: '700' as const },
} as const;

/** Minimum touch target. Children get 56; never go below 48 anywhere. */
export const touch = {
  childButtonHeight: 60,
  minTarget: 48,
} as const;

export const sharedStyles = StyleSheet.create({
  screen: {
    flexGrow: 1,
    backgroundColor: colors.background,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  display: { ...type.display, color: colors.ink },
  title: { ...type.title, color: colors.ink },
  heading: { ...type.heading, color: colors.ink },
  body: { ...type.body, color: colors.ink },
  bodyStrong: { ...type.bodyStrong, color: colors.ink },
  muted: { ...type.body, color: colors.muted },
  small: { ...type.small, color: colors.muted },
});

/** "45 minutes" / "1 hour 5 minutes" / "2 hours" — words, not "135m". */
export function friendlyMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  if (total < 60) return `${total} minute${total === 1 ? '' : 's'}`;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  const hourPart = `${hours} hour${hours === 1 ? '' : 's'}`;
  return rest === 0 ? hourPart : `${hourPart} ${rest} minute${rest === 1 ? '' : 's'}`;
}

/** "21:00" → "9:00pm", "07:00" → "7:00am". Leaves odd input untouched. */
export function friendlyTime(hhmm: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return hhmm;
  const hour24 = Number(match[1]);
  const minute = match[2];
  const suffix = hour24 >= 12 ? 'pm' : 'am';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${hour12}:${minute}${suffix}`;
}
