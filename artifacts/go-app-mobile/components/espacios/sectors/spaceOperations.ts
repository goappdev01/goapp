import { legacyModelAnchorValid } from "../incidentCompatibility";
import { SPACE_SECTORS } from "./sectorConfig";
import { createIncident, changeIncidentStatus } from "../incidentWorkflow";
import type {
  SpaceIncident,
  SurfaceAnchor,
  SpaceAttachment,
} from "../spatialTypes";

/** Business transitions are reusable. This adapter does not confer server authority. */
export type OperationScope = {
  userId: string;
  organizationId: string;
  workspaceId: string;
};
export type OperationRole = "promoter" | "builder" | "agency" | "buyer";
export type OperationActor = {
  id: string;
  name: string;
  companyId: string;
  role: OperationRole;
  unitIds: string[];
};
export type SpaceNode = {
  id: string;
  parentId: string | null;
  kind:
    "project" | "building" | "floor" | "unit" | "room" | "common" | "element";
  name: string;
  phase: string;
};
export type FinishOption = {
  id: string;
  name: string;
  color: string;
  kind: "included" | "extra";
  priceCents: number;
  currency: "EUR";
};
export type FinishRequest = {
  id: string;
  unitId: string;
  actorId: string;
  optionId: string;
  target: string;
  state: "proposed" | "approved" | "installed" | "rejected";
  workId?: string;
};
export type WorkState =
  | "issued"
  | "accepted"
  | "in_progress"
  | "completed"
  | "changes_requested"
  | "verified";
export type WorkOrder = {
  id: string;
  unitId: string;
  title: string;
  responsibleId: string;
  state: WorkState;
  plannedFor: string | null;
  calendarEntryId?: string;
  issueId?: string;
  finishId?: string;
  evidence: {
    text: string;
    at: string;
    actorId: string;
    attachment?: SpaceAttachment;
  }[];
};
export type Inspection = {
  id: string;
  unitId: string;
  actorId: string;
  state: "open" | "submitted";
  checks: Record<string, "pass" | "fail">;
};
export type Delivery = {
  id: string;
  unitId: string;
  state: "preparing" | "delivered" | "received";
  documentIds: string[];
  observations: string;
};
export type CommercialRequest = {
  id: string;
  unitId: string;
  actorId: string;
  kind: "reservation" | "visit";
  state: "requested" | "confirmed" | "cancelled";
  date: string | null;
};
export type OperationDocument = {
  id: string;
  unitId: string;
  title: string;
  type:
    | "plan"
    | "qualities"
    | "cfo"
    | "reception"
    | "occupation"
    | "manual"
    | "warranty";
  revision: number;
  state: "draft" | "available";
  source: "test_fixture" | "user";
  content: string;
};
export type OperationEvent = {
  id: string;
  at: string;
  actorId: string;
  command: string;
  objectId: string;
  evidence: "recorded_internal";
};
export type Workspace = {
  schemaVersion: 1;
  scope: OperationScope;
  revision: number;
  testData: boolean;
  name: string;
  actors: OperationActor[];
  nodes: SpaceNode[];
  companies: { id: string; name: string; trade: string }[];
  finishes: FinishOption[];
  finishRequests: FinishRequest[];
  works: WorkOrder[];
  incidents: SpaceIncident[];
  issueUnits: Record<string, string>;
  inspections: Inspection[];
  deliveries: Delivery[];
  commercial: CommercialRequest[];
  documents: OperationDocument[];
  records: {
    id: string;
    sectorId: string;
    capabilityId: string;
    title: string;
    notes: string;
    nodeId: string;
    actorId: string;
  }[];
  visualSelections: Record<string, unknown>;
  events: OperationEvent[];
  appliedCommands: string[];
};
export type OperationCommand = {
  id: string;
  actorId: string;
  expectedRevision: number;
  at: string;
  type: string;
  payload: Record<string, unknown>;
};
export const INSPECTION_ITEMS = [
  "Puertas y ventanas",
  "Suelos y paredes",
  "Electricidad",
  "Fontanería",
  "Equipamiento",
] as const;
export const operationScopeKey = (s: OperationScope) =>
  [s.userId, s.organizationId, s.workspaceId].map(encodeURIComponent).join(":");
