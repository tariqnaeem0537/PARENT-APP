// SetupGuideScreen — step-by-step parent guide for a child's phone.
// Do this WITH the child, holding their phone. Nothing here can be
// done remotely from the parent's phone, and the app cannot grant a
// permission by itself — iOS and Android both make the person holding
// the phone tap Allow in Settings or a system prompt.
//
// Steps: 1) install the app on the child's device, 2) pair with the
// 6-digit code, 3) turn on the permissions for that platform
// (PermissionChecklist), 4) test it together (a limit, a blocked app,
// a safe-place arrival). See docs/SETUP_GUIDE.md for the full written
// version a parent can follow without the app open.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Child } from '../lib/types';
import { PermissionChecklist } from './PermissionChecklist';
import type { DevicePlatform } from './permissions';

export function SetupGuideScreen({
  child,
  onOpenPairing,
}: {
  child: Child;
  onOpenPairing: (childId: string) => void;
}) {
  const platform: DevicePlatform =
    child.device === 'iPhone' || child.device === 'iPad' ? 'ios' : 'android';
  const [step, setStep] = useState(1);
  return (
    <ScrollView>
      <Text>Set up {child.name}&apos;s {child.device}</Text>
      <Text>
        Do this together, holding {child.name}&apos;s phone. You need
        about 10 minutes, their device charged, and your Apple ID /
        Google account handy.
      </Text>

      <View>
        <Text>Step 1 — Install the app on their phone</Text>
        <Text>
          Download Connected, Not Consumed from the App Store
          {platform === 'ios' ? '' : ' / Google Play'} on {child.name}
          &apos;s {child.device}. Open it and tap “I&apos;m a child”.
        </Text>
        <Text onPress={() => setStep(2)}>Done — next step</Text>
      </View>

      <View>
        <Text>Step 2 — Pair it with your phone</Text>
        <Text>
          On your phone, open Pair a child&apos;s phone and read out the
          6-digit code. {child.name} types it in here. The code lasts 10
          minutes and allows 3 tries.
        </Text>
        <Text onPress={() => onOpenPairing(child.id)}>Open pairing</Text>
        <Text onPress={() => setStep(3)}>Paired — next step</Text>
      </View>

      {step >= 3 && (
        <View>
          <Text>Step 3 — Turn on the permissions</Text>
          <Text>
            These have to be turned on on {child.name}&apos;s phone, by
            you, in Settings. The app can open the right Settings page,
            but only you can tap Allow.
          </Text>
          <PermissionChecklist platform={platform} />
          <Text onPress={() => setStep(4)}>Permissions done — next step</Text>
        </View>
      )}

      {step >= 4 && (
        <View>
          <Text>Step 4 — Test it together</Text>
          <Text>
            1. On your phone, set {child.name}&apos;s daily limit to 1
            minute, wait, and check their phone shows “time is up”.
            Then put the limit back. 2. Walk to a safe place (home or
            school) and check the arrival shows on your map. 3. Agree
            together what happens when a watch word is used: you get a
            notification with the word and their name, then you talk
            about it — you never read their messages.
          </Text>
          <Text>
            Simulator note: Screen Time cannot be tested in the iOS
            Simulator at all — this step needs a real iPhone or iPad.
          </Text>
        </View>
      )}
    </ScrollView>
  );
}
export default SetupGuideScreen;
