// FriendlyButton — one big, calm button used across parent and child UI.
// Minimum 60 tall on child screens, rounded, with a clear pressed state
// and a proper accessibility role/label (the scaffold previously used
// <Text onPress>, which screen readers and small fingers both struggle
// with).

import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, radius, spacing, touch, type } from '../theme';

export type FriendlyButtonVariant = 'primary' | 'coral' | 'soft' | 'quiet';

export function FriendlyButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  variant?: FriendlyButtonVariant;
  disabled?: boolean;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.label, variant === 'soft' || variant === 'quiet' ? styles.labelDark : styles.labelLight]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touch.childButtonHeight,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: colors.tealDark },
  coral: { backgroundColor: colors.coralDark },
  soft: { backgroundColor: colors.tealSoft },
  quiet: { backgroundColor: 'transparent', borderWidth: 2, borderColor: colors.border },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  disabled: { opacity: 0.45 },
  label: { ...type.button, textAlign: 'center' },
  labelLight: { color: colors.white },
  labelDark: { color: colors.tealDark },
});

export default FriendlyButton;