export function validCivilDate(v: string) {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(v) &&
    Number.isFinite(Date.parse(v + "T12:00:00Z")) &&
    new Date(v + "T12:00:00Z").toISOString().slice(0, 10) === v
  );
}
export function operationActor(w: Workspace, id: string) {
  const a = w.actors.find((x) => x.id === id);
  if (!a) throw Error("El perfil no está disponible.");
  return a;
}
export function canSeeNode(
  w: Workspace,
  a: OperationActor,
  nodeId: string,
): boolean {
  const node = w.nodes.find((x) => x.id === nodeId);
  if (!node) return false;
  if (a.role === "promoter" || (a.role === "builder" && !a.unitIds.length))
    return true;
  if (a.role === "agency") return node.kind !== "room";
  if (a.unitIds.includes(node.id)) return true;
  let parent = node.parentId;
  const seen = new Set<string>();
  while (parent && !seen.has(parent)) {
    if (a.unitIds.includes(parent)) return true;
    seen.add(parent);
    parent = w.nodes.find((x) => x.id === parent)?.parentId ?? null;
  }
  return (
    node.kind !== "unit" &&
    node.kind !== "room" &&
    w.nodes.some(
      (x) => a.unitIds.includes(x.id) && isDescendant(w, x.id, node.id),
    )
  );
}
export function isDescendant(
  w: Workspace,
  nodeId: string,
  ancestor: string,
): boolean {
  let id: string | null = nodeId;
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    if (id === ancestor) return true;
    seen.add(id);
    id = w.nodes.find((x) => x.id === id)?.parentId ?? null;
  }
  return false;
}
export function visibleWorkspace(w: Workspace, actorId: string): Workspace {
  const a = operationActor(w, actorId),
    units = new Set(
      w.nodes
        .filter((n) => n.kind === "unit" && canSeeNode(w, a, n.id))
        .map((n) => n.id),
    );
  const operational = a.role !== "agency";
  return {
    ...w,
    nodes: w.nodes.filter((n) => canSeeNode(w, a, n.id)),
    works: operational
      ? w.works.filter(
          (x) =>
            units.has(x.unitId) &&
            (a.role !== "builder" ||
              !a.unitIds.length ||
              x.responsibleId === a.id),
        )
      : [],
    finishRequests: operational
      ? w.finishRequests.filter(
          (x) =>
            units.has(x.unitId) &&
            (a.role !== "builder" ||
              ["approved", "installed"].includes(x.state)),
        )
      : [],
    incidents: operational
      ? w.incidents.filter((x) => units.has(w.issueUnits[x.id]))
      : [],
    inspections: operational
      ? w.inspections.filter((x) => units.has(x.unitId))
      : [],
    deliveries: operational
      ? w.deliveries.filter((x) => units.has(x.unitId))
      : [],
    documents: w.documents.filter(
      (x) =>
        units.has(x.unitId) &&
        (operational || x.type === "plan" || x.type === "qualities"),
    ),
    commercial: w.commercial.filter(
      (x) =>
        units.has(x.unitId) && (a.role === "promoter" || x.actorId === a.id),
    ),
    records: w.records.filter(
      (x) => a.role === "promoter" || x.actorId === a.id,
    ),
    events: w.events.filter((x) => a.role === "promoter" || x.actorId === a.id),
    actors: w.actors.filter(
      (x) => a.role === "promoter" || a.role === "builder" || x.id === a.id,
    ),
    companies: w.companies.filter(
      (x) =>
        a.role === "promoter" || a.role === "builder" || x.id === a.companyId,
    ),
    issueUnits: Object.fromEntries(
      Object.entries(w.issueUnits).filter(
        ([id]) =>
          operational &&
          w.incidents.some((i) => i.id === id && units.has(w.issueUnits[id])),
      ),
    ),
    visualSelections: Object.fromEntries(
      Object.entries(w.visualSelections).filter(([id]) => units.has(id)),
    ),
  };
}
function cloneData<T>(v: T): T {
  if (Array.isArray(v)) return v.map(cloneData) as T;
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, value]) => [k, cloneData(value)]),
    ) as T;
  return v;
}
const text = (v: unknown, max = 600) => {
  if (typeof v !== "string" || !v.trim() || v.length > max)
    throw Error("Completa la información necesaria.");
  return v.trim();
};
const requireRole = (a: OperationActor, roles: OperationRole[]) => {
  if (!roles.includes(a.role))
    throw Error("Esta actuación corresponde a otro perfil.");
};
function unit(w: Workspace, a: OperationActor, v: unknown) {
  const id = text(v, 120);
  if (
    !w.nodes.some((n) => n.id === id && n.kind === "unit") ||
    !canSeeNode(w, a, id)
  )
    throw Error("No tienes acceso a esta vivienda.");
  return id;
}
export function assertWorkspace(
  value: unknown,
  scope: OperationScope,
): asserts value is Workspace {
  const w = value as Workspace;
  if (
    !w ||
    w.schemaVersion !== 1 ||
    operationScopeKey(w.scope) !== operationScopeKey(scope) ||
    !Number.isSafeInteger(w.revision) ||
    w.revision < 0 ||
    !Array.isArray(w.nodes) ||
    !Array.isArray(w.actors) ||
    !Array.isArray(w.incidents) ||
    !Array.isArray(w.appliedCommands) ||
    !Array.isArray(w.events)
  )
    throw Error("El espacio guardado necesita revisión. No se ha reemplazado.");
  for (const name of [
    "finishRequests",
    "works",
    "inspections",
    "deliveries",
    "commercial",
    "documents",
    "records",
    "companies",
    "finishes",
  ] as const)
    if (!Array.isArray(w[name]))
      throw Error("No se pudo leer el espacio conservado.");
  const nodeIds = new Set(w.nodes.map((n) => n.id));
  if (
    !w.nodes.length ||
    !w.actors.length ||
    nodeIds.size !== w.nodes.length ||
    w.nodes.some(
      (n) =>
        typeof n.id !== "string" ||
        !n.id ||
        (n.parentId !== null && !nodeIds.has(n.parentId)),
    )
  )
    throw Error(
      "La estructura guardada requiere revisión. Se conserva sin cambios.",
    );
  for (const node of w.nodes) {
    let id: string | null = node.id;
    const seen = new Set<string>();
    while (id) {
      if (seen.has(id))
        throw Error("La estructura guardada contiene una relación circular.");
      seen.add(id);
      id = w.nodes.find((n) => n.id === id)?.parentId ?? null;
    }
  }
}
export function applyOperation(
  current: Workspace,
  scope: OperationScope,
  c: OperationCommand,
): Workspace {
  assertWorkspace(current, scope);
  if (current.appliedCommands.includes(c.id)) return current;
  if (c.expectedRevision !== current.revision)
    throw Error("Hay cambios más recientes. Vuelve a abrir la actuación.");
  if (!c.id || !Number.isFinite(Date.parse(c.at)))
    throw Error("No se pudo verificar la actuación.");
  const w: Workspace = cloneData(current),
    a = operationActor(w, c.actorId),
    p = c.payload;
  const attachment = p.attachment as SpaceAttachment | undefined;
  if (
    attachment &&
    (!attachment.fileKey?.startsWith(
      `go-espacios-demo/${encodeURIComponent(scope.userId)}/`,
    ) ||
      attachment.kind !== "photo" ||
      !Number.isFinite(attachment.bytes) ||
      attachment.bytes <= 0)
  )
    throw Error("La fotografía no pertenece a esta cuenta.");
  const byId = <T extends { id: string }>(rows: T[], id: unknown) => {
    const row = rows.find((x) => x.id === id);
    if (!row) throw Error("El registro ya no está disponible.");
    return row;
  };
  let objectId = c.id;
  const work = () => {
    const row = byId(w.works, p.workId);
    unit(w, a, row.unitId);
    return row;
  };
  const issue = () => {
    const row = byId(w.incidents, p.issueId);
    unit(w, a, w.issueUnits[row.id]);
    return row;
  };
  const setIssue = (
    id: string,
    status: "pendiente" | "en_proceso" | "resuelta" | "reabierta",
  ) => {
    w.incidents = w.incidents.map((x) =>
      x.id === id ? changeIncidentStatus(x, status, c.at) : x,
    );
  };
  switch (c.type) {
    case "node.create": {
      requireRole(a, ["promoter"]);
      const parent = byId(w.nodes, p.parentId);
      if (!canSeeNode(w, a, parent.id))
        throw Error("El ámbito no está disponible.");
      const kind = text(p.childKind, 30);
      if (
        !["building", "floor", "unit", "room", "common", "element"].includes(
          kind,
        )
      )
        throw Error("Selecciona el tipo de espacio.");
      if (parent.kind === "element")
        throw Error("Selecciona un espacio contenedor.");
      w.nodes.push({
        id: c.id,
        parentId: parent.id,
        kind: kind as SpaceNode["kind"],
        name: text(p.name, 100),
        phase: "prevista",
      });
      break;
    }
    case "finish.propose": {
      requireRole(a, ["buyer", "promoter"]);
      const unitId = unit(w, a, p.unitId);
      const option = byId(w.finishes, p.optionId);
      if (
        w.finishRequests.some(
          (x) =>
            x.unitId === unitId &&
            x.target === p.target &&
            ["proposed", "approved"].includes(x.state),
        )
      )
        throw Error("Ya existe una elección pendiente para este elemento.");
      if (w.nodes.find((x) => x.id === unitId)?.phase === "entregada")
        throw Error("Esta vivienda ya está entregada. Solicita una reforma.");
      w.finishRequests.push({
        id: c.id,
        unitId,
        actorId: a.id,
        optionId: option.id,
        target: text(p.target, 100),
        state: "proposed",
      });
      break;
    }
    case "finish.approve": {
      requireRole(a, ["promoter"]);
      const f = byId(w.finishRequests, p.finishId);
      unit(w, a, f.unitId);
      if (f.state !== "proposed")
        throw Error("La selección ya se ha revisado.");
      const responsible = operationActor(w, text(p.responsibleId, 120));
      if (responsible.role !== "builder")
        throw Error("Selecciona una constructora responsable.");
      f.state = "approved";
      f.workId = c.id;
      objectId = f.id;
      w.works.push({
        id: c.id,
        unitId: f.unitId,
        title: "Instalar " + byId(w.finishes, f.optionId).name,
        responsibleId: responsible.id,
        state: "issued",
        plannedFor: null,
        finishId: f.id,
        evidence: [],
      });
      break;
    }
    case "finish.reject": {
      requireRole(a, ["promoter"]);
      const f = byId(w.finishRequests, p.finishId);
      unit(w, a, f.unitId);
      if (f.state !== "proposed")
        throw Error("La selección ya se ha revisado.");
      f.state = "rejected";
      objectId = f.id;
      break;
    }
    case "work.create": {
      requireRole(a, ["promoter", "builder"]);
      const unitId = unit(w, a, p.unitId);
      const responsible = operationActor(w, text(p.responsibleId, 120));
      if (
        responsible.role !== "builder" ||
        (a.role === "builder" && responsible.id !== a.id)
      )
        throw Error("Selecciona un ejecutor autorizado.");
      w.works.push({
        id: c.id,
        unitId,
        title: text(p.title, 150),
        responsibleId: responsible.id,
        state: "issued",
        plannedFor: null,
        evidence: [],
      });
      break;
    }
    case "work.accept":
    case "work.start":
    case "work.complete": {
      requireRole(a, ["builder"]);
      const row = work();
      if (row.responsibleId !== a.id)
        throw Error("El trabajo corresponde a otro responsable.");
      objectId = row.id;
      if (c.type === "work.accept") {
        if (row.state !== "issued")
          throw Error("Este encargo ya fue aceptado.");
        row.state = "accepted";
        if (row.issueId) setIssue(row.issueId, "en_proceso");
      }
      if (c.type === "work.start") {
        if (!["accepted", "changes_requested"].includes(row.state))
          throw Error("Acepta primero el encargo.");
        row.state = "in_progress";
      }
      if (c.type === "work.complete") {
        if (!["in_progress", "changes_requested"].includes(row.state))
          throw Error("Inicia primero el trabajo.");
        row.evidence.push({
          text: text(p.evidence),
          at: c.at,
          actorId: a.id,
          ...(attachment ? { attachment } : {}),
        });
        row.state = "completed";
      }
      break;
    }
    case "work.review": {
      requireRole(a, ["promoter"]);
      const row = work();
      if (row.state !== "completed")
        throw Error("Falta el resultado de ejecución.");
      if (typeof p.accepted !== "boolean")
        throw Error("Confirma el resultado de la comprobación.");
      row.state = p.accepted ? "verified" : "changes_requested";
      objectId = row.id;
      if (row.finishId && p.accepted)
        byId(w.finishRequests, row.finishId).state = "installed";
      break;
    }
    case "work.linkCalendar": {
      requireRole(a, ["builder", "promoter"]);
      const row = work();
      if (a.role === "builder" && row.responsibleId !== a.id)
        throw Error("Esta actuación corresponde a otro responsable.");
      row.calendarEntryId = text(p.calendarEntryId, 1000);
      objectId = row.id;
      break;
    }
    case "work.schedule": {
      requireRole(a, ["builder", "promoter"]);
      const row = work();
      if (a.role === "builder" && row.responsibleId !== a.id)
        throw Error("Selecciona tu actuación.");
      const date = text(p.date, 10);
      if (!validCivilDate(date)) throw Error("Selecciona una fecha real.");
      row.plannedFor = date;
      objectId = row.id;
      break;
    }
    case "issue.create":
    case "aftersales.create": {
      requireRole(a, ["promoter", "builder", "buyer"]);
      const unitId = unit(w, a, p.unitId),
        anchor = p.anchor as SurfaceAnchor;
      if (
        !legacyModelAnchorValid(anchor) ||
        anchor.homeId !== "go-espacios-demo-home" ||
        anchor.modelVersion !== "go-espacios-home-v1" ||
        ![
          "salon",
          "cocina",
          "bano_principal",
          "bano_secundario",
          "pasillo",
          "terraza",
        ].includes(anchor.roomId) ||
        ![anchor.point?.x, anchor.point?.y, anchor.point?.z].every(
          Number.isFinite,
        )
      )
        throw Error("Selecciona un punto válido del plano o modelo.");
      const title = text(p.title, 100);
      const row = createIncident(
        anchor,
        w.incidents.length + 1,
        {
          title,
          description: typeof p.description === "string" ? p.description : "",
          category: c.type === "aftersales.create" ? "posventa" : "acabados",
          priority: "media",
          status: "pendiente",
          responsibleId: null,
          plannedFor: null,
          dueOn: null,
          attachments: attachment ? [attachment] : [],
        },
        c.at,
      );
      row.id = c.id;
      w.incidents.push(row);
      w.issueUnits[row.id] = unitId;
      break;
    }
    case "issue.assign": {
      requireRole(a, ["promoter"]);
      const row = issue();
      if (w.works.some((x) => x.issueId === row.id && x.state !== "verified"))
        throw Error("Ya existe un encargo activo.");
      const responsible = operationActor(w, text(p.responsibleId, 120));
      if (responsible.role !== "builder")
        throw Error("Selecciona un ejecutor autorizado.");
      w.works.push({
        id: c.id,
        unitId: w.issueUnits[row.id],
        title: row.title,
        responsibleId: responsible.id,
        state: "issued",
        plannedFor: null,
        issueId: row.id,
        evidence: [],
      });
      break;
    }
    case "issue.resolve": {
      requireRole(a, ["promoter", "buyer"]);
      const row = issue();
      if (p.confirmed !== true)
        throw Error("Confirma expresamente la resolución.");
      const reopened = w.events.findLastIndex(
        (e) => e.command === "issue.reopen" && e.objectId === row.id,
      );
      if (
        !w.works.some(
          (x) =>
            x.issueId === row.id &&
            x.state === "verified" &&
            (reopened < 0 ||
              w.events.some(
                (e, i) =>
                  i > reopened &&
                  e.command === "work.review" &&
                  e.objectId === x.id,
              )),
        )
      )
        throw Error("El resultado debe comprobarse antes de confirmar.");
      setIssue(row.id, "resuelta");
      objectId = row.id;
      break;
    }
    case "issue.reopen": {
      requireRole(a, ["promoter", "buyer"]);
      const row = issue();
      if (row.status !== "resuelta")
        throw Error("La incidencia no está solucionada.");
      setIssue(row.id, "reabierta");
      objectId = row.id;
      break;
    }
    case "inspection.create": {
      requireRole(a, ["promoter", "builder"]);
      const unitId = unit(w, a, p.unitId);
      w.inspections.push({
        id: c.id,
        unitId,
        actorId: a.id,
        state: "open",
        checks: {},
      });
      break;
    }
    case "inspection.check": {
      requireRole(a, ["promoter", "builder"]);
      const row = byId(w.inspections, p.inspectionId);
      unit(w, a, row.unitId);
      if (
        row.state !== "open" ||
        !INSPECTION_ITEMS.includes(
          p.item as (typeof INSPECTION_ITEMS)[number],
        ) ||
        typeof p.passed !== "boolean"
      )
        throw Error("Revisa la comprobación.");
      row.checks[String(p.item)] = p.passed ? "pass" : "fail";
      objectId = row.id;
      break;
    }
    case "inspection.submit": {
      requireRole(a, ["promoter", "builder"]);
      const row = byId(w.inspections, p.inspectionId);
      unit(w, a, row.unitId);
      if (INSPECTION_ITEMS.some((x) => !row.checks[x]))
        throw Error("Quedan elementos sin comprobar.");
      row.state = "submitted";
      objectId = row.id;
      break;
    }
    case "commercial.request": {
      requireRole(a, ["agency", "buyer", "promoter"]);
      const unitId = unit(w, a, p.unitId);
      const kind = p.kind;
      if (w.nodes.find((n) => n.id === unitId)?.phase === "entregada")
        throw Error("La vivienda ya está entregada.");
      if (!["reservation", "visit"].includes(String(kind)))
        throw Error("Selecciona la actuación comercial.");
      if (
        w.commercial.some(
          (x) =>
            x.unitId === unitId &&
            x.kind === kind &&
            x.actorId === a.id &&
            x.state !== "cancelled",
        )
      )
        throw Error("Ya existe una solicitud activa.");
      const date = typeof p.date === "string" ? p.date : null;
      if (kind === "visit" && (!date || !validCivilDate(date)))
        throw Error("Selecciona una fecha de visita.");
      w.commercial.push({
        id: c.id,
        unitId,
        actorId: a.id,
        kind: kind as "visit" | "reservation",
        state: "requested",
        date,
      });
      break;
    }
    case "commercial.confirm": {
      requireRole(a, ["promoter"]);
      const row = byId(w.commercial, p.requestId);
      if (row.state !== "requested")
        throw Error("La solicitud ya fue revisada.");
      if (
        row.kind === "reservation" &&
        w.commercial.some(
          (x) =>
            x.unitId === row.unitId &&
            x.kind === "reservation" &&
            x.state === "confirmed",
        )
      )
        throw Error("Esta vivienda ya tiene una reserva confirmada.");
      row.state = "confirmed";
      objectId = row.id;
      break;
    }
    case "commercial.cancel": {
      const row = byId(w.commercial, p.requestId);
      if (a.role !== "promoter" && row.actorId !== a.id)
        throw Error("No puedes retirar esta solicitud.");
      row.state = "cancelled";
      objectId = row.id;
      break;
    }
    case "delivery.prepare": {
      requireRole(a, ["promoter"]);
      const unitId = unit(w, a, p.unitId);
      if (w.deliveries.some((x) => x.unitId === unitId))
        throw Error("La entrega ya está preparada.");
      w.deliveries.push({
        id: c.id,
        unitId,
        state: "preparing",
        documentIds: w.documents
          .filter((x) => x.unitId === unitId && x.state === "available")
          .map((x) => x.id),
        observations: "",
      });
      break;
    }
    case "delivery.deliver": {
      requireRole(a, ["promoter"]);
      const row = byId(w.deliveries, p.deliveryId);
      if (row.state !== "preparing")
        throw Error("La entrega ya se ha registrado.");
      for (const type of ["cfo", "reception", "occupation", "manual"] as const)
        if (
          !w.documents.some(
            (x) =>
              row.documentIds.includes(x.id) &&
              x.type === type &&
              x.state === "available",
          )
        )
          throw Error("Falta documentación para registrar la entrega.");
      row.state = "delivered";
      objectId = row.id;
      break;
    }
    case "delivery.receive": {
      requireRole(a, ["buyer"]);
      const row = byId(w.deliveries, p.deliveryId);
      unit(w, a, row.unitId);
      if (row.state !== "delivered")
        throw Error("La entrega todavía no está registrada.");
      row.state = "received";
      row.observations =
        typeof p.observations === "string"
          ? p.observations.trim().slice(0, 600)
          : "";
      objectId = row.id;
      break;
    }
    case "record.create": {
      const sector = SPACE_SECTORS.find((s) => s.id === p.sectorId);
      if (!sector || !sector.capabilities.some((c) => c.id === p.capabilityId))
        throw Error("Esta actividad no está configurada.");
      const nodeId = text(p.nodeId, 120);
      if (!canSeeNode(w, a, nodeId))
        throw Error("El ámbito no está disponible.");
      w.records.push({
        id: c.id,
        nodeId,
        actorId: a.id,
        sectorId: text(p.sectorId, 80),
        capabilityId: text(p.capabilityId, 80),
        title: text(p.title, 150),
        notes: typeof p.notes === "string" ? p.notes.slice(0, 1000) : "",
      });
      break;
    }
    case "visual.save": {
      requireRole(a, ["buyer", "promoter"]);
      const unitId = unit(w, a, p.unitId);
      if (!p.selection || typeof p.selection !== "object")
        throw Error("La selección no es válida.");
      w.visualSelections[unitId] = p.selection;
      objectId = unitId;
      break;
    }
    default:
      throw Error("Esta actuación todavía no está conectada.");
  }
  w.revision++;
  w.appliedCommands.push(c.id);
  w.events.push({
    id: c.id,
    at: c.at,
    actorId: a.id,
    command: c.type,
    objectId,
    evidence: "recorded_internal",
  });
  return w;
}

