// src/components/compose/DrinkPicker.js
// Horizontal mood selector. The emoji is content — it ships with the post and
// says what KIND of moment this was — not decorative UI chrome.
//
// This was a list of ten drinks, seven of them alcohol, shown on the composer
// every time anyone posted. It still writes the same `drink` column server-side
// so nothing had to migrate; only what it offers changed.

import React from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../theme/ThemeContext';
import { radius, type } from '../../theme/tokens';
import { Bounce } from '../ui';

export const DRINKS = [
  { emoji: '✨', label: 'A moment' },
  { emoji: '🌇', label: 'The view' },
  { emoji: '🍽️', label: 'The table' },
  { emoji: '🎶', label: 'The music' },
  { emoji: '👥', label: 'The people' },
  { emoji: '🧭', label: 'Exploring' },
  { emoji: '☕', label: 'Slow one' },
  { emoji: '🌙', label: 'Late night' },
  { emoji: '🎉', label: 'Celebrating' },
  { emoji: '🏖️', label: 'Away' },
];

export default function DrinkPicker({ value, onChange }) {
  const { t } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {DRINKS.map((d) => {
        const active = d.emoji === value;
        return (
          <Bounce
            key={d.emoji}
            haptic={null}
            scaleTo={0.9}
            onPress={() => { try { Haptics.selectionAsync(); } catch {} onChange(d.emoji); }}
            accessibilityLabel={d.label}
          >
            <View
              style={[
                styles.chip,
                {
                  backgroundColor: active ? t.accentSoft : t.surface,
                  borderColor: active ? t.accent : t.border,
                  borderWidth: active ? 1.8 : 1,
                },
              ]}
            >
              <Text style={{ fontSize: 20 }}>{d.emoji}</Text>
              <Text style={[type.caption, { color: active ? t.accentText : t.textMuted, fontWeight: active ? '700' : '500' }]}>
                {d.label}
              </Text>
            </View>
          </Bounce>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 16, gap: 9, paddingVertical: 2 },
  chip: { alignItems: 'center', gap: 3, paddingHorizontal: 14, paddingVertical: 9, borderRadius: radius.md, minWidth: 66 },
});
