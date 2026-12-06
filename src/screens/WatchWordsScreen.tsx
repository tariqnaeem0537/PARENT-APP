// WatchWordsScreen — default library, add / remove any word,
// restore defaults. Parents can type words in any language.
import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { WATCH_WORD_GROUPS } from '../watchwords/defaults';
import type { WatchWordState } from '../watchwords/store';

export function WatchWordsScreen({ state }: { state: WatchWordState }) {
  return (
    <ScrollView>
      <Text>Watch words</Text>
      <Text>Confidential — only you can see this list. Your child cannot see these words.</Text>
      <Text>These are the automatic defaults. Add or remove any word — defaults included. Restore defaults any time.</Text>
      {WATCH_WORD_GROUPS.map((g) => (
        <View key={g.id}>
          <Text>{g.title} ({g.tier === 'red' ? 'notify immediately' : 'review'})</Text>
          <Text>{g.description}</Text>
          {state.words.filter((w) => w.groupId === g.id).map((w) => (
            <Text key={w.id}>{w.word} — {w.isDefault ? 'Default' : 'Yours'} ×</Text>
          ))}
          <Text>Restore defaults</Text>
        </View>
      ))}
    </ScrollView>
  );
}
export default WatchWordsScreen;
