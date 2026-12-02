import React from 'react';
import { Text, View } from 'react-native';
import { GoPressable } from '@/components/ui/GoPressable';
import { SpaceChoicePicker } from './SpaceChoicePicker';
import { GO_SPACES_CALENDAR_COLOR, type SpaceCalendarScope } from './spaceCalendarPresentation';
export function SpaceCalendarModeControl({ scope, onScope, spaceId, onSpace, spaces }: {
  scope: SpaceCalendarScope; onScope: (scope: SpaceCalendarScope) => void;
  spaceId: string | null; onSpace: (id: string | null) => void; spaces: { id: string; name: string }[];
}) {
  return <View testID="space-calendar-mode" style={{ gap: 6, paddingHorizontal: 8, paddingVertical: 6, borderTopWidth: 3,
    borderTopColor: GO_SPACES_CALENDAR_COLOR, backgroundColor: '#f7fbff' }}>
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {(['personal','spaces'] as const).map(value => <GoPressable key={value} testID={`space-calendar-scope-${value}`}
        accessibilityState={{ selected: scope === value }} onPress={() => onScope(value)}
        style={{ flex: 1, minHeight: 44, justifyContent: 'center', borderRadius: 12, padding: 8,
          backgroundColor: scope === value ? GO_SPACES_CALENDAR_COLOR : '#e8e4f6' }}>
        <Text style={{ color: scope === value ? '#fff' : '#31285b', textAlign: 'center', fontWeight: '700' }}>
          {value === 'personal' ? 'Personal + Espacios' : 'Solo GO Espacios'}</Text>
      </GoPressable>)}
    </View>
    <SpaceChoicePicker label="Espacio" searchable value={spaceId ?? ''} onChange={value => onSpace(value || null)}
      options={[{ value: '', label: 'Todos los espacios' }, ...spaces.map(space => ({ value: space.id, label: space.name }))]} />
  </View>;
}
