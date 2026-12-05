import type { OperationRole } from "./spaceOperations";
export type AreaOrbitAction = { id: string; label: string; icon: string };
/** Presentation of existing callbacks, not another router or business/action engine. */
export function sectorAreaActions(
  capability: string,
  role: OperationRole,
): AreaOrbitAction[] {
  const action = (
    id: string,
    label: string,
    icon: string,
  ): AreaOrbitAction => ({ id, label, icon });
  const manager = role === "promoter",
    builder = role === "builder";
  switch (capability) {
    case "P1":
      return [
        action("view-all", "Promociones", "layers"),
        ...(manager ? [action("new-node", "Añadir espacio", "plus")] : []),
        action("plan", "Plano 2D", "map"),
        action("model", "Modelo 3D", "box"),
      ];
    case "P2":
      return [
        action("view-all", "Obra y avance", "activity"),
        ...(manager || builder
          ? [action("new-work", "Nueva actuación", "plus")]
          : []),
      ];
    case "P3":
      return [
        action("view-all", "Empresas y oficios", "users"),
        ...(manager || builder
          ? [action("new-work", "Registrar encargo", "edit-3")]
          : []),
      ];
    case "P4":
      return [
        action("view-inventory", "Viviendas", "home"),
        action("view-requests", "Solicitudes", "inbox"),
        action("new-visit", "Proponer visita", "calendar"),
        action("reserve", "Solicitar reserva", "key"),
      ];
    case "P5":
      return [
        ...(manager || role === "buyer"
          ? [action("view-finishes", "Elegir acabados", "sliders")]
          : []),
        action("view-requests", "Solicitudes", "inbox"),
        action("view-works", "Ejecución", "tool"),
      ];
    case "P6":
      return [
        action("view-all", "Compradores", "users"),
        action("model", "Visitar vivienda", "aperture"),
      ];
    case "P7":
      return [
        action("view-inspections", "Inspecciones", "check-square"),
        ...(manager || builder
          ? [action("new-inspection", "Nueva inspección", "plus")]
          : []),
        action("view-issues", "Incidencias", "alert-circle"),
        action("plan", "Plano 2D", "map"),
      ];
    case "P8":
      return [
        action("view-all", "Entregas", "package"),
        action("view-documents", "Documentación", "file-text"),
        ...(manager
          ? [action("prepare-delivery", "Preparar entrega", "check")]
          : []),
      ];
    case "P9":
      return [
        action("view-issues", "Incidencias", "alert-circle"),
        ...(role !== "agency"
          ? [action("new-issue", "Comunicar problema", "map-pin")]
          : []),
        action("view-works", "Actuaciones", "tool"),
      ];
    default:
      return [
        action("view-all", "Consultar registros", "list"),
        action("new-record", "Añadir registro", "plus"),
      ];
  }
}
export const SPACE_WORKSPACE_TOOLS = [
  { id: "context", label: "Contexto", icon: "sliders" },
  { id: "spaces", label: "Mis espacios", icon: "layers" },
  { id: "calendar", label: "Calendario", icon: "calendar" },
  { id: "activity", label: "Actividad", icon: "clock" },
] as const;
