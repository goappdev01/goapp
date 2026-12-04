import { z } from "zod";
import { catalogStructureScopeSchema, catalogRestrictionPath, validateCatalogStructure,
  resolveCatalogOfferSelection, type CatalogStructure, type CatalogStructureScope, type CatalogItemIdentity } from "./catalog-structure";

/** Visual relationships, never a second catalogue or an authority for price/availability. */
const id = z.string().min(1).max(1024).refine(v => v.trim() === v && !/[\u0000-\u001f]/.test(v)
  && !["__proto__", "prototype", "constructor"].includes(v), "Identificador inválido");
const ids = z.array(id).refine(v => new Set(v).size === v.length, "Referencias repetidas");
const unit = z.number().finite().min(0).max(1);
const point = z.object({ x: unit, y: unit }).strict();
const box = z.object({ x: unit, y: unit, width: z.number().positive().max(1), height: z.number().positive().max(1) })
  .strict().refine(b => b.x + b.width <= 1 + 1e-9 && b.y + b.height <= 1 + 1e-9, "Zona fuera del lienzo");
export const goVisualDocumentSchema = z.object({
  version: z.literal(1), id, revision: z.number().int().nonnegative(), scope: catalogStructureScopeSchema,
  catalogRevision: z.number().int().nonnegative(), state: z.enum(["draft", "published"]),
  surface: z.object({ kind: z.enum(["image", "illustration", "plan"]), assetId: id.optional(),
    aspectRatio: z.number().finite().positive(), name: z.string().trim().min(1).max(120) }).strict(),
  groups: z.array(z.object({ id, name: z.string().trim().min(1).max(120), childGroupIds: ids,
    offerMembershipIds: ids, min: z.number().int().nonnegative(), max: z.number().int().positive().nullable(),
  }).strict()).max(10000),
  zones: z.array(z.object({ id, name: z.string().trim().min(1).max(120), box,
    shape: z.enum(["rectangle", "ellipse", "polygon"]), polygon: z.array(point).min(3).optional(),
    groupIds: ids, resourceId: id.optional(), compatibilityKey: id.optional(),
  }).strict()).max(10000),
  rules: z.array(z.object({ offerMembershipId: id, requires: ids, excludes: ids }).strict()).max(10000),
}).strict();
export type GoVisualDocument = z.infer<typeof goVisualDocumentSchema>;
export type GoVisualZone = GoVisualDocument["zones"][number];
export type GoVisualGroup = GoVisualDocument["groups"][number];
export type GoVisualSelection = { documentId: string; revision: number; zones: { zoneId: string; offerMembershipIds: string[] }[] };
export const goVisualSelectionSchema = z.object({ documentId: id, revision: z.number().int().nonnegative(),
  zones: z.array(z.object({ zoneId: id, offerMembershipIds: ids }).strict()).max(10000) }).strict();
export const goVisualQuoteIntentSchema = z.object({
  version: z.literal(1), documentId: id, documentRevision: z.number().int().nonnegative(),
  catalogRevision: z.number().int().nonnegative(), scope: catalogStructureScopeSchema,
  targets: goVisualSelectionSchema.shape.zones,
  requiresCanonicalQuote: z.literal(true),
}).strict().superRefine((intent, ctx) => {
  if (new Set(intent.targets.map(target => target.zoneId)).size !== intent.targets.length)
    ctx.addIssue({ code: "custom", path: ["targets"], message: "Destinos repetidos" });
  if (!intent.targets.some(target => target.offerMembershipIds.length))
    ctx.addIssue({ code: "custom", path: ["targets"], message: "Selección vacía" });
});
export type GoVisualQuoteIntent = z.infer<typeof goVisualQuoteIntentSchema>;
const fail = (code: string): never => { throw Error(code); };

const zoneGeometryCommandSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("add"), id, name: z.string().trim().min(1).max(120), box,
    shape: z.enum(["rectangle", "ellipse"]), groupIds: ids }).strict(),
  z.object({ operation: z.literal("geometry"), zoneId: id, box }).strict(),
  z.object({ operation: z.literal("rename"), zoneId: id, name: z.string().trim().min(1).max(120) }).strict(),
  z.object({ operation: z.literal("duplicate"), zoneId: id, newId: id, name: z.string().trim().min(1).max(120), box }).strict(),
  z.object({ operation: z.literal("remove"), zoneIds: ids.refine(v => v.length > 0) }).strict(),
  z.object({ operation: z.literal("groups"), zoneIds: ids.refine(v => v.length > 0), groupIds: ids,
    mode: z.enum(["append", "remove", "replace"]) }).strict(),
]);
export type GoVisualGeometryCommand = z.infer<typeof zoneGeometryCommandSchema>;

