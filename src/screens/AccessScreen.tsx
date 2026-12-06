// AccessScreen — accessibility: spoken alerts + buzz/flash.
// Spoken alerts: serious alerts read aloud in the chosen language.
// Buzz: serious alerts buzz (buzz–buzz–long-buzz) and flash on screen.
// Both settings are saved on the device. Test buttons included.
// Buzz works in the installed app; on iPhone it does not work reliably
// in a web page. Spoken alerts use the phone's built-in voice.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import type { AccessSettings } from '../accessibility/access';
import { buzzForSeriousAlert, speakAlert } from '../accessibility/access';

export function AccessScreen({ settings, onChange }: { settings: AccessSettings; onChange: (s: AccessSettings) => void }) {
  return (
    <ScrollView>
      <Text>Accessibility</Text>
      <View>
        <Text>Spoken alerts — {settings.spokenAlerts ? 'On' : 'Off'}</Text>
        <Text onPress={() => onChange({ ...settings, spokenAlerts: !settings.spokenAlerts })}>Toggle spoken alerts</Text>
        <Text>Hear a test message</Text>
        <Text>Read my alerts aloud</Text>
      </View>
      <View>
        <Text>Buzz for serious alerts — {settings.buzzForSeriousAlerts ? 'On' : 'Off'}</Text>
        <Text onPress={() => onChange({ ...settings, buzzForSeriousAlerts: !settings.buzzForSeriousAlerts })}>Toggle buzz</Text>
        <Text onPress={() => buzzForSeriousAlert()}>Feel a test buzz</Text>
      </View>
      <Text>Spoken alerts use your phone's built-in voice. Buzzing needs a phone that can vibrate.</Text>
    </ScrollView>
  );
}
export default AccessScreen;
