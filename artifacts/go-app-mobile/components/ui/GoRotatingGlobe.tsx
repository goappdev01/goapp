import React, { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

/** Existing GO earth asset and native rotation, shared instead of copied per screen. */
export function GoRotatingGlobe({ size = 104, active = true }: { size?: number; active?: boolean }) {
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    const motion = Animated.loop(Animated.timing(spin,
      { toValue: 1, duration: 8500, easing: Easing.linear, useNativeDriver: true }));
    motion.start();
    return () => { motion.stop(); spin.setValue(0); };
  }, [active, spin]);
  return <Animated.Image testID="go-rotating-globe" accessible={false}
    source={require('../../assets/images/humanity_globe.png')} resizeMode="contain"
    style={{ width: size, height: size, borderRadius: size / 2,
      transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }} />;
}
