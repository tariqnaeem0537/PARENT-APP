// i18n — 20 languages, matching the prototype.
// Main 12 are fully translated in the prototype; the other 8 translate
// headings/navigation, with some longer copy falling back to English.
// In the native app, add full translations per language before launch —
// do not ship a language listed as "fully translated" unless it is.

import type { LanguageCode } from '../lib/types';

export interface Language {
  code: LanguageCode;
  name: string; // name in its own language
  nameEn: string;
  rtl: boolean;
  fullyTranslated: boolean;
}

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', nameEn: 'English', rtl: false, fullyTranslated: true },
  { code: 'es', name: 'Español', nameEn: 'Spanish', rtl: false, fullyTranslated: true },
  { code: 'fr', name: 'Français', nameEn: 'French', rtl: false, fullyTranslated: true },
  { code: 'de', name: 'Deutsch', nameEn: 'German', rtl: false, fullyTranslated: true },
  { code: 'it', name: 'Italiano', nameEn: 'Italian', rtl: false, fullyTranslated: true },
  { code: 'pt', name: 'Português', nameEn: 'Portuguese', rtl: false, fullyTranslated: true },
  { code: 'zh', name: '中文', nameEn: 'Chinese', rtl: false, fullyTranslated: true },
  { code: 'ja', name: '日本語', nameEn: 'Japanese', rtl: false, fullyTranslated: true },
  { code: 'ko', name: '한국어', nameEn: 'Korean', rtl: false, fullyTranslated: true },
  { code: 'ar', name: 'العربية', nameEn: 'Arabic', rtl: true, fullyTranslated: true },
  { code: 'hi', name: 'हिन्दी', nameEn: 'Hindi', rtl: false, fullyTranslated: true },
  { code: 'vi', name: 'Tiếng Việt', nameEn: 'Vietnamese', rtl: false, fullyTranslated: true },
  // Partial in the prototype — headings/navigation translated, longer copy falls back to English:
  { code: 'th', name: 'ไทย', nameEn: 'Thai', rtl: false, fullyTranslated: false },
  { code: 'id', name: 'Bahasa Indonesia', nameEn: 'Indonesian', rtl: false, fullyTranslated: false },
  { code: 'fil', name: 'Filipino', nameEn: 'Filipino', rtl: false, fullyTranslated: false },
  { code: 'tr', name: 'Türkçe', nameEn: 'Turkish', rtl: false, fullyTranslated: false },
  { code: 'nl', name: 'Nederlands', nameEn: 'Dutch', rtl: false, fullyTranslated: false },
  { code: 'pl', name: 'Polski', nameEn: 'Polish', rtl: false, fullyTranslated: false },
  { code: 'ru', name: 'Русский', nameEn: 'Russian', rtl: false, fullyTranslated: false },
  { code: 'uk', name: 'Українська', nameEn: 'Ukrainian', rtl: false, fullyTranslated: false },
];

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

// Spoken alerts use the phone's built-in voice in the chosen language
// (expo-speech). If a language has no voice on the device, fall back
// to English and say so in the Access screen — do not fail silently.
export function speechLocale(code: LanguageCode): string {
  const map: Record<LanguageCode, string> = {
    en: 'en-AU', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', it: 'it-IT',
    pt: 'pt-PT', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', ar: 'ar-SA',
    hi: 'hi-IN', vi: 'vi-VN', th: 'th-TH', id: 'id-ID', fil: 'fil-PH',
    tr: 'tr-TR', nl: 'nl-NL', pl: 'pl-PL', ru: 'ru-RU', uk: 'uk-UA',
  };
  return map[code];
}
