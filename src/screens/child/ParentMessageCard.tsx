// ParentMessageCard — a message the parent wrote to the child.
//
// Friendly card, big "Got it" button. Read means the child tapped
// "Got it" — that tap is the read receipt (existing design; display
// alone does not prove reading). This is the ONLY message text Beso
// ever shows: words the parent wrote themselves. The child's own
// messages are never read or shown anywhere in Beso.

import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { ParentMessage } from '../../backend/client';
import { FriendlyButton } from '../../components/FriendlyButton';
import { colors, sharedStyles } from '../../theme';

export function ParentMessageCard({
  message,
  onGotIt,
}: {
  message: ParentMessage;
  onGotIt: (messageId: string) => void;
}) {
  const [tapped, setTapped] = useState(false);
  const when = new Date(message.createdAt).toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <View style={[sharedStyles.card, styles.card]}>
      <Text style={sharedStyles.small}>💌 A message from your parent · {when}</Text>
      <Text style={styles.messageText}>{message.text}</Text>
      {tapped || message.status === 'read' ? (
        <Text style={sharedStyles.muted}>You tapped “Got it” — your parent knows you saw this. ✓</Text>
      ) : (
        <FriendlyButton
          label="Got it"
          onPress={() => {
            setTapped(true);
            onGotIt(message.id);
          }}
          accessibilityHint="Lets your parent know you saw their message"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.coralSoft, borderColor: colors.coral },
  messageText: { fontSize: 20, lineHeight: 28, color: colors.ink },
});

export default ParentMessageCard;