/** Draft geometry only. Host validates permissions/catalogue and confirms removals before invoking.
 * Does not edit products, resources, confirmed selections, published revisions or bookings. */
export function editGoVisualGeometry(input: GoVisualDocument, command: GoVisualGeometryCommand): GoVisualDocument {
  const doc = goVisualDocumentSchema.parse(input), edit = zoneGeometryCommandSchema.parse(command);
  if (doc.state !== "draft") fail("VISUAL_PUBLISHED_IMMUTABLE");
  const used = new Set([...doc.zones, ...doc.groups].map(v => v.id));
  if (used.size !== doc.zones.length + doc.groups.length) fail("VISUAL_ID_DUPLICATE");
  if (edit.operation === "add") {
    if (used.has(edit.id)) fail("VISUAL_ID_DUPLICATE");
    if (edit.groupIds.some(id => !doc.groups.some(g => g.id === id))) fail("VISUAL_GROUP_MISSING");
    doc.zones.push({ id: edit.id, name: edit.name, box: edit.box, shape: edit.shape, groupIds: edit.groupIds });
  } else if (edit.operation === "groups") {
    if (edit.zoneIds.some(id => !doc.zones.some(z => z.id === id))) fail("VISUAL_ZONE_MISSING");
    if (edit.groupIds.some(id => !doc.groups.some(g => g.id === id))) fail("VISUAL_GROUP_MISSING");
    for (const zone of doc.zones.filter(z => edit.zoneIds.includes(z.id))) {
      zone.groupIds = edit.mode === "replace" ? [...edit.groupIds] : edit.mode === "append"
        ? [...new Set([...zone.groupIds, ...edit.groupIds])] : zone.groupIds.filter(id => !edit.groupIds.includes(id));
    }
  } else if (edit.operation === "remove") {
    if (edit.zoneIds.some(id => !doc.zones.some(z => z.id === id))) fail("VISUAL_ZONE_MISSING");
    doc.zones = doc.zones.filter(z => !edit.zoneIds.includes(z.id));
  } else {
    const zone = doc.zones.find(z => z.id === edit.zoneId); if (!zone) fail("VISUAL_ZONE_MISSING");
    if (edit.operation === "geometry") zone!.box = edit.box;
    else if (edit.operation === "rename") zone!.name = edit.name;
    else {
      if (used.has(edit.newId)) fail("VISUAL_ID_DUPLICATE");
      doc.zones.push({ ...zone!, id: edit.newId, name: edit.name, box: edit.box });
    }
  }
  // Independent objects: later editing the returned draft must not mutate originals or siblings.
  return goVisualDocumentSchema.parse(doc);
}

