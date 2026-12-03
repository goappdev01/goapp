import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SwipeableRow } from '@/components/ui/SwipeableRow';
import { GoPressable } from '@/components/ui/GoPressable';

/** Existing GO swipe recognizer only reveals the action. It never removes a record. */
export function SpaceTrashRow({ children, name, onRemove, disabled = false, testID, hand = 'right', solidDelete = false }: {
  children: React.ReactNode; name: string; onRemove: () => Promise<unknown>; disabled?: boolean; testID: string; hand?: 'left' | 'right'; solidDelete?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  return <SwipeableRow testID={testID} disabled={disabled} onSwipeLeft={() => setRevealed(true)}
    onSwipeRight={() => setRevealed(false)} leftLabel="Eliminar" leftIcon="trash-2" leftColor="#a32932"
    rightLabel="Conservar" rightIcon="corner-up-left" rightColor="#416b8d">
    <View style={{ backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: '#dce7f2', padding: 8, gap: 6 }}>
      <View testID={`${testID}-body`} style={{ flexDirection: hand === 'left' ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1, minWidth: 0 }}>{children}</View>
        <GoPressable testID={`${testID}-trash`} accessibilityLabel={`Eliminar ${name}`} disabled={disabled}
          onPress={onRemove} style={{ width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: '#fff0f1' }}>
          <Feather name="trash-2" size={21} color="#a32932" />
        </GoPressable>
      </View>
      {revealed && <GoPressable testID={`${testID}-confirm-action`} accessibilityLabel={`Eliminar ${name}`} disabled={disabled}
        onPress={onRemove} style={{ minHeight: 44, padding: 10, borderRadius: 10, backgroundColor: solidDelete ? '#a32932' : '#fff0f1' }}>
        <Text style={{ color: solidDelete ? '#fff' : '#a32932', textAlign: 'center', fontWeight: '700' }}>Eliminar</Text>
      </GoPressable>}
    </View>
  </SwipeableRow>;
}
