import { ROOM_LABELS } from "./rooms";
import { validDate } from "./incidentWorkflow";
import type { SpaceIncident, SurfaceAnchor } from "./spatialTypes";

export type SpaceCalendarEvent = {
  id: string;
  source: "go-espacios";
  kind: "actuation" | "deadline";
  allDay: true;
  dateISO: string;
  spaceId: string;
  businessId: string | null;
  incidentId: string;
  roomId: SurfaceAnchor["roomId"];
  title: string;
  description: string;
  responsibleId: SpaceIncident["responsibleId"];
  priority: SpaceIncident["priority"];
  status: SpaceIncident["status"];
  anchor: SurfaceAnchor;
};

/** Stable projection: rescheduling updates the same event; resolving removes it. */
export function spaceCalendarEvents(incidents: readonly SpaceIncident[], scope: {
  spaceId: string; businessId: string | null;
}): SpaceCalendarEvent[] {
  return incidents.filter(item => item.anchor.homeId === scope.spaceId && item.status !== "resuelta")
    .flatMap(item => ([
      ["actuation", item.plannedFor, "Actuación"] as const,
      ["deadline", item.dueOn, "Límite"] as const,
    ]).filter(([, date]) => !!date && validDate(date)).map(([kind, date, label]) => ({
      id: `go-espacios:${scope.spaceId}:${item.id}:${kind}`,
      source: "go-espacios" as const, kind, allDay: true as const, dateISO: date!,
      spaceId: scope.spaceId, businessId: scope.businessId, incidentId: item.id,
      roomId: item.anchor.roomId, title: `${label} · #${item.number} ${item.title}`,
      description: `${ROOM_LABELS[item.anchor.roomId]} · ${item.description}`,
      responsibleId: item.responsibleId, priority: item.priority, status: item.status,
      anchor: item.anchor,
    })))
    .sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.id.localeCompare(b.id));
}
