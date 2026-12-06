// ChildTodayScreen — app-by-app usage + 7-day chart (prototype match).
// The app list is in the parent's own order: in the live app this is
// a press-and-hold drag list (e.g. react-native-draggable-flatlist),
// and the new order is saved with saveAppOrder(childId, order) from
// src/backend/client.ts. The server returns the list in that order;
// apps with no saved order go after them, most-used first.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { AppUsage, Child } from '../lib/types';

export function ChildTodayScreen({ child, usage }: { child: Child; usage: AppUsage[] }) {
  const total = usage.reduce((s, u) => s + u.minutesToday, 0);
  return (
    <ScrollView>
      <Text>{child.name} — Today</Text>
      <Text>{total}m / {child.dailyLimitMinutes}m</Text>
      {usage.length === 0 && <Text>No screen time tracked yet.</Text>}
      {usage.map((u) => (
        <View key={u.appName}>
          <Text>{u.appName} — {u.minutesToday}m{u.limitMinutes ? ` / ${u.limitMinutes}m` : ''}</Text>
        </View>
      ))}
      <Text>7-day chart: wire to usage history in the backend (usage_daily table) at first build.</Text>
    </ScrollView>
  );
}
export default ChildTodayScreen;
