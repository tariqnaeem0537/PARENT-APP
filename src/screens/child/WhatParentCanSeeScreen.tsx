// WhatParentCanSeeScreen — Beso's honesty page, in a child's words.
//
// This is the core promise of the app, stated plainly enough for an
// 8-year-old and accurately enough to be true:
//  - Parent CAN see: screen time and app limits, arrivals at safe
//    places, and a notification naming a watch word + time if one is
//    used (never the message around it).
//  - Parent CANNOT see: the child's messages, who they talk to, photos,
//    or the watch-word list is never shown to the child either — the
//    words themselves stay confidential, so this page talks about "a
//    word your parent chose to watch for" without listing any.
// Wording must stay in step with src/lib/privacy.ts. If the privacy
// design ever changes, this page changes in the same commit.

import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FriendlyButton } from '../../components/FriendlyButton';
import { colors, sharedStyles, spacing } from '../../theme';

const CAN_SEE: { icon: string; title: string; body: string }[] = [
  {
    icon: '⏰',
    title: 'How much time you spend',
    body: 'Your parent can see how long you spend in apps like TikTok, Messenger, Snapchat and WhatsApp, and they can set time limits and downtime, and pause browsing. They set the limits with you.',
  },
  {
    icon: '📍',
    title: 'When you arrive somewhere safe',
    body: 'When you get to a safe place like home or school, your parent gets a note saying you arrived. Beso does not show them a map of everywhere you go.',
  },
  {
    icon: '🔔',
    title: 'If a worrying word pops up',
    body: 'Your parent picked some words to watch for — words that might mean someone is being unkind, or something is wrong. If one is used in Beso’s browser or search, your parent is told the word and the time straight away. Just the word. Not your message, and not who you were talking to. It is a prompt for them to check in with you, like a tap on the shoulder.',
  },
];

const CANNOT_SEE: { icon: string; title: string; body: string }[] = [
  {
    icon: '💬',
    title: 'Your messages',
    body: 'Your parent cannot read your messages — not in Messenger, WhatsApp, Snapchat, TikTok or anywhere else. Beso cannot and will not read them, and never shows your parent what you wrote or what anyone sent you. Your privacy is never compromised.',
  },
  {
    icon: '👥',
    title: 'Who you talk to',
    body: 'Beso does not tell your parent who you are chatting with.',
  },
  {
    icon: '📸',
    title: 'Your photos',
    body: 'Your photos and videos stay yours. Beso never looks at them.',
  },
];

function Section({ title, items }: { title: string; items: typeof CAN_SEE }) {
  return (
    <View style={styles.section}>
      <Text style={sharedStyles.title}>{title}</Text>
      {items.map((item) => (
        <View key={item.title} style={sharedStyles.card}>
          <Text style={sharedStyles.heading}>
            {item.icon} {item.title}
          </Text>
          <Text style={sharedStyles.body}>{item.body}</Text>
        </View>
      ))}
    </View>
  );
}

export function WhatParentCanSeeScreen({ onBack }: { onBack: () => void }) {
  return (
    <ScrollView contentContainerStyle={sharedStyles.screen}>
      <View style={styles.intro}>
        <Text style={sharedStyles.display}>What my parent can see</Text>
        <Text style={sharedStyles.muted}>
          Beso helps your parent look after you. It is not for spying.
          Here is exactly what it shares — and what it never shares.
        </Text>
      </View>

      <Section title="Your parent can see" items={CAN_SEE} />
      <Section title="Your parent cannot see" items={CANNOT_SEE} />

      <View style={[sharedStyles.card, styles.promise]}>
        <Text style={sharedStyles.heading}>🤝 Our promise</Text>
        <Text style={sharedStyles.body}>
          If something ever worries you — online or anywhere — you can
          tap “I need help” in Beso, or talk to a grown-up you trust.
          You will not be in trouble for asking for help.
        </Text>
      </View>

      <FriendlyButton label="Back" variant="soft" onPress={onBack} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm, paddingTop: spacing.sm },
  section: { gap: spacing.md },
  promise: { backgroundColor: colors.tealSoft, borderColor: colors.teal },
});

export default WhatParentCanSeeScreen;
