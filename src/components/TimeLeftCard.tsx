// TimeLeftCard — today's screen time, shown positively.
//
// The child sees time they HAVE, not a countdown to punishment:
// "You have 45 minutes left today", with a friendly progress bar that
// fills as the day is used. Near the end it turns gentle amber with
// "nearly time to finish up" — never alarm red, never shaming words.
// Used on the child home screen; the same card shape works for parents.

import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, friendlyMinutes, radius, sharedStyles, spacing } from '../theme';

export function TimeLeftCard({
  minutesUsed,
  dailyLimitMinutes,
}: {
  minutesUsed: number;
  dailyLimitMinutes: number;
}) {
  const limit = Math.max(0, dailyLimitMinutes);
  const used = Math.max(0, minutesUsed);
  const left = Math.max(0, limit - used);
  const fractionUsed = limit > 0 ? Math.min(1, used / limit) : 1;
  const nearlyDone = left > 0 && left <= 15;
  const done = left <= 0;

  const headline = done
    ? 'That is all your screen time for today'
    : `You have ${friendlyMinutes(left)} left today`;
  const subline = done
    ? 'Great job finishing up. Your time starts again tomorrow.'
    : nearlyDone
      ? 'Nearly time to finish up — start wrapping up what you are doing.'
      : `You have used ${friendlyMinutes(used)} of your ${friendlyMinutes(limit)} today.`;

  return (
    <View style={sharedStyles.card} accessibilityLabel={`${headline}. ${subline}`}>
      <Text style={sharedStyles.heading}>{headline}</Text>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: limit, now: Math.min(used, limit) }}
      >
        <View
          style={[
            styles.fill,
            {
              width: `${Math.round(fractionUsed * 100)}%`,
              backgroundColor: nearlyDone || done ? colors.amber : colors.teal,
            },
          ]}
        />
      </View>
      <Text style={sharedStyles.muted}>{subline}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.tealSoft,
    overflow: 'hidden',
    marginVertical: spacing.xs,
  },
  fill: {
    height: '100%',
    borderRadius: radius.pill,
  },
});

export default TimeLeftCard;
