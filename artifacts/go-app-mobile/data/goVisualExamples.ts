import { goVisualQuoteIntent, inspectGoVisualSelection, resolveCatalogOfferSelection,
  type CatalogEditorItem, type CatalogStructure, type GoVisualDocument, type GoVisualSelection } from "@workspace/api-zod";

/** Explicit fictional examples. Never sent to a commercial catalogue or booking endpoint. */
export type GoVisualExample = { id: "nails" | "courts"; templateRevision: number; label: string; demo: true;
  document: GoVisualDocument; catalog: CatalogStructure; items: (CatalogEditorItem & { businessId: string })[]; resources: ReadonlySet<string> };
const scope = { kind: "business" as const, businessId: "00000000-0000-4000-8000-000000000905" };
const options = [
  ["length-short", "Corta", 1], ["length-medium", "Media", 2], ["length-long", "Larga", 3], ["length-xl", "Extralarga", 4],
  ["shape-round", "Redonda", 1], ["shape-square", "Cuadrada", 1], ["shape-almond", "Almendrada", 2],
  ["product-polish", "Esmalte", 1], ["product-gel", "Gel", 2],
  ["color-red", "Rojo", .5], ["color-blue", "Azul", .5], ["color-nude", "Natural", .5],
  ["design-plain", "Liso", 0], ["design-french", "Francesa", 1], ["design-dots", "Puntos", 1],
  ["extra-glitter", "Brillo", 1], ["extra-gem", "Adorno", 1],
] as const;
const item = (id: string, name: string, price: number, duration = 1): CatalogEditorItem & { businessId: string } => ({
  id, businessId: scope.businessId, kind: "service", name, price, duration, currency: "EUR", active: true, private: true, photos: [], description: "Dato ficticio de ejemplo" });
function catalogue(items: CatalogEditorItem[]): CatalogStructure {
  return { version: 1, revision: 1, scope, groups: [{ id: "example-catalog", name: "Ejemplo", order: 0, archived: false }],
    subgroups: [{ id: "example-options", name: "Opciones", groupId: "example-catalog", order: 0, archived: false }],
    memberships: items.map((i, order) => ({ id: "offer-" + i.id, itemId: i.id, subgroupId: "example-options", order, archived: false })) };
}
const group = (id: string, name: string, itemIds: string[], max: number | null = 1) => ({
  id, name, offerMembershipIds: itemIds.map(id => "offer-" + id), childGroupIds: [], min: 0, max });
export function createGoVisualExample(id: "nails" | "courts"): GoVisualExample {
  const items = id === "nails" ? options.map(([key, name, price]) => item(key, name, price)) :
    [item("court-60", "Pista · 60 minutos", 12, 60), item("court-90", "Pista · 90 minutos", 18, 90),
      item("racket", "Raqueta", 3, 1), item("lighting", "Iluminación", 4, 1)];
  const catalog = catalogue(items), resources = new Set<string>();
  const groups = id === "nails" ? [
    group("length", "Longitud", options.filter(o => o[0].startsWith("length-")).map(o => o[0])),
    group("shape", "Forma", options.filter(o => o[0].startsWith("shape-")).map(o => o[0])),
    group("product", "Producto", options.filter(o => o[0].startsWith("product-")).map(o => o[0])),
    group("color", "Color", options.filter(o => o[0].startsWith("color-")).map(o => o[0])),
    group("design", "Diseño", options.filter(o => o[0].startsWith("design-")).map(o => o[0])),
    group("extras", "Complementos", ["extra-glitter", "extra-gem"], null),
  ] : [group("session", "Duración", ["court-60", "court-90"]), group("extras", "Complementos", ["racket", "lighting"], null)];
  const zones: GoVisualDocument["zones"] = [];
  if (id === "nails") {
    const fingers = ["Pulgar", "Índice", "Corazón", "Anular", "Meñique"];
    for (const [part, offsetX, offsetY, height] of [["Mano izquierda", .03, .02, .44], ["Mano derecha", .52, .02, .44],
      ["Pie izquierdo", .03, .51, .44], ["Pie derecho", .52, .51, .44]] as const) {
      for (let i = 0; i < 5; i++) zones.push({ id: "nail-" + zones.length, name: part + " · " + fingers[i],
        box: { x: offsetX + .02 + i * .082, y: offsetY + (part.startsWith("Mano") ? [.17, .055, .02, .045, .10][i] : .04 + i * .009),
          width: .062, height: part.startsWith("Mano") ? height * .15 : height * .12 },
        shape: "ellipse", groupIds: groups.map(g => g.id), compatibilityKey: "nail" });
    }
  } else {
    for (let i = 0; i < 3; i++) { const resourceId = "example-court-" + i; resources.add(resourceId);
      zones.push({ id: "court-" + i, name: "Pista " + (i + 1), box: { x: .07 + i * .31, y: .15, width: .24, height: .7 },
        shape: "rectangle", groupIds: groups.map(g => g.id), resourceId, compatibilityKey: "court" }); }
  }
  return { id, templateRevision: 1, demo: true, label: id === "nails" ? "Uñas" : "Pádel", items, catalog, resources,
    document: { version: 1, id: "go-visual-example-" + id, revision: 1, scope, catalogRevision: 1, state: "draft",
      surface: { kind: "illustration", name: id === "nails" ? "Manos y pies" : "Instalaciones", aspectRatio: id === "nails" ? 1 : 1.6 },
      groups, zones, rules: [] } };
}
/** Display arithmetic only for the explicit fixtures above, never an authoritative quote. */
export function goVisualExamplePreview(example: GoVisualExample, selection: GoVisualSelection) {
  if (example.demo !== true) throw Error("EXAMPLE_ONLY");
  const inspected = inspectGoVisualSelection(example.document, selection, example.catalog);
  let totalCents = 0;
  for (const target of inspected.selection.zones) {
    if (!target.offerMembershipIds.length) continue;
    for (const offer of resolveCatalogOfferSelection(example.catalog, target.offerMembershipIds)) {
      const entry = example.items.find(item => item.id === offer.member.itemId);
      if (!entry || entry.price === null || entry.currency !== "EUR") throw Error("EXAMPLE_PRICE_MISSING");
      totalCents += offer.member.priceOverride?.amountCents ?? Math.round(entry.price * 100);
    }
  }
  return { source: "EXPLICIT_FIXTURE" as const, totalCents, currency: "EUR", selectedTargets: inspected.selection.zones.filter(z => z.offerMembershipIds.length).length,
    ready: inspected.readyForQuote, intent: inspected.readyForQuote && totalCents >= 0 && selection.zones.some(z => z.offerMembershipIds.length)
      ? goVisualQuoteIntent(example.document, selection, example.catalog) : null };
}
