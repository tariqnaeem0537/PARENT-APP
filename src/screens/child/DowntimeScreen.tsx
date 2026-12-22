// DowntimeScreen — time-up / bedtime, calm and never punitive.
//
// Shown when the daily limit is used up or downtime (bedtime) starts.
// Copy frames it as rest, not punishment: no "blocked", no "you have
// been cut off", no shaming. It always says when apps come back, and
// the help button stays available — a child who needs help during
// downtime must still be able to ask. (In the real app the native
// shield/downtime is enforced by iOS Screen Time / Android; those
// modules are still stubs, so this screen is the friendly face that
// will sit in front of them.)

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FriendlyButton } from '../../components/FriendlyButton';
import { colors, friendlyTime, sharedStyles, spacing } from '../../theme';

export function DowntimeScreen({
  reason,
  backAt,
  onNeedHelp,
}: {
  /** 'limit' = daily time used up; 'bedtime' = downtime hours. */
  reason: 'limit' | 'bedtime';
  /** When apps come back, "07:00" style. */
  backAt: string;
  onNeedHelp: () => void;
}) {
  const back = friendlyTime(backAt);
  return (
    <ScrollView contentContainerStyle={[sharedStyles.screen, styles.screen]}>
      <Text style={styles.moon}>🌙</Text>
      <Text style={[sharedStyles.display, styles.centred]}>
        {reason === 'bedtime' ? 'Time to rest your eyes' : 'That is all for today'}
      </Text>
      <Text style={[sharedStyles.body, styles.centred]}>
        {reason === 'bedtime'
          ? `Your apps are having a sleep too. They will be back at ${back}.`
          : `You have used your screen time for today — well done finishing up. Your apps will be back at ${back}.`}
      </Text>
      <Text style={[sharedStyles.muted, styles.centred]}>
        Maybe a snack, a stretch, or a chat with someone at home?
      </Text>

      <View style={styles.helpWrap}>
        <FriendlyButton
          label="I need help"
          variant="coral"
          onPress={onNeedHelp}
          accessibilityHint="This always works, even during downtime"
        />
        <Text style={[sharedStyles.small, styles.centred]}>
          This button always works, even now.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    backgroundColor: colors.tealDark,
    justifyContent: 'center',
    paddingVertical: spacing.xxl,
  },
  moon: { fontSize: 64, textAlign: 'center' },
  centred: { textAlign: 'center', color: colors.white },
  helpWrap: { gap: spacing.sm, marginTop: spacing.lg },
});

export default DowntimeScreen;
