import { z } from "zod";
import { catalogRestrictionPath, catalogStructureSchema, catalogStructureScopeSchema,
  type CatalogItemIdentity, type CatalogStructure, type CatalogStructureScope } from "./catalog-structure";
import { goVisualQuoteIntent, goVisualQuoteIntentSchema, validateGoVisualDocument,
  type GoVisualDocument } from "./go-visual";

const id = z.string().min(1).max(1024).refine(value => value.trim() === value
  && !/[\u0000-\u001f]/.test(value) && !["__proto__", "prototype", "constructor"].includes(value));
const amount = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const timestamp = z.string().datetime({ offset: true });
const token = z.string().regex(/^[a-f0-9]{32}$/);
const offerIds = z.array(id).min(1).max(20000).refine(values => new Set(values).size === values.length);

/** A target is a separate canonical quote input, even when its offers match another target. */
export const goVisualCanonicalTargetRequestSchema = z.object({
  version: z.literal(1), requestId: id, scope: catalogStructureScopeSchema,
  documentId: id, documentRevision: amount, catalogRevision: amount, catalogToken: token,
  zoneId: id, resourceId: id.optional(), offerMembershipIds: offerIds, quantity: z.literal(1),
}).strict();
export type GoVisualCanonicalTargetRequest = z.infer<typeof goVisualCanonicalTargetRequestSchema>;

/** The trusted adapter maps its existing canonical quote, including automatic associations.
 * These are confirmed minor-unit amounts, never prices derived from visual/client fields. */
export const goVisualCanonicalTargetQuoteSchema = z.object({
  status: z.literal("confirmed"), request: goVisualCanonicalTargetRequestSchema,
  quoteId: id, quotedAt: timestamp, expiresAt: timestamp,
  currency: z.string().regex(/^[A-Z]{3}$/), minorUnitExponent: z.number().int().min(0).max(6),
  totalAmountMinor: amount, durationMinutes: amount.nullable(),
  lines: z.array(z.object({
    itemId: id, offerMembershipId: id.optional(), quantity: z.number().int().positive().max(1000000),
    unitAmountMinor: amount, lineAmountMinor: amount, priceStatus: z.literal("confirmed"),
  }).strict()).min(1).max(20000),
}).strict();
export type GoVisualCanonicalTargetQuote = z.infer<typeof goVisualCanonicalTargetQuoteSchema>;

export const goVisualQuoteSnapshotSchema = z.object({
  version: z.literal(1), kind: z.literal("go-visual-quote"), quoteOnly: z.literal(true),
  requestId: id, scope: catalogStructureScopeSchema, documentId: id,
  documentRevision: amount, catalogRevision: amount, catalogToken: token,
  quotedAt: timestamp, expiresAt: timestamp, currency: z.string().regex(/^[A-Z]{3}$/),
  minorUnitExponent: z.number().int().min(0).max(6), totalAmountMinor: amount,
  targets: z.array(goVisualCanonicalTargetQuoteSchema).min(1).max(10000),
}).strict();
export type GoVisualQuoteSnapshot = GoVisualDeepReadonly<z.infer<typeof goVisualQuoteSnapshotSchema>>;
export type GoVisualDeepReadonly<T> = T extends object ? { readonly [K in keyof T]: GoVisualDeepReadonly<T[K]> } : T;

