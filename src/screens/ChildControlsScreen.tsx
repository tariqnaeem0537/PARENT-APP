// ChildControlsScreen — internet switch, daily limit, downtime,
// per-app limits, and Remove this child (two taps to confirm).
// Calls src/native/screenTime.ts (iOS, stub) or androidControls.ts
// (Android, stub) — neither works on a device yet. See NATIVE_BUILD_PLAN.md.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Child } from '../lib/types';
import { InternetSwitch } from '../components/InternetSwitch';

export function ChildControlsScreen({ child, onRemove, onOpenSetupGuide }: {
  child: Child;
  onRemove: (childId: string) => void;
  /** Open SetupGuideScreen for this child. */
  onOpenSetupGuide: (childId: string) => void;
}) {
  const [armRemove, setArmRemove] = useState(false);
  return (
    <ScrollView>
      <Text>{child.name} — Controls</Text>
      {!child.paired && (
        <Text>
          {child.name}&apos;s phone isn&apos;t paired yet — rules won&apos;t
          apply until you pair it and finish the setup guide on their phone.
        </Text>
      )}
      <InternetSwitch child={child} />
      <Text>Daily limit: {child.dailyLimitMinutes} minutes</Text>
      <Text>Downtime (bedtime): {child.downtimeStart} – {child.downtimeEnd}</Text>
      <Text>Per-app limits: set in the Today screen, applied via the native module at first build.</Text>
      <View>
        <Text>Setup guide</Text>
        <Text>
          Pairing and permissions have to be done on {child.name}&apos;s
          phone, with you there. The guide walks through it step by step.
        </Text>
        <Text onPress={() => onOpenSetupGuide(child.id)}>
          Open the setup guide — {child.name}
        </Text>
      </View>
      <View>
        <Text>Remove this child</Text>
        <Text onPress={() => (armRemove ? onRemove(child.id) : setArmRemove(true))}>
          {armRemove ? 'Tap again to confirm removal' : 'Remove this child'}
        </Text>
        {armRemove && <Text onPress={() => setArmRemove(false)}>Cancel</Text>}
      </View>
    </ScrollView>
  );
}
export default ChildControlsScreen;
