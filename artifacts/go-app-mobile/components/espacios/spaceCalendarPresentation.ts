export type SpaceCalendarScope = 'personal' | 'spaces';
export const GO_SPACES_CALENDAR_COLOR = '#6554C0';
export function selectSpaceCalendarEvents<T extends { spaceDbId: string }>(events: T[], spaceId: string | null): T[] {
  return spaceId ? events.filter(event => event.spaceDbId === spaceId) : events;
}
export function spaceCalendarEventColors(source: string) {
  return source === 'go-espacios'
    ? { borderColor: GO_SPACES_CALENDAR_COLOR, backgroundColor: '#292044' }
    : { borderColor: '#4A80BD', backgroundColor: '#13243A' };
}
