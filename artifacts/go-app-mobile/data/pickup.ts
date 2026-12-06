import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabaseApiRequest } from "./booking";
import { readAuthSession } from "@/lib/authSession";
import type { CatalogQuote } from "./catalogAssociations";
import type {
  PickupBusiness,
  PickupCapabilities,
  PickupConfig,
  PickupDraft,
  PickupOrder,
  PickupCommand,
} from "@workspace/api-zod";
export type PickupUsual = {
  id: string;
  customerId: string;
  title: string;
  draft: PickupDraft;
};
export type PickupSnapshot = {
  businesses: PickupBusiness[];
  orders: PickupOrder[];
  usuals: PickupUsual[];
};
export type PickupCreate = {
  type: "create";
  requestId: string;
  orderId: string;
  draft: PickupDraft;
  confirmed: true;
};
export type PickupDraftEnvelope = {
  version: 1;
  draft: PickupDraft;
  pending: PickupCreate | null;
  fields?: { day: string; from: string; to: string; budget: string };
};
/** A view filter, never authorization. The common API must still enforce scope. */
export function scopePickupSnapshot(snapshot: PickupSnapshot, businessId?: string): PickupSnapshot {
  if (!businessId) return snapshot;
  return {
    businesses: snapshot.businesses.filter(b => b.id === businessId && b.config.businessId === b.id && b.config.branchId === b.branchId),
    orders: snapshot.orders.filter(o => o.businessId === businessId),
    usuals: snapshot.usuals.filter(u => u.draft?.businessId === businessId),
  };
}
export const newPickupId = () =>
  "pickup-" +
  Date.now().toString(36) +
  "-" +
  Math.random().toString(36).slice(2, 12);
export interface PickupClient {
  capabilities(): Promise<PickupCapabilities>;
  read(): Promise<PickupSnapshot>;
  send(operation: PickupCreate): Promise<PickupOrder>;
  action(
    order: PickupOrder,
    command: PickupCommand,
    requestId: string,
  ): Promise<PickupOrder>;
  config(value: PickupConfig, requestId: string): Promise<PickupConfig>;
  quote?(businessId: string, line: PickupDraft["lines"][number], startsAt?: string): Promise<CatalogQuote>;
  usual(
    order: PickupOrder,
    title: string,
    id: string,
    requestId: string,
  ): Promise<PickupUsual>;
}
export function pickupClient(userId: string): PickupClient {
  const request = <T>(path: string, init: RequestInit = {}) =>
    supabaseApiRequest<T>("/supabase/pickup" + path, init, true, userId);
  const post = <T>(body: unknown) =>
    request<T>("", { method: "POST", body: JSON.stringify(body) });
  return {
    capabilities: () => request("/capabilities"),
    read: () => request(""),
    quote: (businessId,line,startsAt) => request("/quote", {method:"POST",body:JSON.stringify({businessId,line,startsAt})}),
    send: post,
    action: (order, command, requestId) =>
      post({
        type: "action",
        requestId,
        orderId: order.id,
        expectedRevision: order.revision,
        command,
      }),
    config: (config, requestId) =>
      post({
        type: "config",
        requestId,
        expectedRevision: config.revision,
        config,
      }),
    usual: (order, title, id, requestId) =>
      post({ type: "usual", requestId, id, title, orderId: order.id }),
  };
}
/** Local drafts are labelled as drafts, not central orders or a synchronisation fallback.
 * Persist the exact attempted operation BEFORE sending; after a lost response retries reuse its key and terms.
 */
export function pickupDraftStore(
  userId: string,
  businessId: string,
  branchId: string,
  storage = AsyncStorage,
) {
  const key =
    "go_pickup_draft_v1:" + userId + ":" + businessId + ":" + branchId;
  let queue = Promise.resolve();
  const assertSession = async () => {
    if ((await readAuthSession())?.user.id !== userId)
      throw Error("La sesión ha cambiado. Vuelve a abrir el encargo.");
  };
  return {
    async load(): Promise<PickupDraftEnvelope | null> {
      await queue;
      await assertSession();
      const raw = await storage.getItem(key);
      if (!raw) return null;
      const envelope = JSON.parse(raw) as PickupDraftEnvelope;
      if (
        envelope.version !== 1 ||
        envelope.draft?.businessId !== businessId ||
        envelope.draft?.branchId !== branchId
      )
        throw Error("No se pudo recuperar el borrador de este comercio.");
      return envelope;
    },
    save(envelope: PickupDraftEnvelope) {
      const operation = queue.then(async () => {
        await assertSession();
        await storage.setItem(key, JSON.stringify(envelope));
      });
      queue = operation.catch(() => {});
      return operation;
    },
  };
}

export function pickupErrorMessage(
  value: unknown,
  fallback = "No se pudo completar la acción. Reintenta.",
): string {
  const message =
    value && typeof value === "object" && "message" in value
      ? value.message
      : null;
  return typeof message === "string" &&
    message.length > 0 &&
    message.length <= 400
    ? message
    : fallback;
}
