// ChildJoinScreen — child view.
// The child installs the same app, taps "I'm a child", and enters the
// 6-digit code from the parent's phone. Nothing on this screen asks the
// child for content from their phone, and nothing here can read another
// app — it only links this device to the parent's family so rules can
// sync. After a code is accepted, the child is taken to the setup guide
// on their own device, with the parent sitting with them.
//
// LOCAL / DEMO ONLY until the backend is live: checkPairingCode runs
// against a code generated on the parent's phone (see
// src/pairing/pairing.ts). In the real app the code is sent to the
// server, which verifies it and links the device.
import React, { useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { checkPairingCode, normalisePairingCode, PAIRING_CODE_MAX_ATTEMPTS } from './pairing';
import type { PairingCode } from './pairing';

export function ChildJoinScreen({
  pairing,
  onAccepted,
  onPairingUpdated,
}: {
  /** The code the parent generated (passed in the demo flow). */
  pairing: PairingCode;
  /** Called with the accepted code once the child has joined. */
  onAccepted: (pairing: PairingCode) => void;
  /** Called whenever a check updates attempts / status. */
  onPairingUpdated: (pairing: PairingCode) => void;
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const attemptsLeft = PAIRING_CODE_MAX_ATTEMPTS - pairing.attempts;

  const join = () => {
    const clean = normalisePairingCode(code);
    if (clean.length !== 6) {
      setError('The code is 6 numbers — ask your parent to read it out again.');
      return;
    }
    const result = checkPairingCode(pairing, clean);
    onPairingUpdated(result.pairing);
    if (!result.ok) {
      setError(
        result.reason === 'expired'
          ? 'That code has run out — ask your parent for a new one.'
          : result.reason === 'too-many-attempts'
            ? 'Too many tries — ask your parent for a new code.'
            : result.reason === 'already-used'
              ? 'That code has already been used — ask your parent for a new one.'
              : `That code didn't match — ${PAIRING_CODE_MAX_ATTEMPTS - result.pairing.attempts} tries left.`,
      );
      return;
    }
    setError('');
    onAccepted(result.pairing);
  };

  return (
    <ScrollView>
      <Text>I&apos;m a child</Text>
      <Text>
        Ask your parent for the 6-number code on their phone, and type it
        here. This links your phone to your family — it doesn&apos;t let
        anyone read your messages.
      </Text>
      <View>
        <TextInput
          value={code}
          onChangeText={setCode}
          placeholder="123 456"
          keyboardType="number-pad"
          maxLength={7}
        />
        <Text onPress={join}>Join my family</Text>
      </View>
      {error !== '' && <Text>{error}</Text>}
      <Text>{attemptsLeft} attempt{attemptsLeft === 1 ? '' : 's'} left for this code.</Text>
      <Text>
        Next, your parent will sit with you and turn on the permissions
        this app needs on your phone.
      </Text>
    </ScrollView>
  );
}
export default ChildJoinScreen;
