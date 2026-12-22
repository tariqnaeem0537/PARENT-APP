// InternetSwitch — parent turns a child's internet browsing on/off remotely.
// On iOS this shields Safari/browsers/web domains (ManagedSettings, stub).
// On Android it blocks browsers + applies the VPN web filter (stub).
// It is NOT a system-wide Wi-Fi/mobile-data kill-switch on either platform,
// and the copy says what it actually does in one friendly line.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Child } from '../lib/types';
import { colors, radius, sharedStyles, spacing } from '../theme';

export function InternetSwitch({ child }: { child: Child }) {
  return (
    <View style={sharedStyles.card}>
      <View style={styles.row}>
        <Text style={sharedStyles.heading}>Internet browsing</Text>
        <View style={[styles.pill, child.internetOn ? styles.pillOn : styles.pillOff]}>
          <Text style={styles.pillText}>{child.internetOn ? 'On' : 'Off'}</Text>
        </View>
      </View>
      <Text style={sharedStyles.muted}>
        {child.internetOn
          ? `${child.name} can browse the web. Tap to pause browsing on their phone.`
          : `Browsing is paused on ${child.name}'s phone. Tap to turn it back on.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  pill: {
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  pillOn: { backgroundColor: colors.tealSoft },
  pillOff: { backgroundColor: colors.amberSoft },
  pillText: { ...sharedStyles.bodyStrong, color: colors.tealDark },
});
