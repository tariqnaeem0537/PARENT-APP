// ChildLocationScreen — map + safe places (prototype match).
// Uses react-native-maps on the real app; the prototype used a static
// fallback map where the interactive map could not run.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { LocationUpdate, SafePlace } from '../lib/types';

export function ChildLocationScreen({ childName, location, places }: { childName: string; location?: LocationUpdate; places: SafePlace[] }) {
  return (
    <ScrollView>
      <Text>{childName} — Location</Text>
      {location ? (
        <Text>Here now: {location.placeName ?? `${location.latitude}, ${location.longitude}`} at {location.time}</Text>
      ) : (
        <Text>No location yet.</Text>
      )}
      {places.map((p) => (
        <View key={p.id}><Text>{p.name} — safe place, {p.radiusMetres}m</Text></View>
      ))}
      <Text>Map: react-native-maps (native build). Location needs Always permission + parent consent.</Text>
    </ScrollView>
  );
}
export default ChildLocationScreen;
