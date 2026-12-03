import { z } from "zod";

/** Commercial relationships only. Items remain in the canonical GO catalogue. */
const opaqueId = z.string().min(1).max(1024).refine(value => value.trim() === value && !/[\u0000-\u001f]/.test(value), "Identificador inválido");
const name = z.string().trim().min(1).max(120);
const position = z.number().int().min(0).max(100000);
const count = z.number().int().min(1).max(1000000);
const ids = z.array(opaqueId).max(2000).refine(values => new Set(values).size === values.length, "Referencias repetidas");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}, "Fecha inválida");
export const CATALOG_CHANNELS = ["onsite", "pickup", "delivery", "booking", "service"] as const;
export type CatalogChannel = typeof CATALOG_CHANNELS[number];

/** Omission inherits; an explicit empty list denies all. Children never widen a parent. */
export const catalogRestrictionsSchema = z.object({
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  dateRanges: z.array(z.object({ from: date, to: date }).strict().refine(range => range.from <= range.to, "Intervalo inválido")).max(100).optional(),
  availabilityWindowIds: ids.optional(),
  establishmentIds: ids.optional(), zoneIds: ids.optional(), spaceIds: ids.optional(),
  staffIds: ids.optional(), teamIds: ids.optional(), deliveryAreaIds: ids.optional(),
  channels: z.array(z.enum(CATALOG_CHANNELS)).max(5).optional(),
  maxQuantity: count.optional(), maxPartySize: count.optional(),
  maxDurationMinutes: z.number().int().min(1).max(1440).optional(),
}).strict();
export type CatalogRestrictions = z.infer<typeof catalogRestrictionsSchema>;

export const catalogStructureScopeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("business"), businessId: z.string().uuid() }).strict(),
  z.object({ kind: z.literal("owner-document"), businessId: opaqueId, ownerUserId: z.string().uuid(), documentKey: z.union([z.literal("legacy"), z.string().uuid()]) }).strict(),
]);
export type CatalogStructureScope = z.infer<typeof catalogStructureScopeSchema>;
const node = { id: opaqueId, name, order: position, archived: z.boolean(), restrictions: catalogRestrictionsSchema.optional() };
export const catalogStructureSchema = z.object({
  version: z.literal(1), revision: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER), scope: catalogStructureScopeSchema,
  groups: z.array(z.object({ ...node, originServiceId: opaqueId.optional() }).strict()).max(2000),
  subgroups: z.array(z.object({ ...node, groupId: opaqueId }).strict()).max(10000),
  memberships: z.array(z.object({
    id: opaqueId, itemId: opaqueId, subgroupId: opaqueId, order: position, archived: z.boolean(),
    restrictions: catalogRestrictionsSchema.optional(),
    /** A reviewed offer override, never a new service price or proof of a charge. */
    priceOverride: z.object({ amountCents: z.number().int().min(0).max(9999999999), currency: z.string().regex(/^[A-Z]{3}$/) }).strict().optional(),
  }).strict()).max(20000),
}).strict();
export type CatalogStructure = z.infer<typeof catalogStructureSchema>;
export type CatalogGroup = CatalogStructure["groups"][number];
export type CatalogSubgroup = CatalogStructure["subgroups"][number];
export type CatalogMembership = CatalogStructure["memberships"][number];
export type CatalogItemIdentity = { id: string; businessId: string; kind: "product" | "service"; currency?: string };
export type CatalogReferenceSets = Partial<Record<"availabilityWindowIds" | "establishmentIds" | "zoneIds" | "spaceIds" | "staffIds" | "teamIds" | "deliveryAreaIds", ReadonlySet<string>>>;
const referenceKeys = ["availabilityWindowIds", "establishmentIds", "zoneIds", "spaceIds", "staffIds", "teamIds", "deliveryAreaIds"] as const;
const fail = (message: string): never => { throw new Error(message); };

