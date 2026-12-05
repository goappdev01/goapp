import { updateGoLog } from "@/lib/goLogStore";
import type { GoEntry } from "@/components/AgendaOperativa";
import {
  operationScopeKey,
  type Workspace,
  type WorkOrder,
} from "./spaceOperations";
/** Explicit user action: a private task in the ONE GO calendar, never an external appointment or send. */
export async function publishWorkCalendar(
  w: Workspace,
  work: WorkOrder,
  assertActive: () => void,
) {
  if (!work.plannedFor) throw Error("Selecciona antes una fecha.");
  const id = "space-operation:" + operationScopeKey(w.scope) + ":" + work.id;
  await updateGoLog((entries) => {
    const old = entries.find((x) => x.id === id);
    if (old && old.ownerUserId !== w.scope.userId)
      throw Error("La tarea pertenece a otra cuenta.");
    const task: GoEntry = {
      ...old,
      id,
      kind: "sent",
      type: "TAREA_INTERNA",
      intentKey: "generico",
      intentLabel: "GO Espacios",
      color: "#bc9428",
      place: w.name + " · " + work.unitId,
      date: work.plannedFor!,
      dateISO: work.plannedFor!,
      time: "",
      duration: "",
      contactName: "",
      phone: "",
      estado: "pendiente",
      createdAt: old?.createdAt ?? Date.now(),
      notes: (w.testData ? "Prueba · " : "") + work.title,
      detail: "Actuación interna. Sin comunicación ni contratación externas.",
      visibility: "privado",
      ownerUserId: w.scope.userId,
      taskContext: "spaces",
      localResolutionStatus: work.state === "verified" ? "done" : "pending",
    };
    return {
      entries: old
        ? entries.map((x) => (x.id === id ? task : x))
        : [...entries, task],
      result: undefined,
    };
  }, assertActive);
  return id;
}
