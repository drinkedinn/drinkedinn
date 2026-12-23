// src/components/ui/Pressable.js
// Springy press primitive used across the app.

import React, { useRef } from 'react';
import { Pressable as RNPressable, Animated } from 'react-native';
import * as Haptics from 'expo-haptics';

// The style goes on the Pressable itself, not on a view inside it. It used to
// sit on an inner Animated.View wrapped by an unstyled Pressable, so anything
// that shapes layout - flex: 1, flexGrow, absolute position, alignSelf - acted
// inside a box that hugged its content instead of on the parent's row. Post
// headers collapsed the author's name to zero width, "remove photo" buttons
// were laid out below the image they belonged on, and flex: 1 buttons never
// shared their row.
const AnimatedPressable = Animated.createAnimatedComponent(RNPressable);

export default function Bounce({
  children, onPress, onLongPress, style, scaleTo = 0.96,
  haptic = 'light', disabled, hitSlop, accessibilityLabel, accessibilityRole = 'button',
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const spring = (v) =>
    Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 45, bounciness: 6 }).start();

  const fire = () => {
    if (!haptic) return;
    try {
      const map = {
        light: Haptics.ImpactFeedbackStyle.Light,
        medium: Haptics.ImpactFeedbackStyle.Medium,
        heavy: Haptics.ImpactFeedbackStyle.Heavy,
      };
      Haptics.impactAsync(map[haptic] || map.light);
    } catch {}
  };

  return (
    <AnimatedPressable
      onPressIn={() => { if (!disabled) { spring(scaleTo); fire(); } }}
      onPressOut={() => spring(1)}
      onPress={disabled ? undefined : onPress}
      onLongPress={disabled ? undefined : onLongPress}
      hitSlop={hitSlop}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      style={[style, { transform: [{ scale }] }, disabled && { opacity: 0.5 }]}
    >
      {children}
    </AnimatedPressable>
  );
}