export const GO_VISUAL_QUOTE_ERROR_CODES = [
  "VISUAL_QUOTE_SCOPE_UNSUPPORTED", "VISUAL_QUOTE_INTENT_MISMATCH", "VISUAL_QUOTE_CONTEXT_CHANGED",
  "VISUAL_CANONICAL_QUOTE_FAILED", "VISUAL_CANONICAL_QUOTE_INVALID", "VISUAL_CANONICAL_QUOTE_MISMATCH",
  "VISUAL_CANONICAL_QUOTE_EXPIRED", "VISUAL_CANONICAL_QUOTE_LINES_INVALID", "VISUAL_QUOTE_CURRENCY_MISMATCH",
  "VISUAL_QUOTE_AMOUNT_OVERFLOW", "VISUAL_QUOTE_CLOCK_INVALID",
] as const;
export type GoVisualQuoteErrorCode = typeof GO_VISUAL_QUOTE_ERROR_CODES[number];
export class GoVisualQuoteError extends Error {
  constructor(readonly code: GoVisualQuoteErrorCode) { super(code); this.name = "GoVisualQuoteError"; }
}
function fail(code: GoVisualQuoteErrorCode): never { throw new GoVisualQuoteError(code); }
const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
function freeze<T>(value: T): GoVisualDeepReadonly<T> {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value as GoVisualDeepReadonly<T>;
}
function add(left: number, right: number) {
  const result = left + right;
  if (!Number.isSafeInteger(result)) fail("VISUAL_QUOTE_AMOUNT_OVERFLOW");
  return result;
}

/** All context is resolved by an authorized server repository, never request JSON.
 * Owner documents remain planning-only. catalogToken must cover canonical price/item freshness.
 * The callback is a trusted server dependency; schemas do not prove a remote server response.
 * This operation performs no HTTP, persistence, payment, booking or availability allocation. */
export type GoVisualQuoteContext = {
  scope: CatalogStructureScope; document: GoVisualDocument; catalog: CatalogStructure;
  items: readonly CatalogItemIdentity[]; resources: ReadonlySet<string>; catalogToken: string;
  now?: () => number; concurrency?: number;
};
export type GoVisualCanonicalTargetResolver =
  (request: GoVisualDeepReadonly<GoVisualCanonicalTargetRequest>) => Promise<unknown>;

/** Resolve all destinations atomically as one quote-only snapshot. Per-target durations are
 * preserved; scheduling determines whether services are sequential or simultaneous elsewhere. */