export function operationEventLabel(command: string) {
  const labels: Record<string, string> = {
    "finish.propose": "Elección de acabado recibida",
    "finish.approve": "Acabado aprobado y encargado",
    "finish.reject": "Alternativa solicitada",
    "work.create": "Actuación registrada",
    "work.accept": "Encargo aceptado",
    "work.start": "Trabajo iniciado",
    "work.complete": "Resultado aportado",
    "work.review": "Resultado comprobado",
    "work.schedule": "Fecha actualizada",
    "work.linkCalendar": "Calendario vinculado",
    "issue.create": "Incidencia registrada",
    "aftersales.create": "Aviso de posventa recibido",
    "issue.assign": "Revisión encargada",
    "issue.resolve": "Resolución confirmada",
    "issue.reopen": "Incidencia reabierta",
    "inspection.create": "Inspección iniciada",
    "inspection.check": "Elemento comprobado",
    "inspection.submit": "Inspección presentada",
    "commercial.request": "Solicitud comercial recibida",
    "commercial.confirm": "Solicitud confirmada",
    "commercial.cancel": "Solicitud retirada",
    "delivery.prepare": "Entrega preparada",
    "delivery.deliver": "Entrega registrada",
    "delivery.receive": "Recepción confirmada",
    "record.create": "Registro guardado",
    "visual.save": "Selección visual guardada",
  };
  return labels[command] ?? "Actuación registrada";
}
