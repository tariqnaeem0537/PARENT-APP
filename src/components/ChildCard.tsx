import React from 'react';
import { Text, View } from 'react-native';
import type { Child, WatchWordAlert } from '../lib/types';

export function ChildCard({ child, alerts }: { child: Child; alerts: WatchWordAlert[] }) {
  const urgent = alerts.filter((a) => a.tier === 'red' && !a.acknowledged).length;
  return (
    <View>
      <Text>{child.name} — {child.device}</Text>
      <Text>Daily limit: {child.dailyLimitMinutes}m</Text>
      <Text>Internet: {child.internetOn ? 'On' : 'Off'}</Text>
      {urgent > 0 && <Text>{urgent} urgent alert{urgent === 1 ? '' : 's'}</Text>}
    </View>
  );
}
