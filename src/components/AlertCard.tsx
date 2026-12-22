// AlertCard — notification-only. Shows word, child, time, broad place.
// Never shows message text (there is none to show — see src/lib/privacy.ts).
// Framing is a prompt to talk, not an accusation.
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { WatchWordAlert } from '../lib/types';
import { colors, sharedStyles } from '../theme';

export function AlertCard({ alert, childName, text }: { alert: WatchWordAlert; childName: string; text: string }) {
  const serious = alert.tier === 'red';
  return (
    <View style={[sharedStyles.card, serious && styles.seriousCard]}>
      <Text style={sharedStyles.heading}>
        {serious ? '🔔 Serious alert' : '🔔 Alert'} — {childName}
      </Text>
      <Text style={sharedStyles.body}>{text}</Text>
      <Text style={sharedStyles.small}>
        This is a prompt to check in with {childName} — no message is shown.
      </Text>
      <Text style={sharedStyles.muted}>Listen · Buzz me · Acknowledge / Dismiss</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  seriousCard: { backgroundColor: colors.amberSoft, borderColor: colors.amber },
});
