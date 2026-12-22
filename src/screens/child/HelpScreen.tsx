// HelpScreen — "I need help", impossible to miss and calm to use.
//
// One big button, a simple confirmation so it is not sent by accident,
// and reassuring copy throughout: asking for help is always okay and
// never gets the child in trouble. Kids Helpline (1800 55 1800, free,
// 24/7 in Australia) is always on screen, not hidden behind the button.
//
// HONESTY NOTE: the SOS endpoint now exists (2026-12-22):
// POST /api/child/help with the child device token creates a
// permanent help_requests record (child + time only, no content)
// and the parent sees it at the top of the Alerts tab. The
// navigation layer should pass onRequestHelp={() => requestHelp()}
// from src/backend/client.ts. The screen still must not claim a
// parent was notified unless the callback actually succeeded; if no
// handler is passed, the button explains that and points to Kids
// Helpline and a trusted grown-up instead of pretending.

import React, { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FriendlyButton } from '../../components/FriendlyButton';
import { colors, sharedStyles, spacing } from '../../theme';

type HelpState = 'idle' | 'confirm' | 'sending' | 'sent' | 'failed';

export function HelpScreen({
  onRequestHelp,
  onBack,
}: {
  /** Sends the help request to the parent. Resolves only if it was sent. */
  onRequestHelp?: () => Promise<void>;
  onBack: () => void;
}) {
  const [state, setState] = useState<HelpState>('idle');

  const send = async () => {
    if (!onRequestHelp) {
      setState('failed');
      return;
    }
    setState('sending');
    try {
      await onRequestHelp();
      setState('sent');
    } catch {
      setState('failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={sharedStyles.screen}>
      <View style={styles.intro}>
        <Text style={sharedStyles.display}>I need help</Text>
        <Text style={sharedStyles.muted}>
          If something feels wrong, scary or unkind — online or anywhere —
          asking for help is always okay. You will not be in trouble.
        </Text>
      </View>

      {state === 'sent' ? (
        <View style={[sharedStyles.card, styles.sentCard]}>
          <Text style={sharedStyles.heading}>✓ Your parent has been told</Text>
          <Text style={sharedStyles.body}>
            They know you need help and will check in with you. Stay
            somewhere you feel safe.
          </Text>
        </View>
      ) : state === 'confirm' || state === 'sending' ? (
        <View style={sharedStyles.card}>
          <Text style={sharedStyles.heading}>Tell your parent you need help?</Text>
          <Text style={sharedStyles.body}>
            Your parent will get a message straight away saying you need
            help.
          </Text>
          <FriendlyButton
            label={state === 'sending' ? 'Sending…' : 'Yes, tell my parent'}
            variant="coral"
            disabled={state === 'sending'}
            onPress={send}
          />
          <FriendlyButton
            label="Not now"
            variant="quiet"
            disabled={state === 'sending'}
            onPress={() => setState('idle')}
          />
        </View>
      ) : (
        <>
          <FriendlyButton
            label="Tell my parent I need help"
            variant="coral"
            onPress={() => setState('confirm')}
            accessibilityHint="Asks you to confirm, then tells your parent straight away"
          />
          {state === 'failed' && (
            <Text style={styles.failed}>
              Sorry — that did not send. Please tell a grown-up you trust,
              or call Kids Helpline below. You can also try again.
            </Text>
          )}
        </>
      )}

      <View style={sharedStyles.card}>
        <Text style={sharedStyles.heading}>📞 Kids Helpline — 1800 55 1800</Text>
        <Text style={sharedStyles.body}>
          Free, any time, day or night. You can talk to a kind person
          about anything. You do not have to say your name.
        </Text>
        <FriendlyButton
          label="Call Kids Helpline"
          variant="soft"
          onPress={() => {
            void Linking.openURL('tel:1800551800');
          }}
        />
      </View>

      <FriendlyButton label="Back" variant="quiet" onPress={onBack} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  intro: { gap: spacing.sm, paddingTop: spacing.sm },
  sentCard: { backgroundColor: colors.tealSoft, borderColor: colors.teal },
  failed: { ...sharedStyles.body, color: colors.coralDark },
});

export default HelpScreen;
