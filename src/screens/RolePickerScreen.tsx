// RolePickerScreen — the first screen after installing Beso.
//
// One app for the whole family (Shaun, 2026-12-22): the app does not
// know whether this phone belongs to a parent or a child until it
// asks. "I'm a parent" goes to sign-in; "I'm a child" goes to the
// 6-digit pairing code (src/pairing/ChildJoinScreen.tsx). The choice
// is remembered by the navigation layer, and a child's phone never
// shows the parent side. No navigation library is assumed — the
// parent/child callbacks are supplied by whatever wires the app up,
// same pattern as the other screens.

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FriendlyButton } from '../components/FriendlyButton';
import { colors, sharedStyles, spacing } from '../theme';

export function RolePickerScreen({
  onParent,
  onChild,
}: {
  /** "I'm a parent" — go to parent sign-in. */
  onParent: () => void;
  /** "I'm a child" — go to the pairing-code screen. */
  onChild: () => void;
}) {
  return (
    <ScrollView contentContainerStyle={sharedStyles.screen}>
      <View style={styles.intro}>
        <Text style={styles.heart}>💛</Text>
        <Text style={sharedStyles.display}>Who is this phone for?</Text>
        <Text style={sharedStyles.muted}>
          Beso helps families agree on screen time — with love, not
          spying. Tell us who will use this phone.
        </Text>
      </View>

      <FriendlyButton
        label="I'm a parent"
        variant="primary"
        onPress={onParent}
        accessibilityHint="Sign in to see how everyone is doing today"
      />
      <FriendlyButton
        label="I'm a child"
        variant="coral"
        onPress={onChild}
        accessibilityHint="Type in the 6-number code from your parent's phone"
      />

      <Text style={[sharedStyles.small, styles.centred]}>
        Parents sign in to see how everyone is doing. Children type in
        the 6-number code from their parent&apos;s phone — no account,
        no password.
      </Text>

      <View style={[sharedStyles.card, styles.promise]}>
        <Text style={sharedStyles.heading}>🤝 Our promise</Text>
        <Text style={sharedStyles.body}>
          Beso tells a parent which watch word was used and which
          child — never the message itself. Alerts are a prompt to
          talk, not a way to spy.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm, paddingTop: spacing.sm, alignItems: 'center' },
  heart: { fontSize: 44 },
  centred: { textAlign: 'center', color: colors.muted },
  promise: { backgroundColor: colors.tealSoft, borderColor: colors.teal },
});

export default RolePickerScreen;