/** Caller must resolve scope, catalogue and resources from its authorized repository. */
export function validateGoVisualDocument(value: unknown, scope: CatalogStructureScope, catalog: CatalogStructure,
  items: readonly CatalogItemIdentity[], resources: ReadonlySet<string> = new Set()): GoVisualDocument {
  validateCatalogStructure(catalog, scope, items);
  const doc = goVisualDocumentSchema.parse(value);
  if (JSON.stringify(doc.scope) !== JSON.stringify(catalogStructureScopeSchema.parse(scope))) fail("VISUAL_SCOPE_MISMATCH");
  if (doc.catalogRevision !== catalog.revision) fail("VISUAL_CATALOG_STALE");
  const all = [...doc.groups, ...doc.zones].map(v => v.id);
  if (new Set(all).size !== all.length) fail("VISUAL_ID_DUPLICATE");
  const groups = new Map(doc.groups.map(g => [g.id, g]));
  for (const g of doc.groups) {
    if (g.max !== null && g.min > g.max) fail("VISUAL_SELECTION_LIMIT_INVALID");
    for (const child of g.childGroupIds) if (!groups.has(child)) fail("VISUAL_GROUP_MISSING");
    for (const offer of g.offerMembershipIds) catalogRestrictionPath(catalog, offer);
  }
  // Iterative graph traversal: no fixed nesting depth and no recursion overflow.
  const visited = new Set<string>(), active = new Set<string>();
  for (const group of doc.groups) {
    const stack: { id: string; leave: boolean }[] = [{ id: group.id, leave: false }];
    while (stack.length) {
      const step = stack.pop()!;
      if (step.leave) { active.delete(step.id); visited.add(step.id); continue; }
      if (active.has(step.id)) fail("VISUAL_GROUP_CYCLE");
      if (visited.has(step.id)) continue;
      active.add(step.id); stack.push({ id: step.id, leave: true });
      for (const child of groups.get(step.id)!.childGroupIds) stack.push({ id: child, leave: false });
    }
  }
  for (const zone of doc.zones) {
    for (const g of zone.groupIds) if (!groups.has(g)) fail("VISUAL_GROUP_MISSING");
    if (zone.resourceId && !resources.has(zone.resourceId)) fail("VISUAL_RESOURCE_UNVERIFIED");
    if (zone.shape === "polygon" ? !zone.polygon : zone.polygon !== undefined) fail("VISUAL_SHAPE_INVALID");
    if (zone.polygon) {
      const area = zone.polygon.reduce((s, p, i, ps) => s + p.x * ps[(i + 1) % ps.length].y - ps[(i + 1) % ps.length].x * p.y, 0);
      if (Math.abs(area) < 1e-10) fail("VISUAL_POLYGON_EMPTY");
    }
  }
  if (new Set(doc.rules.map(r => r.offerMembershipId)).size !== doc.rules.length) fail("VISUAL_RULE_DUPLICATE");
  for (const rule of doc.rules) {
    for (const offer of [rule.offerMembershipId, ...rule.requires, ...rule.excludes]) catalogRestrictionPath(catalog, offer);
    if (rule.requires.includes(rule.offerMembershipId) || rule.excludes.includes(rule.offerMembershipId)
      || rule.requires.some(v => rule.excludes.includes(v))) fail("VISUAL_RULE_CONTRADICTORY");
  }
  return doc;
}

export function visualGroupOffers(doc: GoVisualDocument, roots: readonly string[]): string[] {
  const groups = new Map(doc.groups.map(g => [g.id, g])), seen = new Set<string>(), offers = new Set<string>();
  const pending = [...roots].reverse();
  while (pending.length) {
    const id = pending.pop()!; if (seen.has(id)) continue; seen.add(id);
    const group = groups.get(id); if (!group) fail("VISUAL_GROUP_MISSING");
    group!.offerMembershipIds.forEach(v => offers.add(v)); pending.push(...[...group!.childGroupIds].reverse());
  }
  return [...offers];
}

/** Missing required choices are issues, not invented choices. Ready never authorizes a booking. */
export function inspectGoVisualSelection(doc: GoVisualDocument, input: unknown, catalog: CatalogStructure) {
  if (JSON.stringify(doc.scope) !== JSON.stringify(catalog.scope)) fail("VISUAL_SCOPE_MISMATCH");
  if (doc.catalogRevision !== catalog.revision) fail("VISUAL_CATALOG_STALE");
  const selection = goVisualSelectionSchema.parse(input);
  if (selection.documentId !== doc.id || selection.revision !== doc.revision) fail("VISUAL_SELECTION_STALE");
  if (new Set(selection.zones.map(z => z.zoneId)).size !== selection.zones.length) fail("VISUAL_ZONE_DUPLICATE");
  const byZone = new Map(selection.zones.map(z => [z.zoneId, z.offerMembershipIds]));
  for (const id of byZone.keys()) if (!doc.zones.some(z => z.id === id)) fail("VISUAL_ZONE_MISSING");
  const issues: { zoneId: string; code: string; groupId?: string; offerId?: string }[] = [];
  for (const zone of doc.zones) {
    const chosen = byZone.get(zone.id) ?? [], allowed = new Set(visualGroupOffers(doc, zone.groupIds));
    if (chosen.some(id => !allowed.has(id))) fail("VISUAL_OFFER_NOT_ALLOWED");
    // Same canonical product linked through several groups is still one choice/charge per zone.
    if (chosen.length) resolveCatalogOfferSelection(catalog, chosen);
    const seen = new Set<string>(), pending = [...zone.groupIds];
    while (pending.length) {
      const groupId = pending.pop()!; if (seen.has(groupId)) continue; seen.add(groupId);
      const group = doc.groups.find(g => g.id === groupId)!;
      const members = new Set(visualGroupOffers(doc, [groupId]));
      const count = chosen.filter(id => members.has(id)).length;
      if (count < group.min) issues.push({ zoneId: zone.id, groupId, code: "REQUIRED_CHOICES" });
      if (group.max !== null && count > group.max) issues.push({ zoneId: zone.id, groupId, code: "TOO_MANY_CHOICES" });
      pending.push(...group.childGroupIds);
    }
    for (const rule of doc.rules) if (chosen.includes(rule.offerMembershipId)) {
      if (rule.requires.some(id => !chosen.includes(id))) issues.push({ zoneId: zone.id, offerId: rule.offerMembershipId, code: "DEPENDENCY_MISSING" });
      if (rule.excludes.some(id => chosen.includes(id))) issues.push({ zoneId: zone.id, offerId: rule.offerMembershipId, code: "INCOMPATIBLE_CHOICES" });
    }
  }
  return { selection, issues, readyForQuote: issues.length === 0, requiresCanonicalQuote: true as const };
}

