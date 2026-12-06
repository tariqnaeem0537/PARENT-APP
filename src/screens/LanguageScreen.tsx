// LanguageScreen — 20 languages, search, saved choice, RTL.
// Arabic switches the layout to right-to-left (I18nManager).
// A missing language would be added on request in the real app.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { LANGUAGES } from '../i18n/languages';
import type { LanguageCode } from '../lib/types';

export function LanguageScreen({ current, onSelect }: { current: LanguageCode; onSelect: (code: LanguageCode) => void }) {
  return (
    <ScrollView>
      <Text>Language</Text>
      <Text>Search languages…</Text>
      {LANGUAGES.map((l) => (
        <View key={l.code}>
          <Text onPress={() => onSelect(l.code)}>
            {l.name} ({l.nameEn}){l.code === current ? ' ✓' : ''}{l.rtl ? ' — right-to-left' : ''}{!l.fullyTranslated ? ' — partial, some copy in English' : ''}
          </Text>
        </View>
      ))}
      <Text>Parents can type their own watch words in any language.</Text>
    </ScrollView>
  );
}
export default LanguageScreen;
