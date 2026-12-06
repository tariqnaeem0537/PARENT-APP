// Accessibility — spoken alerts + buzz/flash.
// Blind / low-vision: serious alerts are read aloud (expo-speech,
// phone's built-in voice, in the chosen language — see src/i18n/).
// Deaf / hard-of-hearing: serious alerts buzz (expo-haptics / vibration)
// in a buzz–buzz–long-buzz pattern, and flash on screen.
// Both settings are saved on the device. Neither feature reads message
// content — spoken alerts read the notification-only text from
// src/lib/privacy.ts (word + child + time), never a message.

import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { alertNotificationText } from '../lib/privacy';
import type { WatchWordAlert } from '../lib/types';
import { speechLocale } from '../i18n/languages';
import type { LanguageCode } from '../lib/types';

export interface AccessSettings {
  spokenAlerts: boolean;
  buzzForSeriousAlerts: boolean;
  language: LanguageCode;
}

export async function speakAlert(alert: WatchWordAlert, childName: string, settings: AccessSettings): Promise<void> {
  if (!settings.spokenAlerts) return;
  const text = alertNotificationText(alert, childName);
  await Speech.speak(text, { language: speechLocale(settings.language) });
}

export function stopSpeaking(): void {
  Speech.stop();
}

export async function buzzForSeriousAlert(): Promise<void> {
  // Buzz–buzz–long-buzz. Distinct from a normal notification.
  // On iPhone this works in the installed app, not reliably in a web page.
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  await new Promise((r) => setTimeout(r, 200));
  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  await new Promise((r) => setTimeout(r, 200));
  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
}

export async function handleSeriousAlert(alert: WatchWordAlert, childName: string, settings: AccessSettings): Promise<void> {
  // Flash is a UI state in AlertsScreen (red banner) — the caller sets it.
  // Sound + buzz happen here.
  if (settings.buzzForSeriousAlerts) await buzzForSeriousAlert();
  if (settings.spokenAlerts) await speakAlert(alert, childName, settings);
}