/** Full or group-limited clone. Any incompatible target rejects the whole operation, without mutating input. */
export function cloneGoVisualSelection(doc: GoVisualDocument, input: GoVisualSelection, catalog: CatalogStructure,
  sourceId: string, targetIds: readonly string[], groupIds?: readonly string[]): GoVisualSelection {
  inspectGoVisualSelection(doc, input, catalog);
  const source = doc.zones.find(z => z.id === sourceId); if (!source) fail("VISUAL_ZONE_MISSING");
  if (new Set(targetIds).size !== targetIds.length) fail("VISUAL_ZONE_DUPLICATE");
  const byZone = new Map(input.zones.map(z => [z.zoneId, [...z.offerMembershipIds]]));
  const subset = groupIds ? new Set(visualGroupOffers(doc, groupIds)) : null;
  const choices = (byZone.get(sourceId) ?? []).filter(id => !subset || subset.has(id));
  for (const targetId of targetIds) {
    const target = doc.zones.find(z => z.id === targetId); if (!target) fail("VISUAL_ZONE_MISSING");
    if (!source!.compatibilityKey || target!.compatibilityKey !== source!.compatibilityKey) fail("VISUAL_ZONE_INCOMPATIBLE");
    const allowed = new Set(visualGroupOffers(doc, target!.groupIds));
    if (choices.some(id => !allowed.has(id))) fail("VISUAL_ZONE_INCOMPATIBLE");
    const remaining = subset ? (byZone.get(targetId) ?? []).filter(id => !subset.has(id)) : [];
    byZone.set(targetId, [...new Set([...remaining, ...choices])]);
  }
  const next = { ...input, zones: [...byZone].map(([zoneId, offerMembershipIds]) => ({ zoneId, offerMembershipIds })) };
  const check = inspectGoVisualSelection(doc, next, catalog);
  if (check.issues.some(i => targetIds.includes(i.zoneId) && i.code !== "REQUIRED_CHOICES")) fail("VISUAL_CLONE_RULE_CONFLICT");
  return next;
}

/** Requests carry individual targets so repeated services are never silently deduplicated by legacy APIs. */
export function goVisualQuoteIntent(doc: GoVisualDocument, input: GoVisualSelection, catalog: CatalogStructure): GoVisualQuoteIntent {
  const check = inspectGoVisualSelection(doc, input, catalog);
  if (!check.readyForQuote) fail("VISUAL_SELECTION_INCOMPLETE");
  if (!check.selection.zones.some(z => z.offerMembershipIds.length)) fail("VISUAL_SELECTION_EMPTY");
  return goVisualQuoteIntentSchema.parse({ version: 1, documentId: doc.id, documentRevision: doc.revision, catalogRevision: doc.catalogRevision,
    scope: doc.scope, targets: check.selection.zones, requiresCanonicalQuote: true });
}

/** One option operation for every client/editor. Single-choice groups replace their previous option. */
export function setGoVisualOffer(doc: GoVisualDocument, input: GoVisualSelection, catalog: CatalogStructure,
  zoneIds: readonly string[], offerId: string, enabled: boolean): GoVisualSelection {
  inspectGoVisualSelection(doc, input, catalog);
  if (!zoneIds.length || new Set(zoneIds).size !== zoneIds.length) fail("VISUAL_ZONE_SELECTION_INVALID");
  const rows = new Map(input.zones.map(z => [z.zoneId, [...z.offerMembershipIds]]));
  for (const zoneId of zoneIds) {
    const zone = doc.zones.find(z => z.id === zoneId); if (!zone) fail("VISUAL_ZONE_MISSING");
    if (!visualGroupOffers(doc, zone!.groupIds).includes(offerId)) fail("VISUAL_OFFER_NOT_ALLOWED");
    const next = new Set(rows.get(zoneId) ?? []);
    if (enabled) {
      const visited = new Set<string>(), pending = [...zone!.groupIds];
      while (pending.length) {
        const groupId = pending.pop()!; if (visited.has(groupId)) continue; visited.add(groupId);
        const group = doc.groups.find(g => g.id === groupId)!;
        const allowed = visualGroupOffers(doc, [groupId]);
        if (group.max === 1 && allowed.includes(offerId)) allowed.forEach(id => next.delete(id));
        pending.push(...group.childGroupIds);
      }
      next.add(offerId);
    } else next.delete(offerId);
    rows.set(zoneId, [...next]);
  }
  const selection = { ...input, zones: [...rows].map(([zoneId, offerMembershipIds]) => ({ zoneId, offerMembershipIds })) };
  const check = inspectGoVisualSelection(doc, selection, catalog);
  if (check.issues.some(i => zoneIds.includes(i.zoneId) && i.code === "TOO_MANY_CHOICES")) fail("VISUAL_SELECTION_LIMIT_REACHED");
  return selection;
}

