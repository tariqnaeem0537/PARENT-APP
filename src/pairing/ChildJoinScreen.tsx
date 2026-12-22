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
//
// UI: six big digit boxes a child can read at a glance, one hidden
// number-pad input behind them, forgiving plain-words errors, and a
// Join button that only lights up when all 6 numbers are in.

import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { checkPairingCode, normalisePairingCode, PAIRING_CODE_MAX_ATTEMPTS } from './pairing';
import type { PairingCode } from './pairing';
import { FriendlyButton } from '../components/FriendlyButton';
import { colors, radius, sharedStyles, spacing } from '../theme';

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
  const inputRef = useRef<TextInput>(null);
  const attemptsLeft = PAIRING_CODE_MAX_ATTEMPTS - pairing.attempts;
  const digits = normalisePairingCode(code).slice(0, 6);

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
    <ScrollView contentContainerStyle={sharedStyles.screen}>
      <View style={styles.intro}>
        <Text style={styles.heart}>💛</Text>
        <Text style={sharedStyles.display}>I&apos;m a child</Text>
        <Text style={sharedStyles.muted}>
          Ask your parent for the 6-number code on their phone, and type
          it here. This links your phone to your family — it doesn&apos;t
          let anyone read your messages.
        </Text>
      </View>

      <Pressable
        onPress={() => inputRef.current?.focus()}
        accessibilityRole="button"
        accessibilityLabel="Type the 6-number code from your parent"
        style={styles.boxes}
      >
        {Array.from({ length: 6 }, (_, i) => (
          <View
            key={i}
            style={[
              styles.box,
              i === digits.length && styles.boxNext,
              digits[i] !== undefined && styles.boxFilled,
            ]}
          >
            <Text style={styles.digit}>{digits[i] ?? ''}</Text>
          </View>
        ))}
        <TextInput
          ref={inputRef}
          value={code}
          onChangeText={(text) => {
            setCode(text);
            setError('');
          }}
          keyboardType="number-pad"
          maxLength={7}
          autoFocus
          style={styles.hiddenInput}
          accessibilityLabel="6-number code"
        />
      </Pressable>

      {error !== '' && (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      )}

      <FriendlyButton
        label="Join my family"
        onPress={join}
        disabled={digits.length !== 6}
        accessibilityHint={
          digits.length !== 6 ? 'Type all 6 numbers first' : 'Links this phone to your family'
        }
      />

      <Text style={[sharedStyles.small, styles.centred]}>
        {attemptsLeft} attempt{attemptsLeft === 1 ? '' : 's'} left for this code.
      </Text>
      <Text style={[sharedStyles.muted, styles.centred]}>
        Next, your parent will sit with you and turn on the permissions
        this app needs on your phone.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm, paddingTop: spacing.sm },
  heart: { fontSize: 44 },
  boxes: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  box: {
    flex: 1,
    aspectRatio: 0.82,
    minHeight: 64,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxNext: { borderColor: colors.teal },
  boxFilled: { backgroundColor: colors.tealSoft, borderColor: colors.teal },
  digit: { fontSize: 32, fontWeight: '800', color: colors.ink },
  hiddenInput: {
    position: 'absolute',
    opacity: 0,
    width: '100%',
    height: '100%',
  },
  errorCard: {
    backgroundColor: colors.amberSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  errorText: { ...sharedStyles.body, color: colors.ink },
  centred: { textAlign: 'center' },
});

export default ChildJoinScreen;
