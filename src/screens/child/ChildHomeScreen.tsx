// ChildHomeScreen — the child's own home screen.
//
// What a child sees when they open Beso: a greeting with their name,
// how much time they have left today (shown positively), any message
// from their parent, their safe places (street addresses only,
// read-only), and three big clear buttons: "I need help",
// "What my parent can see", and their places. Nothing here shows watch
// words, message content from the child's phone, or coordinates —
// by design, and the copy says so plainly.
//
// Data arrives as props (same pattern as the parent screens); wiring to
// src/backend/client.ts (fetchMyMessages / fetchMyPlaces with the device
// token) happens in the navigation layer at first device build.

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Child, SafePlace } from '../../lib/types';
import type { ParentMessage } from '../../backend/client';
import { FriendlyButton } from '../../components/FriendlyButton';
import { TimeLeftCard } from '../../components/TimeLeftCard';
import { ParentMessageCard } from './ParentMessageCard';
import { colors, radius, sharedStyles, spacing } from '../../theme';

export function ChildHomeScreen({
  child,
  minutesUsedToday,
  places,
  parentMessage,
  onGotIt,
  onNeedHelp,
  onWhatParentCanSee,
}: {
  child: Child;
  minutesUsedToday: number;
  /** Safe places, street addresses only. Read-only for the child. */
  places: SafePlace[];
  /** Latest unread parent-written message, if any. */
  parentMessage?: ParentMessage | null;
  /** Child tapped "Got it" — that tap is the read receipt. */
  onGotIt: (messageId: string) => void;
  onNeedHelp: () => void;
  onWhatParentCanSee: () => void;
}) {
  const firstName = child.name.trim().split(/\s+/)[0] || child.name;
  return (
    <ScrollView contentContainerStyle={sharedStyles.screen}>
      <View style={styles.greeting}>
        <Text style={sharedStyles.display}>Hi, {firstName}! 👋</Text>
        <Text style={sharedStyles.muted}>Here is your day at a glance.</Text>
      </View>

      {parentMessage ? (
        <ParentMessageCard message={parentMessage} onGotIt={onGotIt} />
      ) : null}

      <TimeLeftCard
        minutesUsed={minutesUsedToday}
        dailyLimitMinutes={child.dailyLimitMinutes}
      />

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.heading}>My safe places</Text>
        <Text style={sharedStyles.muted}>
          When you arrive at one of these places, your parent gets a
          little note saying you got there safely.
        </Text>
        {places.length === 0 ? (
          <Text style={sharedStyles.body}>
            No safe places yet. Your parent can add places like home and
            school.
          </Text>
        ) : (
          places.map((place) => (
            <View key={place.id} style={styles.placeRow}>
              <Text style={styles.placePin}>📍</Text>
              <View style={styles.placeText}>
                <Text style={sharedStyles.bodyStrong}>{place.name}</Text>
                <Text style={sharedStyles.small}>{place.address}</Text>
              </View>
            </View>
          ))
        )}
      </View>

      <FriendlyButton
        label="What my parent can see"
        variant="soft"
        onPress={onWhatParentCanSee}
        accessibilityHint="A simple list of what Beso shares with your parent, and what it never shares"
      />
      <FriendlyButton
        label="I need help"
        variant="coral"
        onPress={onNeedHelp}
        accessibilityHint="Tell your parent you need help, and see other people who can help"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  greeting: { gap: spacing.xs, paddingTop: spacing.sm },
  placeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.tealSoft,
    borderRadius: radius.lg,
    padding: spacing.md,
  },
  placePin: { fontSize: 22 },
  placeText: { flex: 1, gap: 2 },
});

export default ChildHomeScreen;
