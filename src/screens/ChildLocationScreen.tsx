// ChildLocationScreen — safe places as street addresses only.
// No map coordinates are shown anywhere (Shaun, 2026-12-06).
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { SafePlace } from '../lib/types';

export function ChildLocationScreen({ childName, places }: { childName: string; places: SafePlace[] }) {
  return (
    <ScrollView>
      <Text>{childName} — Safe places</Text>
      {places.map((p) => (
        <View key={p.id}><Text>{p.name} — {p.address} ({p.radiusMetres}m)</Text></View>
      ))}
      <Text>Safe places are street addresses only. Your child can see them here, but cannot add, change or delete them — only a parent can.</Text>
    </ScrollView>
  );
}
export default ChildLocationScreen;
