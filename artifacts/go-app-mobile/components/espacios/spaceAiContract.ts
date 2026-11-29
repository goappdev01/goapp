import type { SpatialAnchorV2 } from "./spaceAssetContract";
import { validSpatialAnchor } from "./spaceAssetContract";
import { validDate } from "./incidentWorkflow";

export type SpaceAiPermission = "incidents.read" | "incidents.create" | "incidents.update"
  | "incidents.assign" | "incidents.resolve" | "files.attach" | "actuations.schedule";
export type SpaceAiContext = {
  userId: string;
  businessId: string | null;
  spaceId: string;
  versionId: string;
  roomId: string | null;
  anchor: SpatialAnchorV2 | null;
  incidentId: string | null;
  allowedActions: readonly SpaceAiPermission[];
};
export type SpaceAiAction =
  | { kind: "incidents.read"; incidentId: string }
  | { kind: "incidents.create"; anchor: SpatialAnchorV2; title: string; description: string }
  | { kind: "incidents.update"; incidentId: string; title?: string; description?: string }
  | { kind: "incidents.assign"; incidentId: string; responsibleId: string }
  | { kind: "incidents.resolve"; incidentId: string }
  | { kind: "files.attach"; incidentId: string; uploadedFileId: string }
  | { kind: "actuations.schedule"; incidentId: string; dateISO: string };

/** Preparation gate only. The API must recheck JWT, ownership, roles and object grants at execution. */
export function validatePreparedSpaceAction(context: SpaceAiContext, action: SpaceAiAction): string | null {
  if (!context.userId || !context.spaceId || !context.versionId ||
    !context.allowedActions.includes(action.kind)) return "Acción no autorizada en este espacio.";
  if (action.kind === "incidents.create") {
    if (!validSpatialAnchor(action.anchor) || action.anchor.spaceId !== context.spaceId
      || action.anchor.versionId !== context.versionId || action.anchor.roomId !== context.roomId
      || !context.anchor || JSON.stringify(action.anchor) !== JSON.stringify(context.anchor))
      return "Selecciona y confirma primero un punto del espacio.";
    if (!action.title.trim() || action.title.length > 100 || action.description.length > 600)
      return "Revisa el título y la descripción.";
  } else {
    if (!action.incidentId || action.incidentId !== context.incidentId)
      return "Abre la incidencia autorizada antes de continuar.";
    if (action.kind === "files.attach" && !action.uploadedFileId)
      return "Adjunta primero un archivo autorizado.";
    if (action.kind === "actuations.schedule" && !validDate(action.dateISO))
      return "Selecciona una fecha válida.";
  }
  return null;
}
