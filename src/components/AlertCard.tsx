// AlertCard — notification-only. Shows word, child, time, broad place.
// Never shows message text (there is none to show — see src/lib/privacy.ts).
import React from 'react';
import { Text, View } from 'react-native';
import type { WatchWordAlert } from '../lib/types';

export function AlertCard({ alert, childName, text }: { alert: WatchWordAlert; childName: string; text: string }) {
  return (
    <View>
      <Text>{alert.tier === 'red' ? 'Serious alert' : 'Alert'} — {childName}</Text>
      <Text>{text}</Text>
      <Text>Listen · Buzz me · Acknowledge / Dismiss</Text>
    </View>
  );
}
