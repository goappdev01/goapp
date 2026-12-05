import { createIncident } from "../incidentWorkflow";
import { DEMO_MODEL_VERSION, type SurfaceAnchor } from "../spatialTypes";
import type { OperationScope, Workspace, SpaceNode } from "./spaceOperations";
/** Only test data lives here. No domain transition depends on these names or IDs. */
export function exampleAnchor(
  roomId: SurfaceAnchor["roomId"] = "salon",
): SurfaceAnchor {
  const p =
    roomId === "cocina" ? { x: 5.5, y: 1.2, z: 3 } : { x: 1.5, y: 1.2, z: 3 };
  return {
    homeId: "go-espacios-demo-home",
    roomId,
    surfaceId: roomId + ".pared.norte",
    point: p,
    normal: { x: 0, y: 0, z: 1 },
    modelVersion: DEMO_MODEL_VERSION,
    camera: { position: { x: p.x, y: 1.6, z: p.z + 2 }, yaw: 0, pitch: 0 },
  };
}
export function createHorizonWorkspace(scope: OperationScope): Workspace {
  const nodes: SpaceNode[] = [
    {
      id: "rh",
      parentId: null,
      kind: "project",
      name: "Residencial Horizonte",
      phase: "activa",
    },
  ];
  for (const block of ["A", "B"]) {
    nodes.push({
      id: "block-" + block,
      parentId: "rh",
      kind: "building",
      name: "Edificio " + block,
      phase: "por fases",
    });
    for (let n = 0; n < 3; n++) {
      const floor = "floor-" + block + n,
        unit = block + "0" + n;
      nodes.push(
        {
          id: floor,
          parentId: "block-" + block,
          kind: "floor",
          name: n === 0 ? "Planta baja" : "Planta " + n,
          phase: "activa",
        },
        {
          id: unit,
          parentId: floor,
          kind: "unit",
          name: "Vivienda " + unit,
          phase:
            unit === "A02"
              ? "entregada"
              : unit === "A01"
                ? "personalización"
                : "construcción",
        },
      );
      for (const [id, name] of Object.entries({
        salon: "Salón",
        cocina: "Cocina",
        bano_principal: "Baño principal",
        bano_secundario: "Baño secundario",
        pasillo: "Pasillo",
        terraza: "Terraza",
      }))
        nodes.push({
          id: unit + "-" + id,
          parentId: unit,
          kind: "room",
          name,
          phase: "prevista",
        });
    }
  }
  for (const name of ["Jardín", "Piscina", "Ascensor", "Garaje", "Trasteros"])
    nodes.push({
      id: "common-" + name,
      parentId: "rh",
      kind: "common",
      name,
      phase: "en revisión",
    });
  const at = "2026-12-04T09:00:00.000Z";
  const incidents = [
    "Puerta desajustada",
    "Revisar grifería",
    "Remate comprobado",
  ].map((title, i) => {
    const row = createIncident(
      exampleAnchor(i === 1 ? "cocina" : "salon"),
      i + 1,
      {
        title,
        description: "Registro de prueba del control de calidad.",
        category: "acabados",
        priority: "media",
        status: "pendiente",
        responsibleId: null,
        plannedFor: null,
        dueOn: null,
      },
      at,
    );
    row.id = "rh-issue-" + i;
    if (i === 1) row.status = "en_proceso";
    if (i === 2) {
      row.status = "resuelta";
      row.resolvedAt = at;
    }
    return row;
  });
  const documents: Workspace["documents"] = [];
  for (const unit of ["A00", "A01", "A02", "B00", "B01", "B02"])
    for (const [type, title] of Object.entries({
      plan: "Plano ilustrativo",
      qualities: "Memoria de calidades",
      cfo: "Certificado final de fase",
      reception: "Recepción constructor–promotor",
      occupation: "Título de ocupación de fase",
      manual: "Manual de uso",
      warranty: "Garantías de equipamiento",
    }))
      documents.push({
        id: unit + "-" + type,
        unitId: unit,
        type: type as Workspace["documents"][number]["type"],
        title,
        revision: 1,
        state: "available",
        source: "test_fixture",
        content:
          "Documento ficticio para probar el flujo. No acredita ejecución, ocupación, titularidad ni cumplimiento legal. Ámbito: " +
          unit +
          ". El registro conserva esta revisión.",
      });
  return {
    schemaVersion: 1,
    scope,
    revision: 0,
    testData: true,
    name: "Residencial Horizonte",
    nodes,
    actors: [
      {
        id: "promoter",
        name: "Promotora",
        companyId: "promoter-company",
        role: "promoter",
        unitIds: [],
      },
      {
        id: "builder",
        name: "Constructora",
        companyId: "builder-company",
        role: "builder",
        unitIds: [],
      },
      {
        id: "builder-e",
        name: "Electricidad",
        companyId: "electric",
        role: "builder",
        unitIds: ["A01", "B02"],
      },
      {
        id: "builder-f",
        name: "Fontanería",
        companyId: "plumbing",
        role: "builder",
        unitIds: ["A01", "B02"],
      },
      {
        id: "builder-c",
        name: "Carpintería",
        companyId: "wood",
        role: "builder",
        unitIds: ["A01", "B02"],
      },
      {
        id: "agency",
        name: "Inmobiliaria Norte",
        companyId: "agency-company",
        role: "agency",
        unitIds: [],
      },
      {
        id: "agency-2",
        name: "Inmobiliaria Sur",
        companyId: "agency2-company",
        role: "agency",
        unitIds: [],
      },
      {
        id: "buyer",
        name: "Comprador A01 / A02",
        companyId: "buyer-account",
        role: "buyer",
        unitIds: ["A01", "A02"],
      },
    ],
    companies: [
      {
        id: "promoter-company",
        name: "Promotora Horizonte Ejemplo",
        trade: "Promoción",
      },
      {
        id: "builder-company",
        name: "Constructora Base Ejemplo",
        trade: "Construcción principal",
      },
      {
        id: "agency-company",
        name: "Inmobiliaria Norte Ejemplo",
        trade: "Comercialización",
      },
      {
        id: "agency2-company",
        name: "Inmobiliaria Sur Ejemplo",
        trade: "Comercialización",
      },
      {
        id: "electric",
        name: "Electricidad Ejemplo",
        trade: "Instalaciones eléctricas",
      },
      { id: "plumbing", name: "Fontanería Ejemplo", trade: "Fontanería" },
      { id: "wood", name: "Carpintería Ejemplo", trade: "Carpintería" },
    ],
    finishes: [
      {
        id: "oak",
        name: "Roble claro · incluido",
        color: "#C7A779",
        kind: "included",
        priceCents: 0,
        currency: "EUR",
      },
      {
        id: "stone",
        name: "Piedra clara · mejora",
        color: "#D9D4C7",
        kind: "extra",
        priceCents: 85000,
        currency: "EUR",
      },
      {
        id: "warm",
        name: "Pintura cálida · incluido",
        color: "#EEE5D6",
        kind: "included",
        priceCents: 0,
        currency: "EUR",
      },
    ],
    finishRequests: [],
    works: [
      {
        id: "rh-work-1",
        unitId: "B02",
        title: "Comprobar grifería",
        responsibleId: "builder",
        state: "accepted",
        plannedFor: null,
        issueId: "rh-issue-1",
        evidence: [],
      },
      {
        id: "rh-work-2",
        unitId: "B02",
        title: "Comprobar remate",
        responsibleId: "builder",
        state: "verified",
        plannedFor: null,
        issueId: "rh-issue-2",
        evidence: [
          {
            text: "Evidencia ficticia del remate revisado.",
            at,
            actorId: "builder",
          },
        ],
      },
    ],
    incidents,
    issueUnits: Object.fromEntries(incidents.map((x) => [x.id, "B02"])),
    inspections: [],
    deliveries: [
      {
        id: "rh-delivery-A02",
        unitId: "A02",
        state: "delivered",
        documentIds: documents
          .filter((x) => x.unitId === "A02")
          .map((x) => x.id),
        observations: "",
      },
    ],
    commercial: [],
    documents,
    records: [],
    visualSelections: {},
    events: [],
    appliedCommands: [],
  };
}
