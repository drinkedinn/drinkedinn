// src/screens/account/AccountScreen.js
// The account hub: identity card, quick stats, and every settings entry point.

import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, Alert } from 'react-native';
import { useTheme } from '../../theme/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { radius, type } from '../../theme/tokens';
import { Screen, Header, Avatar, Icon, Bounce, Button } from '../../components/ui';
import { SettingsGroup, SettingsRow } from '../../components/SettingsRow';
import { isBiometricAvailable, isLockEnabled } from '../../lib/appLock';
import api from '../../api';
import useInnkeeperAvailable from '../../hooks/useInnkeeperAvailable';
import useAgeVerificationAvailable from '../../hooks/useAgeVerificationAvailable';

function StatTile({ value, label, icon }) {
  const { t } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: t.surfaceAlt }]}>
      <Icon name={icon} size={16} color={t.accent} />
      <Text style={[type.h2, { color: t.text, marginTop: 6 }]}>{value ?? 0}</Text>
      <Text style={[type.caption, { color: t.textMuted }]}>{label}</Text>
    </View>
  );
}

export default function AccountScreen({ navigation }) {
  const { t, mode, pref } = useTheme();
  const { user, logout, refresh } = useAuth();
  const innkeeperAvailable = useInnkeeperAvailable();
  // Hidden until the server has a verification provider to hand the check to.
  // Without one, the screen behind this row could only say "not available".
  const ageCheckAvailable = useAgeVerificationAvailable();
  const [resendState, setResendState] = useState('idle');   // idle | sending | sent

  const resendVerification = useCallback(async () => {
    setResendState('sending');
    try {
      const { data } = await api.post('/auth/resend-verification', {});
      if (data?.alreadyVerified) {
        await refresh();
        setResendState('idle');
        return;
      }
      // The endpoint reports whether a provider actually took the message.
      // Saying "check your inbox" when nothing was sent is the same lie the
      // registration response used to tell.
      if (data?.emailSent) {
        setResendState('sent');
      } else {
        setResendState('idle');
        Alert.alert('Not sent', 'Email is not set up yet. Please try again later.');
      }
    } catch (e) {
      setResendState('idle');
      Alert.alert('Not sent', e?.response?.data?.error || 'Could not send the verification email.');
    }
  }, [refresh]);
  const [lockOn, setLockOn] = useState(false);
  const [bioAvailable, setBioAvailable] = useState(false);

  const load = useCallback(async () => {
    setBioAvailable(await isBiometricAvailable());
    setLockOn(await isLockEnabled());
    try { await refresh(); } catch {}
  }, [refresh]);

  useEffect(() => {
    load();
    const unsub = navigation.addListener('focus', load);
    return unsub;
  }, [navigation]);

  const confirmLogout = () => {
    Alert.alert('Log out', 'You can sign back in any time.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: logout },
    ]);
  };

  const themeLabel = pref === 'system' ? 'System' : pref === 'dark' ? 'Dark' : 'Light';

  return (
    <Screen>
      <Header title="Account" large border={false} />
      <ScrollView contentContainerStyle={{ paddingBottom: 140 }} showsVerticalScrollIndicator={false}>
        {/* Identity card */}
        <Bounce
          haptic={null}
          scaleTo={0.995}
          onPress={() => navigation.navigate('EditProfile')}
          style={[styles.identity, { backgroundColor: t.surface, borderColor: t.border }]}
        >
          <Avatar uri={user?.avatar} name={user?.name} size={62} />
          <View style={{ flex: 1, marginLeft: 14 }}>
            <View style={styles.nameRow}>
              <Text style={[type.h2, { color: t.text }]} numberOfLines={1}>{user?.name}</Text>
              {!!user?.verified && <Icon name="checkmark-circle" size={16} color={t.blue} />}
              {!!user?.premium && <Icon name="star" size={14} color={t.accent} />}
            </View>
            <Text style={[type.caption, { color: t.textMuted, marginTop: 2 }]} numberOfLines={1}>
              {user?.title || 'DrinkedInn Member'}
            </Text>
            <Text style={[type.caption, { color: t.accent, marginTop: 6, fontWeight: '600' }]}>
              Edit profile
            </Text>
          </View>
          <Icon name="chevron-forward" size={18} color={t.textMuted} />
        </Bounce>

        {/* Stats */}
        <View style={styles.stats}>
          <StatTile value={user?.connections} label="Connections" icon="people-outline" />
          <StatTile value={user?.postCount} label="Moments" icon="sparkles-outline" />
          <StatTile value={user?.current_streak} label="Day streak" icon="flame-outline" />
        </View>

        {!user?.email_verified && (
          <View style={[styles.notice, { backgroundColor: t.accentSoft, borderColor: t.accentBorder }]}>
            <Icon name="mail-unread-outline" size={18} color={t.accentText} />
            <View style={{ flex: 1 }}>
              <Text style={[type.label, { color: t.text }]}>Verify your email</Text>
              {/* This used to read "Confirm your address to unlock posting
                  everywhere." Nothing is gated on email_verified — the middleware
                  that would do it, requireVerified, is exported and applied by no
                  route — so it was a permanent nag describing a restriction that
                  does not exist, with no way to clear it. Now it says what
                  verification is actually good for, and offers the action. */}
              <Text style={[type.caption, { color: t.textSecondary, marginTop: 2 }]}>
                {resendState === 'sent'
                  ? 'Sent. Check your inbox — the link lasts 24 hours.'
                  : 'Confirming your address is how you get back in if you forget your password.'}
              </Text>
            </View>
            {resendState !== 'sent' && (
              <Button
                label={resendState === 'sending' ? 'Sending…' : 'Resend'}
                variant="subtle"
                disabled={resendState === 'sending'}
                onPress={resendVerification}
              />
            )}
          </View>
        )}

        <SettingsGroup title="Your inn">
          <SettingsRow icon="map-outline" label="Places" onPress={() => navigation.navigate('Trips')} />
          <SettingsRow icon="heart-outline" label="Cheered" onPress={() => navigation.navigate('Cheered')} />
          <SettingsRow icon="time-outline" label="Memories" onPress={() => navigation.navigate('Memories')} last />
        </SettingsGroup>

        <SettingsGroup title="Community">
          <SettingsRow icon="people-outline" label="Groups" onPress={() => navigation.navigate('Groups')} />
          <SettingsRow icon="calendar-outline" label="Events" onPress={() => navigation.navigate('Events')} />
          <SettingsRow icon="trophy-outline" label="Challenges" onPress={() => navigation.navigate('Challenges')} />
          {innkeeperAvailable ? (
            <SettingsRow icon="sparkles-outline" label="Ask the Innkeeper" onPress={() => navigation.navigate('AskInnkeeper')} />
          ) : null}
          <SettingsRow icon="gift-outline" label="Invite friends" onPress={() => navigation.navigate('Invite')} last />
        </SettingsGroup>

        <SettingsGroup title="Preferences">
          <SettingsRow icon="color-palette-outline" label="Appearance" value={themeLabel} onPress={() => navigation.navigate('Appearance')} />
          <SettingsRow icon="notifications-outline" label="Notifications" onPress={() => navigation.navigate('NotificationSettings')} last />
        </SettingsGroup>

        <SettingsGroup
          title="Security & privacy"
          footer="Your session token is stored in the device keychain, never in plain text."
        >
          <SettingsRow
            icon="lock-closed-outline"
            label="Security"
            value={lockOn ? 'App lock on' : bioAvailable ? 'App lock off' : undefined}
            onPress={() => navigation.navigate('Security')}
          />
          {ageCheckAvailable === true ? (
            <SettingsRow icon="person-circle-outline" label="Age verification" onPress={() => navigation.navigate('AgeVerification')} />
          ) : null}
          <SettingsRow icon="shield-checkmark-outline" label="Privacy & data" onPress={() => navigation.navigate('Privacy')} last />
        </SettingsGroup>

        <SettingsGroup
          title="Safety"
          footer="Reporting and blocking work on every post, story, comment, profile, message, group and event."
        >
          <SettingsRow icon="shield-checkmark-outline" label="Safety Center" onPress={() => navigation.navigate('SafetyCenter')} />
          <SettingsRow icon="person-remove-outline" label="Blocked accounts" onPress={() => navigation.navigate('BlockedAccounts')} last />
        </SettingsGroup>

        <SettingsGroup title="Support">
          <SettingsRow icon="help-circle-outline" label="Help & FAQ" onPress={() => navigation.navigate('Help')} />
          <SettingsRow icon="heart-outline" label="Healthy by design" onPress={() => navigation.navigate('Responsible')} />
          <SettingsRow icon="document-text-outline" label="Terms & policies" onPress={() => navigation.navigate('Legal')} last />
        </SettingsGroup>

        <SettingsGroup>
          <SettingsRow icon="log-out-outline" label="Log out" destructive onPress={confirmLogout} last />
        </SettingsGroup>

        <Text style={[type.caption, { color: t.textMuted, textAlign: 'center', marginTop: 4 }]}>
          DrinkedInn v1.0.0 · 18+
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 16, marginBottom: 14, padding: 16, borderRadius: radius.lg, borderWidth: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stats: { flexDirection: 'row', gap: 10, marginHorizontal: 16, marginBottom: 24 },
  stat: { flex: 1, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center' },
  notice: { flexDirection: 'row', gap: 12, alignItems: 'center', marginHorizontal: 16, marginBottom: 22, padding: 14, borderRadius: radius.md, borderWidth: 1 },
});