/** Aspect-fit image transform. Coordinates refer to the image, never letterbox margins or metres. */
export function visualSurfaceLayout(width: number, height: number, aspectRatio: number) {
  if (![width, height, aspectRatio].every(v => Number.isFinite(v) && v > 0)) fail("VISUAL_VIEWPORT_INVALID");
  const w = Math.min(width, height * aspectRatio), h = w / aspectRatio;
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}
export function visualSurfacePoint(layout: ReturnType<typeof visualSurfaceLayout>, x: number, y: number) {
  if (![x, y, layout.x, layout.y, layout.width, layout.height].every(Number.isFinite)
    || layout.width <= 0 || layout.height <= 0) return null;
  const point = { x: (x - layout.x) / layout.width, y: (y - layout.y) / layout.height };
  return point.x < 0 || point.x > 1 || point.y < 0 || point.y > 1 ? null : point;
}

export function hitGoVisualZone(doc: GoVisualDocument, layout: ReturnType<typeof visualSurfaceLayout>, x: number, y: number) {
  const p = visualSurfacePoint(layout, x, y); if (!p) return null;
  for (const zone of [...doc.zones].reverse()) {
    const b = zone.box, u = (p.x - b.x) / b.width, v = (p.y - b.y) / b.height;
    if (u < 0 || u > 1 || v < 0 || v > 1) continue;
    if (zone.shape === "rectangle") return zone.id;
    if (zone.shape === "ellipse" && (u - .5) ** 2 + (v - .5) ** 2 <= .25) return zone.id;
    if (zone.shape === "polygon" && zone.polygon) {
      let inside = false;
      for (let i = 0, j = zone.polygon.length - 1; i < zone.polygon.length; j = i++) {
        const a = zone.polygon[i], b = zone.polygon[j];
        const cross = (u - a.x) * (b.y - a.y) - (v - a.y) * (b.x - a.x);
        if (Math.abs(cross) < 1e-10 && u >= Math.min(a.x, b.x) && u <= Math.max(a.x, b.x)
          && v >= Math.min(a.y, b.y) && v <= Math.max(a.y, b.y)) { inside = true; break; }
        if ((a.y > v) !== (b.y > v) && u < (b.x - a.x) * (v - a.y) / (b.y - a.y) + a.x) inside = !inside;
      }
      if (inside) return zone.id;
    }
  }
  return null;
}

/** Clone configuration relationships only; canonical products and their prices are never copied. */
export function cloneGoVisualGroup(doc: GoVisualDocument, rootId: string, nextId: () => string) {
  const byId = new Map(doc.groups.map(g => [g.id, g])), mapping = new Map<string, string>(), pending = [rootId];
  const used = new Set([...doc.groups, ...doc.zones].map(v => v.id));
  while (pending.length) {
    const source = pending.pop()!; if (mapping.has(source)) continue;
    const group = byId.get(source); if (!group) fail("VISUAL_GROUP_MISSING");
    const target = id.parse(nextId()); if (used.has(target)) fail("VISUAL_ID_DUPLICATE");
    used.add(target); mapping.set(source, target); pending.push(...group!.childGroupIds);
  }
  const copies = [...mapping].map(([source, target]) => { const g = byId.get(source)!;
    return { ...g, id: target, childGroupIds: g.childGroupIds.map(v => mapping.get(v)!), offerMembershipIds: [...g.offerMembershipIds] }; });
  return { document: { ...doc, groups: [...doc.groups, ...copies] }, groupId: mapping.get(rootId)! };
}
