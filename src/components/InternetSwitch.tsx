// InternetSwitch — parent turns a child's internet browsing on/off remotely.
// On iOS this shields Safari/browsers/web domains (ManagedSettings, stub).
// On Android it blocks browsers + applies the VPN web filter (stub).
// It is NOT a system-wide Wi-Fi/mobile-data kill-switch on either platform.
import React from 'react';
import { Text, View } from 'react-native';
import type { Child } from '../lib/types';

export function InternetSwitch({ child }: { child: Child }) {
  return (
    <View>
      <Text>Internet browsing: {child.internetOn ? 'On' : 'Off'}</Text>
      <Text>Tap to turn {child.internetOn ? 'off' : 'on'} for {child.name}.</Text>
    </View>
  );
}