export async function resolveGoVisualQuote(input: unknown, requestId: string, context: GoVisualQuoteContext,
  resolveCanonicalTarget: GoVisualCanonicalTargetResolver): Promise<GoVisualQuoteSnapshot> {
  const intent = goVisualQuoteIntentSchema.parse(input);
  const catalog = catalogStructureSchema.parse(context.catalog);
  const doc = validateGoVisualDocument(context.document, context.scope, catalog, context.items, context.resources);
  if (doc.scope.kind !== "business") fail("VISUAL_QUOTE_SCOPE_UNSUPPORTED");
  const catalogToken = token.parse(context.catalogToken), operationId = id.parse(requestId);
  const concurrency = z.number().int().min(1).max(8).parse(context.concurrency ?? 4);
  const expected = goVisualQuoteIntent(doc, { documentId: intent.documentId, revision: intent.documentRevision,
    zones: intent.targets }, catalog);
  if (!same(intent, expected)) fail("VISUAL_QUOTE_INTENT_MISMATCH");
  const signature = () => JSON.stringify({ scope: context.scope, document: context.document,
    catalog: context.catalog, items: context.items, resources: [...context.resources].sort(), catalogToken: context.catalogToken });
  const initialSignature = signature();
  const now = () => {
    const value = (context.now ?? Date.now)();
    if (!Number.isSafeInteger(value) || value < 0) fail("VISUAL_QUOTE_CLOCK_INVALID");
    return value;
  };
  const fresh = (quote: GoVisualCanonicalTargetQuote, current: number) => {
    const quoted = Date.parse(quote.quotedAt), expires = Date.parse(quote.expiresAt);
    if (quoted > current || expires <= current || expires <= quoted) fail("VISUAL_CANONICAL_QUOTE_EXPIRED");
  };
  now();
  const itemById = new Map(context.items.map(item => [item.id, { ...item }]));
  const requests = intent.targets.filter(target => target.offerMembershipIds.length).map(target => {
    const zone = doc.zones.find(zone => zone.id === target.zoneId)!;
    return freeze(goVisualCanonicalTargetRequestSchema.parse({ version: 1, requestId: operationId, scope: doc.scope,
      documentId: doc.id, documentRevision: doc.revision, catalogRevision: doc.catalogRevision, catalogToken,
      zoneId: zone.id, ...(zone.resourceId ? { resourceId: zone.resourceId } : {}),
      offerMembershipIds: target.offerMembershipIds, quantity: 1 }));
  });
  const quotes: GoVisualCanonicalTargetQuote[] = new Array(requests.length);
  let cursor = 0, failure: unknown;
  const worker = async () => {
    while (failure === undefined && cursor < requests.length) {
      const index = cursor++, request = requests[index];
      try {
        let response: unknown;
        try { response = await resolveCanonicalTarget(request); }
        catch { fail("VISUAL_CANONICAL_QUOTE_FAILED"); }
        const parsed = goVisualCanonicalTargetQuoteSchema.safeParse(response);
        if (!parsed.success) fail("VISUAL_CANONICAL_QUOTE_INVALID");
        const quote = parsed.data;
        if (!same(quote.request, request)) fail("VISUAL_CANONICAL_QUOTE_MISMATCH");
        fresh(quote, now());
        const seen = new Set<string>();
        const selected = new Map(request.offerMembershipIds.map(offer => {
          const path = catalogRestrictionPath(catalog, offer); return [path.member.itemId, offer];
        }));
        let total = 0;
        for (const line of quote.lines) {
          const item = itemById.get(line.itemId);
          if (!item || seen.has(line.itemId) || selected.has(line.itemId) && line.quantity !== request.quantity)
            fail("VISUAL_CANONICAL_QUOTE_LINES_INVALID");
          seen.add(line.itemId);
          if (!item.currency || item.currency !== quote.currency) fail("VISUAL_QUOTE_CURRENCY_MISMATCH");
          if (line.offerMembershipId) {
            const path = catalogRestrictionPath(catalog, line.offerMembershipId);
            if (path.member.itemId !== line.itemId || selected.has(line.itemId)
              && selected.get(line.itemId) !== line.offerMembershipId) fail("VISUAL_CANONICAL_QUOTE_LINES_INVALID");
          }
          total = add(total, line.lineAmountMinor);
        }
        if ([...selected.keys()].some(itemId => !seen.has(itemId)) || total !== quote.totalAmountMinor)
          fail("VISUAL_CANONICAL_QUOTE_LINES_INVALID");
        quotes[index] = quote;
      } catch (error) { if (failure === undefined) failure = error; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, requests.length) }, worker));
  if (failure !== undefined) throw failure;
  if (signature() !== initialSignature) fail("VISUAL_QUOTE_CONTEXT_CHANGED");
  const current = now(), first = quotes[0];
  let total = 0;
  for (const quote of quotes) {
    fresh(quote, current);
    if (quote.currency !== first.currency || quote.minorUnitExponent !== first.minorUnitExponent)
      fail("VISUAL_QUOTE_CURRENCY_MISMATCH");
    total = add(total, quote.totalAmountMinor);
  }
  // parse creates independent objects before freezing; callback/repository objects stay editable.
  return freeze(goVisualQuoteSnapshotSchema.parse({ version: 1, kind: "go-visual-quote", quoteOnly: true,
    requestId: operationId, scope: doc.scope, documentId: doc.id, documentRevision: doc.revision,
    catalogRevision: doc.catalogRevision, catalogToken, quotedAt: new Date(current).toISOString(),
    expiresAt: quotes.reduce((earliest, quote) => Date.parse(quote.expiresAt) < Date.parse(earliest) ? quote.expiresAt : earliest, first.expiresAt),
    currency: first.currency, minorUnitExponent: first.minorUnitExponent, totalAmountMinor: total, targets: quotes }));
}
