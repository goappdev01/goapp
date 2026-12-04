/** Compare the JSON actually persisted by GO, including nested anchors and attachments.
 * Postgres jsonb may reorder keys. Undefined optional fields are absent on the wire. */
const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
  : value !== null && typeof value === "object" ? Object.fromEntries(Object.entries(value)
    .filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => [key, canonical(item)])) : value;
export const sameModelIncident = (left: unknown, right: unknown) =>
  JSON.stringify(canonical(left)) === JSON.stringify(canonical(right));

import { incidentPresentation } from './incidentPresentation';
export const incidentPinColor = (status: string) => incidentPresentation(status).numeric;
import type { HostedModelIncident, HostedSpaceCalendarEvent } from './goSpaceGateway';


/** A projection, not copied events: rescheduling keeps IDs and removing dates removes events. */
export function projectModelIncidentCalendar(rows: HostedModelIncident[], from: string, to: string): HostedSpaceCalendarEvent[] {
  return rows.filter(row => row.record.status !== 'resuelta').flatMap(row => {
    const item = row.record;
    return ([['actuation', item.plannedFor, 'Actuación'], ['deadline', item.dueOn, 'Límite']] as const)
      .filter(([, date]) => date && date >= from && date <= to).map(([kind, date, label]) => ({
        id: `go-espacios:${item.anchor.homeId}:${item.id}:${kind}`, source: 'go-espacios' as const,
        kind, allDay: true as const, dateISO: date!, spaceId: item.anchor.homeId, spaceDbId: row.space_id,
        businessId: null, incidentId: item.id, roomId: null, title: `${label} · #${item.number} ${item.title}`,
        description: item.description, responsibleId: item.responsibleId ?? null,
        priority: item.priority, status: item.status, anchor: item.anchor,
      }));
  });
}
