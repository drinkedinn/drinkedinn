// src/components/sommelier/AiConsentCard.js
// One-time permission before the Innkeeper can send anything to the AI provider
// (Apple guideline 5.1.2(i): personal data shared with a third-party AI needs
// clear disclosure and the member's explicit permission first).
//
// What the server sends with each question (server/routes/sommelier.js): the
// member's name and headline, the places they rated (with their notes), visited
// and saved, and the chat messages themselves. The copy below says exactly that.
//
// The answer is stored per user id in AsyncStorage. It is a preference, not a
// credential, so the keystore is not needed (same reasoning as onboardingState).
// Anything other than a stored 'granted' counts as "not allowed".

import React from 'react';
import { View, Text, StyleSheet, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ORIGIN } from '../../api';
import { useTheme } from '../../theme/ThemeContext';
import { radius, type } from '../../theme/tokens';
import { Icon, Button } from '../ui';

const KEY_PREFIX = 'di_innkeeper_ai_consent_v1:';

export const CONSENT_GRANTED = 'granted';
export const CONSENT_DECLINED = 'declined';

function keyFor(userId) {
  return userId == null ? null : `${KEY_PREFIX}${userId}`;
}

/** Returns 'granted', 'declined' or null (never asked / unreadable). */
export async function loadAiConsent(userId) {
  const key = keyFor(userId);
  if (!key) return null;
  try {
    const v = await AsyncStorage.getItem(key);
    return v === CONSENT_GRANTED || v === CONSENT_DECLINED ? v : null;
  } catch {
    return null;
  }
}

export async function saveAiConsent(userId, value) {
  const key = keyFor(userId);
  if (!key) return;
  try { await AsyncStorage.setItem(key, value); } catch { /* best effort */ }
}

const SHARED = [
  { icon: 'person-outline', text: 'Your name and headline' },
  { icon: 'location-outline', text: "The places you've rated (with your notes), visited and saved" },
  { icon: 'chatbubble-ellipses-outline', text: 'The messages you send the Innkeeper' },
];

export default function AiConsentCard({ onAllow, onDecline, revisiting = false }) {
  const { t } = useTheme();

  const openPrivacy = () => Linking.openURL(`${ORIGIN}/privacy`).catch(() => {});

  return (
    <View style={styles.wrap}>
      <View style={[styles.crest, { backgroundColor: t.accentSoft, borderColor: t.accentBorder }]}>
        <Icon name="shield-checkmark-outline" size={26} color={t.accent} />
      </View>
      <Text style={[type.h2, { color: t.text, textAlign: 'center', marginTop: 16 }]} accessibilityRole="header">
        {revisiting ? 'What the Innkeeper sees' : 'Before you ask'}
      </Text>
      <Text style={[type.body, styles.lead, { color: t.textSecondary }]}>
        The Innkeeper is powered by AI. To answer you, it sends this to Anthropic, the AI provider
        behind it:
      </Text>

      <View style={[styles.list, { backgroundColor: t.surface, borderColor: t.border }]}>
        {SHARED.map((row) => (
          <View key={row.text} style={styles.row}>
            <View style={[styles.rowIcon, { backgroundColor: t.accentSoft }]}>
              <Icon name={row.icon} size={15} color={t.accent} />
            </View>
            <Text style={[type.body, { color: t.text, flex: 1, lineHeight: 20 }]}>{row.text}</Text>
          </View>
        ))}
      </View>

      <Text style={[type.caption, styles.note, { color: t.textMuted }]}>
        Nothing is sent until you allow it, and you can turn this off again from this screen.{' '}
        <Text
          style={{ color: t.textSecondary, fontWeight: '600' }}
          onPress={openPrivacy}
          accessibilityRole="link"
        >
          Privacy Policy
        </Text>
      </Text>

      <View style={styles.actions}>
        <Button label={revisiting ? 'Keep it on' : 'Allow'} onPress={onAllow} full size="lg" />
        <Button label={revisiting ? 'Turn off' : 'Not now'} onPress={onDecline} variant="secondary" full />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingTop: 32, paddingHorizontal: 20, paddingBottom: 24 },
  crest: {
    width: 60,
    height: 60,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    borderWidth: 1,
  },
  lead: { textAlign: 'center', marginTop: 8, marginHorizontal: 12, lineHeight: 22 },
  list: { marginTop: 20, borderWidth: 1, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  rowIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  note: { textAlign: 'center', marginTop: 14, marginHorizontal: 8, lineHeight: 18 },
  actions: { marginTop: 22, gap: 10 },
});