/** The expected scope and item/reference sets must come from the authorized repository, not request JSON. */
export function validateCatalogStructure(value: unknown, expected: CatalogStructureScope, items: readonly CatalogItemIdentity[], references: CatalogReferenceSets = {}): CatalogStructure {
  const graph = catalogStructureSchema.parse(value);
  if (JSON.stringify(graph.scope) !== JSON.stringify(catalogStructureScopeSchema.parse(expected))) fail("CATALOG_SCOPE_MISMATCH");
  if (graph.scope.kind === "owner-document") {
    const scope = graph.scope;
    const business = `demo_business_${scope.ownerUserId.toLowerCase()}${scope.documentKey === "legacy" ? "" : "_" + scope.documentKey.toLowerCase()}`;
    if (scope.businessId !== business) fail("CATALOG_OWNER_DOCUMENT_MISMATCH");
  }
  const itemById = new Map(items.filter(item => item.businessId === expected.businessId).map(item => [item.id, item]));
  if (itemById.size !== items.length) fail("CATALOG_ITEM_SCOPE_OR_DUPLICATE");
  const identifiers = new Set<string>();
  for (const entity of [...graph.groups, ...graph.subgroups, ...graph.memberships]) {
    if (identifiers.has(entity.id)) fail("CATALOG_NODE_ID_DUPLICATE");
    identifiers.add(entity.id);
    // The mobile draft does not own authoritative resource registries. It can
    // validate reference IDs only when a caller supplies a server-resolved set;
    // otherwise the transactional API performs that check at save/quote time.
    for (const key of referenceKeys) for (const id of entity.restrictions?.[key] ?? [])
      if (references[key] && !references[key]!.has(id)) fail("CATALOG_OPERATIONAL_REFERENCE_UNVERIFIED");
  }
  const groups = new Map(graph.groups.map(group => [group.id, group]));
  const subgroups = new Map(graph.subgroups.map(group => [group.id, group]));
  for (const group of graph.groups) if (group.originServiceId && itemById.get(group.originServiceId)?.kind !== "service") fail("CATALOG_GROUP_ORIGIN_INVALID");
  for (const group of graph.subgroups) if (!groups.has(group.groupId)) fail("CATALOG_PARENT_MISSING");
  const memberships = new Set<string>();
  for (const member of graph.memberships) {
    if (!subgroups.has(member.subgroupId)) fail("CATALOG_SUBGROUP_MISSING");
    const item = itemById.get(member.itemId);
    if (!item) fail("CATALOG_ITEM_MISSING");
    const pair = JSON.stringify([member.subgroupId, member.itemId]);
    if (memberships.has(pair)) fail("CATALOG_MEMBERSHIP_DUPLICATE");
    memberships.add(pair);
    if (member.priceOverride && member.priceOverride.currency !== item!.currency) fail("CATALOG_CURRENCY_MISMATCH");
  }
  return graph;
}

/** Every layer is kept: restrictions are combined with AND, including disjoint lists. */
export function catalogRestrictionPath(graph: CatalogStructure, membershipId: string) {
  const member = graph.memberships.find(value => value.id === membershipId);
  const subgroup = member && graph.subgroups.find(value => value.id === member.subgroupId);
  const group = subgroup && graph.groups.find(value => value.id === subgroup.groupId);
  if (!member || !subgroup || !group || member.archived || subgroup.archived || group.archived) fail("CATALOG_MEMBERSHIP_UNAVAILABLE");
  return { member: member!, subgroup: subgroup!, group: group!, layers: [group!.restrictions, subgroup!.restrictions, member!.restrictions].filter((value): value is CatalogRestrictions => !!value) };
}

