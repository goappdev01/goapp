import type { PrintOrder, PrintStatus } from "./types";

export type StaffDraft = {
  price: string;
  proposed: string;
  reason: string;
  slot: string;
  drawer: string;
};
export type StaffDrafts = Record<string, StaffDraft>;
export const emptyStaffDraft = (): StaffDraft => ({
  price: "",
  proposed: "",
  reason: "",
  slot: "",
  drawer: "",
});

// A draft belongs to an order, not to the currently visible orbital depth.
export function updateStaffDraft(
  drafts: StaffDrafts,
  orderId: string,
  patch: Partial<StaffDraft>,
): StaffDrafts {
  return {
    ...drafts,
    [orderId]: { ...(drafts[orderId] ?? emptyStaffDraft()), ...patch },
  };
}

// These groups only select a view. Authorised operations always come from the API.
export function staffQueueOrders<
  T extends Pick<PrintOrder, "status" | "quote_status"> & {
    fulfilment_mode?: string;
    execution_state?: string | null;
  },
>(queue: T[], view: string): T[] {
  const groups: Record<string, PrintStatus[]> = {
    orders_pending: ["recibido", "pendiente_revision"],
    orders_accepted: ["aceptado"],
    production_accepted: ["aceptado"],
    production_working: ["en_produccion"],
    collections_ready: ["preparado"],
    collections_delivered: ["entregado"],
    orders_closed: ["entregado", "rechazado", "cancelado"],
  };
  const immediateMatches = (order: T) => {
    const state = order.execution_state ?? "submitted";
    if (view === "orders_closed") return state === "completed";
    if (view === "orders_pending")
      return ["submitted", "pending", "error", "uncertain"].includes(state);
    if (view === "production_working")
      return ["enqueued", "processing"].includes(state);
    if (["orders_accepted", "production_accepted"].includes(view))
      return state === "pending";
    if (
      ["orders_quotes", "collections_ready", "collections_delivered"].includes(
        view,
      )
    )
      return false;
    return true;
  };
  const immediate = queue.filter(
    (o) => o.fulfilment_mode === "immediate" && immediateMatches(o),
  );
  const collection = queue.filter((o) => o.fulfilment_mode !== "immediate");
  if (view === "orders_quotes")
    return collection.filter(
      (order) =>
        order.status === "propuesta_alternativa" ||
        (["recibido", "pendiente_revision"].includes(order.status) &&
          order.quote_status === "quoted"),
    );
  return groups[view]
    ? [
        ...immediate,
        ...collection.filter((order) => groups[view].includes(order.status)),
      ]
    : queue;
}
