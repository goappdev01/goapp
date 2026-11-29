import { ROOM_LABELS } from "./rooms";
import type { DemoResponsibleId, IncidentCategory, IncidentHistoryEntry, IncidentPriority,
  IncidentStatus, RoomId, SpaceAttachment, SpaceComment, SpaceIncident, SurfaceAnchor } from "./spatialTypes";

export const DEMO_RESPONSIBLES: { id: Exclude<DemoResponsibleId, null>; name: string }[] = [
  { id: "ana", name: "Ana · DEMO" }, { id: "leo", name: "Leo · DEMO" }, { id: "maria", name: "María · DEMO" },
];
export const STATUS_LABELS: Record<IncidentStatus, string> = {
  pendiente: "Pendiente", asignada: "Asignada", en_proceso: "En proceso",
  resuelta: "Resuelta", reabierta: "Reabierta",
};
export const INCIDENT_STATUSES = Object.keys(STATUS_LABELS) as IncidentStatus[];
const id = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const localDay = (timestamp: string) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};
const entry = (at: string, action: IncidentHistoryEntry["action"], summary: string): IncidentHistoryEntry =>
  ({ id: id(), at, action, summary });

export function validDate(value: string | null): boolean {
  if (value === null) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
export function validateIncidentDates(detectedOn: string, plannedFor: string | null, dueOn: string | null): string | null {
  if (!detectedOn || !validDate(detectedOn) || !validDate(plannedFor) || !validDate(dueOn))
    return "Selecciona fechas reales en el calendario.";
  if (plannedFor && dueOn && dueOn < plannedFor)
    return "El límite debe ser igual o posterior a la actuación.";
  return null;
}
export function responsibleName(idValue: DemoResponsibleId) {
  return DEMO_RESPONSIBLES.find(person => person.id === idValue)?.name ?? "Sin asignar";
}

export type IncidentDraft = {
  title: string;
  description: string;
  detectedOn?: string;
  category: IncidentCategory;
  priority: IncidentPriority;
  status: IncidentStatus;
  responsibleId: DemoResponsibleId;
  plannedFor: string | null;
  dueOn: string | null;
  templateRef?: SpaceIncident["templateRef"];
  templateDefinition?: SpaceIncident["templateDefinition"];
  customValues?: Record<string, string>;
  checklistDone?: string[];
  attachments?: SpaceAttachment[];
  comments?: SpaceComment[];
};

export function createIncident(anchor: SurfaceAnchor, number: number, draft: IncidentDraft, at: string): SpaceIncident {
  const assigned = draft.responsibleId !== null;
  const mayAssign = !draft.templateDefinition || draft.templateDefinition.allowedStatuses.includes("asignada");
  const status = draft.status === "resuelta" ? "resuelta" : assigned && mayAssign && draft.status === "pendiente" ? "asignada" : draft.status;
  return {
    id: id(), number, createdAt: at, updatedAt: at, detectedOn: draft.detectedOn ?? localDay(at),
    title: draft.title.trim().slice(0, 100),
    description: draft.description.trim().slice(0, 600), category: draft.category, priority: draft.priority,
    status, responsibleId: draft.responsibleId, plannedFor: draft.plannedFor, dueOn: draft.dueOn,
    resolvedAt: status === "resuelta" ? at : null, anchor,
    templateRef: draft.templateRef, templateDefinition: draft.templateDefinition,
    customValues: draft.customValues,
    checklistDone: draft.checklistDone,
    attachments: draft.attachments ?? [], comments: draft.comments ?? [],
    history: [entry(at, "creada", "Incidencia registrada en la DEMO"),
      ...(draft.attachments?.length ? [entry(at, "adjunto", `${draft.attachments.length} archivo(s) adjunto(s)`)] : []),
      ...(draft.comments?.length ? [entry(at, "comentario", `${draft.comments.length} comentario(s) registrado(s)`)] : []),
      ...(draft.responsibleId ? [entry(at, "asignada", `Responsable: ${responsibleName(draft.responsibleId)}`)] : [])],
  };
}

export function updateIncident(current: SpaceIncident, draft: IncidentDraft, at: string): SpaceIncident {
  const changes: IncidentHistoryEntry[] = [];
  if (draft.responsibleId !== current.responsibleId) changes.push(entry(at, "asignada",
    draft.responsibleId ? `Responsable: ${responsibleName(draft.responsibleId)}` : "Responsable retirado"));
  if (draft.plannedFor !== current.plannedFor || draft.dueOn !== current.dueOn)
    changes.push(entry(at, "plazos", `Actuación: ${draft.plannedFor ?? "sin fecha"} · Límite: ${draft.dueOn ?? "sin fecha"}`));
  if (draft.detectedOn && draft.detectedOn !== (current.detectedOn ?? localDay(current.createdAt)))
    changes.push(entry(at, "editada", `Detección: ${draft.detectedOn}`));
  const mayAssign = !draft.templateDefinition || draft.templateDefinition.allowedStatuses.includes("asignada");
  const status = draft.responsibleId && mayAssign && draft.status === "pendiente" ? "asignada" : draft.status;
  if (status !== current.status) changes.push(entry(at, "estado", `Estado: ${STATUS_LABELS[status]}`));
  if (draft.title.trim() !== current.title || draft.description.trim() !== current.description
    || draft.category !== current.category || draft.priority !== current.priority
    || JSON.stringify(draft.customValues ?? {}) !== JSON.stringify(current.customValues ?? {})
    || JSON.stringify(draft.checklistDone ?? []) !== JSON.stringify(current.checklistDone ?? []))
    changes.push(entry(at, "editada", "Detalles actualizados"));
  if (JSON.stringify(draft.attachments ?? current.attachments ?? []) !== JSON.stringify(current.attachments ?? []))
    changes.push(entry(at, "adjunto", "Archivos adjuntos actualizados"));
  if ((draft.comments?.length ?? current.comments?.length ?? 0) > (current.comments?.length ?? 0))
    changes.push(entry(at, "comentario", "Comentario añadido"));
  if (!changes.length) return current;
  return { ...current, ...draft, detectedOn: draft.detectedOn ?? current.detectedOn ?? localDay(current.createdAt),
    title: draft.title.trim().slice(0, 100),
    description: draft.description.trim().slice(0, 600), status, updatedAt: at,
    resolvedAt: status === "resuelta" ? current.resolvedAt ?? at : null,
    history: [...current.history, ...changes] };
}

export function changeIncidentStatus(current: SpaceIncident, status: IncidentStatus, at: string): SpaceIncident {
  return updateIncident(current, {
    title: current.title, description: current.description, category: current.category,
    priority: current.priority, status, responsibleId: current.responsibleId,
    plannedFor: current.plannedFor, dueOn: current.dueOn,
    detectedOn: current.detectedOn,
    templateRef: current.templateRef, templateDefinition: current.templateDefinition,
    customValues: current.customValues,
    checklistDone: current.checklistDone,
    attachments: current.attachments,
    comments: current.comments,
  }, at);
}

export type IncidentFilter = {
  text: string; from: string; to: string;
  room: RoomId | "todas"; responsible: DemoResponsibleId | "todos";
  priority: IncidentPriority | "todas"; status: IncidentStatus | "todas";
};
export function filterIncidents(incidents: readonly SpaceIncident[], filter: IncidentFilter): SpaceIncident[] {
  const query = filter.text.trim().toLocaleLowerCase("es");
  return incidents.filter(item => {
    const date = item.createdAt.slice(0, 10);
    return (filter.status === "todas" || item.status === filter.status)
      && (filter.priority === "todas" || item.priority === filter.priority)
      && (filter.room === "todas" || item.anchor.roomId === filter.room)
      && (filter.responsible === "todos" || item.responsibleId === filter.responsible)
      && (!validDate(filter.from) || date >= filter.from)
      && (!validDate(filter.to) || date <= filter.to)
      && (!query || `${item.number} ${ROOM_LABELS[item.anchor.roomId]} ${item.title} ${item.description}`
        .toLocaleLowerCase("es").includes(query));
  }).sort((a, b) => b.number - a.number);
}

export type SpaceNotice = {
  id: string; incidentId: string; at: string;
  kind: "nueva" | "asignacion" | "estado" | "proxima" | "vencida";
  text: string;
};
export function deriveSpaceNotices(incidents: readonly SpaceIncident[], today: string): SpaceNotice[] {
  const until = new Date(`${today}T12:00:00Z`); until.setUTCDate(until.getUTCDate() + 2);
  const soonDate = until.toISOString().slice(0, 10);
  const notices: SpaceNotice[] = [];
  for (const item of incidents) {
    for (const history of item.history) {
      if (!["creada", "asignada", "estado"].includes(history.action)) continue;
      const kind = history.action === "creada" ? "nueva" : history.action === "asignada" ? "asignacion" : "estado";
      notices.push({ id: `${item.id}:${history.id}`, incidentId: item.id, at: history.at, kind,
        text: `#${item.number} · ${history.summary}` });
    }
    if (item.status === "resuelta" || !item.dueOn || !validDate(item.dueOn)) continue;
    if (item.dueOn < today) notices.push({ id: `${item.id}:vencida:${item.dueOn}`, incidentId: item.id,
      at: `${item.dueOn}T23:59:59Z`, kind: "vencida", text: `#${item.number} · Plazo vencido` });
    else if (item.dueOn <= soonDate) notices.push({ id: `${item.id}:proxima:${item.dueOn}`, incidentId: item.id,
      at: `${item.dueOn}T12:00:00Z`, kind: "proxima", text: `#${item.number} · Próximo vencimiento` });
  }
  return notices.sort((a, b) => b.at.localeCompare(a.at));
}

export function incidentCounters(incidents: readonly SpaceIncident[], today: string) {
  const open = incidents.filter(item => item.status !== "resuelta");
  return { pending: open.length, urgent: open.filter(item => item.priority === "alta").length,
    overdue: open.filter(item => !!item.dueOn && validDate(item.dueOn) && item.dueOn < today).length };
}

export function pendingCalendar(incidents: readonly SpaceIncident[]) {
  return incidents.filter(item => item.status !== "resuelta").flatMap(item => [
    ...(item.plannedFor ? [{ date: item.plannedFor, type: "Actuación" as const, incident: item }] : []),
    ...(item.dueOn ? [{ date: item.dueOn, type: "Límite" as const, incident: item }] : []),
  ]).sort((a, b) => a.date.localeCompare(b.date) || a.incident.number - b.incident.number);
}