/** Already-resolved facts from existing schedule/resource/availability engines. Never trust a client-supplied proof. */
export type CatalogRestrictionFacts = {
  localDate: string; channel: CatalogChannel; quantity: number;
  matchingAvailabilityWindowIds?: readonly string[];
  establishmentId?: string; zoneId?: string; spaceId?: string; staffId?: string; teamId?: string; deliveryAreaId?: string;
  partySize?: number; durationMinutes?: number;
};
export function checkAdditionalCatalogRestrictions(graph: CatalogStructure, membershipId: string, facts: CatalogRestrictionFacts) {
  date.parse(facts.localDate); count.parse(facts.quantity); z.enum(CATALOG_CHANNELS).parse(facts.channel);
  const path = catalogRestrictionPath(graph, membershipId), reasons = new Set<string>();
  const weekday = new Date(facts.localDate + "T00:00:00Z").getUTCDay();
  const factKeys = { establishmentIds: "establishmentId", zoneIds: "zoneId", spaceIds: "spaceId", staffIds: "staffId", teamIds: "teamId", deliveryAreaIds: "deliveryAreaId" } as const;
  for (const layer of path.layers) {
    if (layer.weekdays && !layer.weekdays.includes(weekday)) reasons.add("WEEKDAY_RESTRICTED");
    if (layer.dateRanges && !layer.dateRanges.some(range => facts.localDate >= range.from && facts.localDate <= range.to)) reasons.add("DATE_RESTRICTED");
    if (layer.channels && !layer.channels.includes(facts.channel)) reasons.add("CHANNEL_RESTRICTED");
    if (layer.availabilityWindowIds && !layer.availabilityWindowIds.some(id => facts.matchingAvailabilityWindowIds?.includes(id))) reasons.add("SCHEDULE_UNVERIFIED_OR_RESTRICTED");
    for (const [key, factKey] of Object.entries(factKeys) as [keyof typeof factKeys, typeof factKeys[keyof typeof factKeys]][])
      if (layer[key] && (!facts[factKey] || !layer[key]!.includes(facts[factKey]!))) reasons.add("RESOURCE_UNVERIFIED_OR_RESTRICTED");
    if (layer.maxQuantity !== undefined && facts.quantity > layer.maxQuantity) reasons.add("QUANTITY_RESTRICTED");
    if (layer.maxPartySize !== undefined && (!Number.isInteger(facts.partySize) || facts.partySize! < 1 || facts.partySize! > layer.maxPartySize)) reasons.add("CAPACITY_UNVERIFIED_OR_RESTRICTED");
    if (layer.maxDurationMinutes !== undefined && (!Number.isInteger(facts.durationMinutes) || facts.durationMinutes! < 1 || facts.durationMinutes! > layer.maxDurationMinutes)) reasons.add("DURATION_UNVERIFIED_OR_RESTRICTED");
  }
  return { passesAdditionalRestrictions: reasons.size === 0, reasons: [...reasons], itemId: path.member.itemId,
    priceOverride: path.member.priceOverride, requiresCanonicalAvailabilityAndQuote: true as const };
}

const ordered = <T extends { id: string; order: number }>(rows: readonly T[]) => [...rows].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
export function catalogStructureTree(graph: CatalogStructure, includeArchived = false) {
  return ordered(graph.groups).filter(group => includeArchived || !group.archived).map(group => ({ ...group,
    subgroups: ordered(graph.subgroups.filter(row => row.groupId === group.id && (includeArchived || !row.archived))).map(subgroup => ({ ...subgroup,
      memberships: ordered(graph.memberships.filter(row => row.subgroupId === subgroup.id && (includeArchived || !row.archived))),
    })),
  }));
}

/** Archive a relationship or container, never the canonical product/service or another offer. */
export function archiveCatalogNode(graph: CatalogStructure, kind: "group" | "subgroup" | "membership", id: string, archived: boolean): CatalogStructure {
  const key = kind === "group" ? "groups" : kind === "subgroup" ? "subgroups" : "memberships";
  if (!graph[key].some(row => row.id === id)) fail("CATALOG_NODE_MISSING");
  return { ...graph, [key]: graph[key].map(row => row.id === id ? { ...row, archived } : row) };
}

/** Adding an offer is explicit and idempotent. No product fields or prices are copied. */
export function linkCatalogItem(graph: CatalogStructure, itemId: string, subgroupId: string, membershipId: string): CatalogStructure {
  const subgroup = graph.subgroups.find(row => row.id === subgroupId && !row.archived);
  if (!subgroup || !graph.groups.some(row => row.id === subgroup.groupId && !row.archived)) fail("CATALOG_SUBGROUP_UNAVAILABLE");
  const previous = graph.memberships.find(row => row.itemId === itemId && row.subgroupId === subgroupId);
  if (previous) return previous.archived ? archiveCatalogNode(graph, "membership", previous.id, false) : graph;
  if ([...graph.groups, ...graph.subgroups, ...graph.memberships].some(row => row.id === membershipId)) fail("CATALOG_NODE_ID_DUPLICATE");
  return { ...graph, memberships: [...graph.memberships, { id: membershipId, itemId, subgroupId, order: graph.memberships.filter(row => row.subgroupId === subgroupId).length, archived: false }] };
}

