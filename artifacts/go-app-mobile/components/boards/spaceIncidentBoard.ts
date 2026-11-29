import type { SpaceIncident } from "../espacios/spatialTypes";
import { validDate } from "../espacios/incidentWorkflow";

/** Presentation model only. This is NOT a network or persisted PC1 contract. */
export type SpaceBoardItem = {
  spaceId: string; spaceName: string; ownerUserId: string; organizationId: string | null;
  revision: number; incident: SpaceIncident;
};
export type SpaceBoardScope = { userId: string; organizationId: string | null };
/** Deliberately has no production implementation until PC1 publishes its versioned contract. */
export type SpaceBoardSource = {
  read(scope: SpaceBoardScope): Promise<SpaceBoardItem[]>;
  schedule(scope: SpaceBoardScope, item: SpaceBoardItem, date: string | null): Promise<SpaceBoardItem>;
};
export type SpaceBoardFilter = "pending" | "scheduled" | "resolved";
export const spaceBoardKey = (item: SpaceBoardItem) => JSON.stringify([item.spaceId, item.incident.id]);
const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export function spaceBoardDetection(item: SpaceBoardItem): string {
  return item.incident.detectedOn || item.incident.createdAt.slice(0, 10);
}
export function scopedSpaceBoardItems(items: readonly SpaceBoardItem[], scope: SpaceBoardScope): SpaceBoardItem[] {
  const keys = new Set<string>();
  for (const item of items) {
    if (!scope.userId || item.ownerUserId !== scope.userId || item.organizationId !== scope.organizationId
      || !item.spaceId || !item.incident?.id || !Number.isSafeInteger(item.revision) || item.revision < 0
      || !validDate(spaceBoardDetection(item)) || !spaceBoardDetection(item)
      || !validDate(item.incident.plannedFor) || !item.incident.anchor?.modelVersion)
      throw Error("La respuesta no corresponde a las incidencias autorizadas.");
    const key = spaceBoardKey(item);
    if (keys.has(key)) throw Error("La respuesta contiene incidencias repetidas. No se ha aplicado.");
    keys.add(key);
  }
  return [...items];
}
export function spaceBoardItems(items: readonly SpaceBoardItem[], filter: SpaceBoardFilter): SpaceBoardItem[] {
  return items.filter(item => {
    const resolved = item.incident.status === "resuelta" || item.incident.resolvedAt !== null;
    return filter === "resolved" ? resolved : !resolved && (filter === "pending" ? !item.incident.plannedFor : !!item.incident.plannedFor);
  }).sort((a, b) => compare(spaceBoardDetection(a), spaceBoardDetection(b))
    || compare(a.incident.id, b.incident.id) || compare(a.spaceId, b.spaceId));
}
/** A schedule acknowledgement may not change identity, detection, resolution or the anchor. */
export function acceptSpaceBoardSchedule(current: SpaceBoardItem, saved: SpaceBoardItem,
  date: string | null, scope: SpaceBoardScope): SpaceBoardItem {
  scopedSpaceBoardItems([saved], scope);
  if (date !== null && (!date || !validDate(date))) throw Error("Selecciona un día válido.");
  if (current.incident.status === "resuelta" || current.incident.resolvedAt !== null)
    throw Error("Una incidencia solucionada no se programa como pendiente.");
  const changedDetails = Object.keys(current.incident).some(field => {
    if (["plannedFor", "updatedAt", "history"].includes(field)) return false;
    return JSON.stringify(current.incident[field as keyof SpaceIncident]) !== JSON.stringify(saved.incident[field as keyof SpaceIncident]);
  });
  if (spaceBoardKey(current) !== spaceBoardKey(saved) || saved.revision <= current.revision
    || saved.incident.plannedFor !== date || saved.incident.detectedOn !== current.incident.detectedOn
    || saved.incident.createdAt !== current.incident.createdAt || saved.incident.status !== current.incident.status
    || saved.incident.resolvedAt !== current.incident.resolvedAt
    || changedDetails || JSON.stringify(saved.incident.anchor) !== JSON.stringify(current.incident.anchor)
    || saved.incident.history.length < current.incident.history.length
    || current.incident.history.some((entry, index) => JSON.stringify(entry) !== JSON.stringify(saved.incident.history[index])))
    throw Error("No se ha confirmado la programación. Actualiza las incidencias antes de continuar.");
  return saved;
}
