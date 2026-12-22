import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Child, WatchWordAlert } from '../lib/types';
import { colors, friendlyMinutes, radius, sharedStyles, spacing } from '../theme';

export function ChildCard({ child, alerts }: { child: Child; alerts: WatchWordAlert[] }) {
  const urgent = alerts.filter((a) => a.tier === 'red' && !a.acknowledged).length;
  return (
    <View style={sharedStyles.card}>
      <Text style={sharedStyles.heading}>
        {child.name} <Text style={sharedStyles.muted}>· {child.device}</Text>
      </Text>
      <Text style={sharedStyles.body}>
        Daily limit: {friendlyMinutes(child.dailyLimitMinutes)}
      </Text>
      <Text style={sharedStyles.body}>
        Internet browsing: {child.internetOn ? 'On' : 'Off'}
      </Text>
      {urgent > 0 && (
        <View style={styles.urgentPill}>
          <Text style={styles.urgentText}>
            🔔 {urgent} urgent alert{urgent === 1 ? '' : 's'} — tap to look together
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  urgentPill: {
    backgroundColor: colors.amberSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: 'flex-start',
  },
  urgentText: { ...sharedStyles.bodyStrong, color: colors.ink },
});