/** Move an existing offer; unlike link, it keeps its identity and removes its old placement. */
export function moveCatalogMembership(graph: CatalogStructure, id: string, subgroupId: string, beforeId: string | null): CatalogStructure {
  const source = graph.memberships.find(row => row.id === id && !row.archived);
  const destination = graph.subgroups.find(row => row.id === subgroupId && !row.archived);
  if (!source || !destination || !graph.groups.some(row => row.id === destination.groupId && !row.archived)) fail("CATALOG_DESTINATION_UNAVAILABLE");
  if (graph.memberships.some(row => row.id !== id && row.itemId === source!.itemId && row.subgroupId === subgroupId)) fail("CATALOG_ALREADY_LINKED_USE_EXISTING");
  if (beforeId === id) return graph;
  const target = ordered(graph.memberships.filter(row => row.id !== id && row.subgroupId === subgroupId));
  const index = beforeId === null ? target.length : target.findIndex(row => row.id === beforeId);
  if (index < 0) fail("CATALOG_DESTINATION_CHANGED");
  target.splice(index, 0, { ...source!, subgroupId });
  const targetById = new Map(target.map((row, order) => [row.id, { ...row, order }]));
  return { ...graph, memberships: graph.memberships.map(row => targetById.get(row.id) ?? row) };
}

export function assertCatalogRevision(graph: CatalogStructure, expected: number): void {
  if (graph.revision !== expected) fail("CATALOG_STRUCTURE_STALE");
}

export function renameCatalogContainer(graph: CatalogStructure, kind: "group" | "subgroup", id: string, value: string): CatalogStructure {
  const checked = name.parse(value), key = kind === "group" ? "groups" : "subgroups";
  if (!graph[key].some(row => row.id === id)) fail("CATALOG_NODE_MISSING");
  return { ...graph, [key]: graph[key].map(row => row.id === id ? { ...row, name: checked } : row) };
}

export function reorderCatalogGroup(graph: CatalogStructure, id: string, beforeId: string | null): CatalogStructure {
  const current = graph.groups.find(group => group.id === id && !group.archived);
  if (!current) fail("CATALOG_GROUP_UNAVAILABLE");
  if (beforeId === id) return graph;
  const rows = ordered(graph.groups.filter(group => group.id !== id));
  const index = beforeId === null ? rows.length : rows.findIndex(group => group.id === beforeId);
  if (index < 0) fail("CATALOG_DESTINATION_CHANGED");
  rows.splice(index, 0, current!);
  const next = new Map(rows.map((group, order) => [group.id, { ...group, order }]));
  return { ...graph, groups: graph.groups.map(group => next.get(group.id)!) };
}

export function moveCatalogSubgroup(graph: CatalogStructure, id: string, groupId: string, beforeId: string | null): CatalogStructure {
  const source = graph.subgroups.find(row => row.id === id && !row.archived);
  if (!source || !graph.groups.some(group => group.id === groupId && !group.archived)) fail("CATALOG_DESTINATION_UNAVAILABLE");
  if (beforeId === id) return graph;
  const rows = ordered(graph.subgroups.filter(row => row.id !== id && row.groupId === groupId));
  const index = beforeId === null ? rows.length : rows.findIndex(row => row.id === beforeId);
  if (index < 0) fail("CATALOG_DESTINATION_CHANGED");
  rows.splice(index, 0, { ...source!, groupId });
  const next = new Map(rows.map((row, order) => [row.id, { ...row, order }]));
  return { ...graph, subgroups: graph.subgroups.map(row => next.get(row.id) ?? row) };
}

/** Shared items are deduplicated by identity. The caller must choose an offer if a path is ambiguous. */
export function resolveCatalogOfferSelection(graph: CatalogStructure, ids: readonly string[]) {
  if (!ids.length || new Set(ids).size !== ids.length) fail("CATALOG_SELECTION_INVALID");
  const offers = ids.map(id => catalogRestrictionPath(graph, id));
  if (new Set(offers.map(offer => offer.member.itemId)).size !== offers.length) fail("CATALOG_CHOOSE_ONE_OFFER_PER_ITEM");
  return offers;
}
