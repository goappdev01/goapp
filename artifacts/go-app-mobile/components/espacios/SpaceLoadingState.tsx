import React from 'react';
import { Text, View } from 'react-native';
import { GoRotatingGlobe } from '@/components/ui/GoRotatingGlobe';

/** Visibility follows the caller's real I/O or viewer-ready state; no minimum duration. */
export function SpaceLoadingState({ active = true, progressLabel }: { active?: boolean; progressLabel?: string }) {
  return <View testID="space-opening-state" accessibilityRole="progressbar"
    accessibilityLabel="Abriendo GO Espacios…" accessibilityLiveRegion="polite"
    accessibilityValue={progressLabel ? { text: progressLabel } : undefined}
    style={{ flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center',
      gap: 20, backgroundColor: '#f7fbff', paddingHorizontal: 20 }}>
    <GoRotatingGlobe size={208} active={active} />
    <Text style={{ color: '#17365f', fontSize: 18, fontWeight: '700', textAlign: 'center' }}>Abriendo GO Espacios…</Text>
  </View>;
}
