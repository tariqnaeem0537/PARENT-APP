// HomeScreen — family dashboard (prototype match).
// Demo data in the prototype is replaced here by the backend store;
// the UI shape is the same: child cards with today's time vs limit,
// current place, new alerts, internet switch, and Add a child.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Child, WatchWordAlert } from '../lib/types';
import { ChildCard } from '../components/ChildCard';

export function HomeScreen({ children, alerts, onPairChild, onOpenSetupGuide }: {
  children: Child[];
  alerts: WatchWordAlert[];
  /** Open PairingScreen for a child. */
  onPairChild: (childId: string) => void;
  /** Open SetupGuideScreen for a child. */
  onOpenSetupGuide: (childId: string) => void;
}) {
  const urgent = alerts.filter((a) => a.tier === 'red' && !a.acknowledged).length;
  const unpaired = children.filter((c) => !c.paired);
  return (
    <ScrollView>
      <Text>Your family today</Text>
      {urgent > 0 && <Text>{urgent} urgent alert{urgent === 1 ? '' : 's'} need{urgent === 1 ? 's' : ''} your attention</Text>}
      {children.length === 0 && <Text>No children added yet — tap “Add a child”.</Text>}
      {children.map((child) => (
        <ChildCard key={child.id} child={child} alerts={alerts.filter((a) => a.childId === child.id)} />
      ))}
      {unpaired.map((child) => (
        <View key={`pair-${child.id}`}>
          <Text>{child.name} — Not paired yet</Text>
          <Text>
            {child.name}&apos;s phone isn&apos;t linked yet, so rules don&apos;t
            apply to it. Pair it, then follow the setup guide on their phone.
          </Text>
          <Text onPress={() => onPairChild(child.id)}>Pair a child&apos;s phone — {child.name}</Text>
          <Text onPress={() => onOpenSetupGuide(child.id)}>Setup guide — {child.name}</Text>
        </View>
      ))}
    </ScrollView>
  );
}
export default HomeScreen;
