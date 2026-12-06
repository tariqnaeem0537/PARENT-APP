// AlertsScreen — tiered, notification-only alerts.
// Each alert shows ONLY word, child, time and broad place.
// No message text is shown, read aloud, or stored. See src/lib/privacy.ts.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { alertNotificationText } from '../lib/privacy';
import type { WatchWordAlert } from '../lib/types';
import { AlertCard } from '../components/AlertCard';

export function AlertsScreen({ alerts, childNameFor }: { alerts: WatchWordAlert[]; childNameFor: (childId: string) => string }) {
  return (
    <ScrollView>
      <Text>Alerts</Text>
      <Text>You are notified which word was used and which child. You do not read the message — talk with your child about it.</Text>
      {alerts.length === 0 && <Text>No alerts yet.</Text>}
      {alerts.map((a) => (
        <AlertCard key={a.id} alert={a} childName={childNameFor(a.childId)} text={alertNotificationText(a, childNameFor(a.childId))} />
      ))}
    </ScrollView>
  );
}
export default AlertsScreen;
