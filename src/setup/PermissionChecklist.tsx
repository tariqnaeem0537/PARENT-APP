// PermissionChecklist — the setup guide's tick list.
// One item per permission, with why it is needed, the exact steps on
// the child's device, and what still works if it stays off.
// In this scaffold the parent ticks each item by hand as they do it.
// The real app must replace the manual tick with a real check: query
// the permission / native module and only show a tick when the system
// says it is granted. Never show a permission as granted on trust.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { DevicePlatform, PermissionItem } from './permissions';
import { permissionsFor } from './permissions';

export function PermissionChecklist({ platform }: { platform: DevicePlatform }) {
  const items: PermissionItem[] = permissionsFor(platform);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const doneCount = items.filter((i) => done[i.id]).length;
  const allDone = doneCount === items.length;
  return (
    <ScrollView>
      <Text>
        Permissions — {platform === 'ios' ? 'iPhone / iPad' : 'Android'} ({doneCount} of {items.length} done)
      </Text>
      <Text>
        Tick each one as you turn it on, on the child’s device. In this
        version the ticks are manual — the finished app will check each
        permission itself and only tick it when the phone says it is on.
      </Text>
      {items.map((item) => (
        <View key={item.id}>
          <Text onPress={() => setDone((d) => ({ ...d, [item.id]: !d[item.id] }))}>
            {done[item.id] ? '✓' : '○'} {item.name}
          </Text>
          <Text>Why: {item.why}</Text>
          <Text>How: {item.howTo}</Text>
          <Text>If this stays off: {item.ifOff}</Text>
        </View>
      ))}
      {allDone && (
        <Text>
          All permissions done — this child’s phone is set up. Rules you
          change on your phone will now apply here.
        </Text>
      )}
    </ScrollView>
  );
}
export default PermissionChecklist;
