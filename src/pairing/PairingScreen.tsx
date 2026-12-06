// PairingScreen — parent view.
// Shows the 6-digit code for one child, a QR placeholder, expiry and
// attempts left, and what happens next (setup guide on the child's phone).
// The QR placeholder is deliberate: a real QR code (expo-camera / a QR
// library) is wired up at first build, once the backend can verify the
// code it encodes. The code on screen is the same code the child types
// in on ChildJoinScreen — nothing else is shared.
//
// LOCAL / DEMO ONLY until the backend is live: this screen shows a code
// generated on the parent's phone (see src/pairing/pairing.ts). In the
// real app the server generates and verifies the code.
import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { Child } from '../lib/types';
import {
  formatPairingCode,
  generatePairingCode,
  PAIRING_CODE_MAX_ATTEMPTS,
  PAIRING_CODE_TTL_MINUTES,
} from './pairing';
import type { PairingCode } from './pairing';

export function PairingScreen({
  child,
  familyId,
  onPaired,
  onOpenSetupGuide,
}: {
  child: Child;
  familyId: string;
  /** Called when the parent confirms the child has joined (demo flow). */
  onPaired: (childId: string) => void;
  onOpenSetupGuide: (childId: string) => void;
}) {
  const [pairing, setPairing] = useState<PairingCode>(() =>
    generatePairingCode(child.id, familyId),
  );
  const attemptsLeft = PAIRING_CODE_MAX_ATTEMPTS - pairing.attempts;
  return (
    <ScrollView>
      <Text>Pair {child.name}&apos;s phone</Text>
      <Text>
        {child.name} needs this app on their {child.device.toLowerCase()}.
        They open it, tap “I&apos;m a child”, and enter this code.
      </Text>
      <View>
        <Text>{formatPairingCode(pairing.code)}</Text>
        <Text>
          Valid for {PAIRING_CODE_TTL_MINUTES} minutes · {attemptsLeft} attempt
          {attemptsLeft === 1 ? '' : 's'} left
        </Text>
        <Text onPress={() => setPairing(generatePairingCode(child.id, familyId))}>
          Get a new code
        </Text>
      </View>
      <View>
        <Text>QR code — coming at first build</Text>
        <Text>
          The child will be able to scan a QR code instead of typing the
          numbers. The QR image is added once the backend can verify the
          code it encodes.
        </Text>
      </View>
      <Text>
        Next: sit with {child.name} and follow the setup guide on their
        phone — the permissions there have to be turned on by you, on that
        device. They can&apos;t be turned on remotely from your phone.
      </Text>
      <Text onPress={() => onOpenSetupGuide(child.id)}>Open the setup guide</Text>
      <Text onPress={() => onPaired(child.id)}>
        {child.name} has joined — mark as paired
      </Text>
      <Text>
        Demo note: until the live backend is connected, “mark as paired”
        only records the link on this phone. Real pairing is verified by
        the server — see src/pairing/README.md.
      </Text>
    </ScrollView>
  );
}
export default PairingScreen;
