import { catalogEditorItemSchema, validateGoVisualDocument, type CatalogEditorItem, type CatalogStructureScope } from "@workspace/api-zod";
import { createGoVisualExample } from "./goVisualExamples";
import type { CatalogGenerationEngine, GeneratedCatalogue } from "./catalogGeneration";

const verifiedOn = "2026-12-05";
const sources = [
  { title: "Nails & Friends · servicios", url: "https://www.nailsandfriends.es/precios", verifiedOn,
    evidence: "Oferta diferenciada de manicura, pedicura, retirada de esmalte y decoración." },
  { title: "AURA Lab · servicios de uñas", url: "https://auralab.es/", verifiedOn,
    evidence: "La extensión ofrece varias formas. El tratamiento y el acabado se presentan como decisiones de la clienta." },
];

function nails(scope: CatalogStructureScope): GeneratedCatalogue {
  const visual = createGoVisualExample("nails");
  const groups = [
    { id: "catalog-manicure", name: "Manos", order: 0, archived: false },
    { id: "catalog-pedicure", name: "Pies", order: 1, archived: false },
    { id: "catalog-retail", name: "Cuidado en casa", order: 2, archived: false },
    { id: "catalog-options", name: "Acabados y complementos", order: 3, archived: false },
  ];
  const subgroups = [
    { id: "hand-treatments", groupId: groups[0].id, name: "Manicura y preparación", order: 0, archived: false },
    { id: "foot-treatments", groupId: groups[1].id, name: "Pedicura y preparación", order: 0, archived: false },
    { id: "aftercare", groupId: groups[2].id, name: "Productos", order: 0, archived: false },
    ...visual.document.groups.map(({ id, name }, order) => ({ id: "option-" + id, groupId: groups[3].id, name, order, archived: false })),
  ];
  const offers = [
    { id: "hand-care", subgroupId: "hand-treatments", name: "Manicura de cuidado", description: "Preparación y acabado natural para las manos.", price: 18, duration: 35 },
    { id: "hand-longwear", subgroupId: "hand-treatments", name: "Manicura con esmaltado duradero", description: "Preparación de manos y aplicación del acabado elegido.", price: 25, duration: 50 },
    { id: "hand-extension", subgroupId: "hand-treatments", name: "Extensión de uñas de manos", description: "Modelado individual con longitud y forma a revisar.", price: 42, duration: 85 },
    { id: "hand-removal", subgroupId: "hand-treatments", name: "Retirada y cuidado de manos", description: "Retirada del acabado anterior y cuidado cosmético.", price: 12, duration: 25 },
    { id: "foot-care", subgroupId: "foot-treatments", name: "Pedicura de cuidado", description: "Preparación cosmética de uñas y acabado natural.", price: 24, duration: 45 },
    { id: "foot-longwear", subgroupId: "foot-treatments", name: "Pedicura con esmaltado duradero", description: "Cuidado cosmético de pies y acabado elegido.", price: 32, duration: 60 },
    { id: "foot-removal", subgroupId: "foot-treatments", name: "Retirada y cuidado de pies", description: "Retirada del esmalte anterior y preparación cosmética.", price: 15, duration: 30 },
    { id: "cuticle-oil", subgroupId: "aftercare", name: "Aceite de cutículas", description: "Cuidado cosmético en casa. Marca y stock pendientes.", price: 8, duration: 0 },
    { id: "care-file", subgroupId: "aftercare", name: "Lima de cuidado", description: "Accesorio sugerido para casa. Disponibilidad pendiente.", price: 4, duration: 0 },
  ];
  const options = visual.items.map(({ businessId: _scope, ...item }): CatalogEditorItem => ({ ...item, description: "Opción por uña para la vista de prueba. Importe y duración orientativos." }));
  const items = [...options, ...offers.map(({ subgroupId: _subgroup, ...item }) => catalogEditorItemSchema.parse({
    ...item, kind: item.duration ? "service" : "product", currency: "EUR", active: true, private: true, photos: [],
  }))];
  const catalog = { ...visual.catalog, scope, groups, subgroups,
    memberships: [...visual.catalog.memberships.map(member => ({
      ...member, subgroupId: "option-" + visual.document.groups.find(group => group.offerMembershipIds.includes(member.id))!.id,
    })), ...offers.map((offer, order) => ({ id: "offer-" + offer.id, itemId: offer.id, subgroupId: offer.subgroupId, order, archived: false }))],
  };
  const doc = { ...visual.document, id: "generated-nails-commercial-draft", scope,
    groups: visual.document.groups.map(group => group.id === "product" ? { ...group, min: 1 } : group),
    rules: [
      { offerMembershipId: "offer-design-french", requires: ["offer-product-gel"], excludes: ["offer-design-dots"] },
      { offerMembershipId: "offer-extra-gem", requires: ["offer-product-gel"], excludes: [] },
    ],
  };
  const document = validateGoVisualDocument(doc, scope, catalog, items.map(item => ({ ...item, businessId: scope.businessId })));
  return { items, catalog, document, illustration: "nails", sources,
    reviewedValues: "estimate", salesModes: ["Reserva de servicios", "Venta adicional presencial"],
    resourceIdeas: ["Mesa de manicura", "Puesto de pedicura"],
    pending: ["Precios y tiempos del negocio", "Fotos de las fichas", "Inventario, plantilla, horarios y recursos disponibles", "Publicación y reglas operativas de reserva"],
  };
}

/** A deterministic response double. The job and editor are real; no provider, paid calls or downloads are invoked. */
export const simulateNailCatalogue: CatalogGenerationEngine = async (target, report, signal) => {
  if (target.activity !== "unas") throw Error("El ensayo disponible corresponde a GO UÑAS.");
  for (const phase of ["research", "generation", "validation"] as const) {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    if (signal.aborted) throw Error("Generación cancelada.");
    await report(phase);
  }
  return nails(target.scope);
};
