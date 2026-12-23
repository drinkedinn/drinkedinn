// src/components/ui/Avatar.js
//
// A member without a photo gets their initials, drawn here. They used to come
// from api.dicebear.com as an SVG, which iOS rendered with the letters pushed
// to the top of the circle and cut off, and which sent every such member's
// name to a third party on every screen that showed them. Drawn natively they
// sit centred, work offline and leave the device with nothing.
//
// The server still stores a DiceBear URL as a new member's avatar
// (routes/auth.js, for the web app), so such a URL counts as "no photo" here.
import React from 'react';
import { View, Text } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { mediaUrl } from '../../api';
import { useTheme } from '../../theme/ThemeContext';

// The two ambers DiceBear was asked for, so the look does not change.
const FILLS = ['#C8831F', '#A96A14'];

export function initialsOf(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  // Array.from, not [0]: a name can start with a character outside the BMP.
  const first = Array.from(parts[0])[0] || '';
  const last = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] || '' : '';
  return (first + last).toUpperCase();
}

const PLACEHOLDER = /^https?:\/\/api\.dicebear\.com\//i;

function fillFor(name) {
  let h = 0;
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) | 0;
  return FILLS[Math.abs(h) % FILLS.length];
}

export default function Avatar({ uri, name = '?', size = 44, ring = false }) {
  const { t } = useTheme();
  const circle = { width: size, height: size, borderRadius: size / 2 };

  const photo = uri && !PLACEHOLDER.test(String(uri)) ? uri : null;

  const img = photo ? (
    <Image
      source={{ uri: mediaUrl(photo) }}
      style={[circle, { backgroundColor: t.surfaceAlt }]}
      contentFit="cover"
      transition={200}
      cachePolicy="memory-disk"
    />
  ) : (
    <View
      style={[circle, { backgroundColor: fillFor(name), alignItems: 'center', justifyContent: 'center' }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text
        style={{ color: t.textOnAccent, fontSize: Math.round(size * 0.38), fontWeight: '700' }}
        numberOfLines={1}
        allowFontScaling={false}
      >
        {initialsOf(name)}
      </Text>
    </View>
  );

  if (!ring) return img;

  const outer = size + 7;
  return (
    <LinearGradient
      colors={[t.accent, '#D9698A', '#7B61C9']}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={{ width: outer, height: outer, borderRadius: outer / 2, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          width: size + 3.5, height: size + 3.5, borderRadius: (size + 3.5) / 2,
          backgroundColor: t.bg, alignItems: 'center', justifyContent: 'center',
        }}
      >
        {img}
      </View>
    </LinearGradient>
  );
}
