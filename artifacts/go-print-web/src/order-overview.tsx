import type { Lang, TrackingOrder } from "./types";
import { dateLabel, statusLabel } from "./i18n";
import { jobStateLabel, type ImmediateView } from "./immediate";

export type OrderOverview = {
  id: string;
  order: TrackingOrder & { created_at?: string };
  title?: string;
  execution_state?: string | null;
  immediate?: ImmediateView | null;
  observed_at?: number;
  price?: string;
};
export const isClosedOrder = (order: Pick<TrackingOrder, "status">) =>
  ["entregado", "rechazado", "cancelado"].includes(order.status);

export function isCollectionOrder(order: TrackingOrder) {
  // Stage 2 tracking responses predate fulfilment_mode. Their requested date
  // identifies the existing collection circuit; never infer future delivery.
  return order.fulfilment_mode === "collection" ||
    (order.fulfilment_mode === undefined && Boolean(order.requested_deadline_at));
}
export function needsCollection(order: TrackingOrder) {
  return isCollectionOrder(order) && !isClosedOrder(order);
}

export function clientOrbitIds(documents: number, orders: TrackingOrder[]) {
  return [
    "documents",
    ...(documents ? ["options", "copies"] : []),
    ...(orders.some(needsCollection) ? ["deadline"] : []),
    ...(documents ? ["review"] : []),
    ...(orders.length ? ["tracking"] : []),
  ];
}

export function orderState(item: OrderOverview, lang: Lang) {
  const es = lang === "es", order = item.order;
  if (["cancelado", "rechazado"].includes(order.status))
    return { group: "cancelled", tone: "cancelled", label: statusLabel(order.status, lang), history: true };
  if (order.status === "entregado")
    return { group: "finished", tone: "finished", label: statusLabel(order.status, lang), history: true };
  if (order.fulfilment_mode === "immediate") {
    const jobs = item.immediate?.jobs ?? [];
    const state = item.execution_state ??
      (["error", "uncertain", "processing", "enqueued", "pending"].find(s => jobs.some(j => j.state === s)) ??
        (jobs.length && jobs.every(j => j.state === "completed") ? "completed" : "submitted"));
    if (state === "completed") return { group: "finished", tone: "finished", label: jobStateLabel(state, lang), history: true };
    if (["error", "uncertain"].includes(state)) return { group: "pending", tone: "attention", label: jobStateLabel(state, lang), history: false };
    if (["enqueued", "processing"].includes(state)) return { group: "preparing", tone: "preparing", label: jobStateLabel(state, lang), history: false };
    return { group: "pending", tone: "pending", label: es ? "Pendiente" : "Pending", history: false };
  }
  if (order.status === "preparado") return { group: "ready", tone: "ready", label: es ? "Preparado para recoger" : "Ready for collection", history: false };
  if (order.status === "en_produccion") return { group: "preparing", tone: "preparing", label: statusLabel(order.status, lang), history: false };
  return { group: "pending", tone: "pending", label: statusLabel(order.status, lang), history: false };
}

function orderTime(item: OrderOverview) {
  // Only actual server dates or the time this browser received the order are used.
  const value = item.order.created_at ?? item.order.confirmed_deadline_at ?? item.order.requested_deadline_at;
  return value ? Date.parse(value) || 0 : item.observed_at ?? 0;
}
export function orderedOverview<T extends OrderOverview>(items: T[], lang: Lang): T[] {
  return [...items].sort((a, b) =>
    Number(orderState(a, lang).history) - Number(orderState(b, lang).history) ||
    orderTime(b) - orderTime(a) || a.id.localeCompare(b.id));
}
export function orderDescription(item: OrderOverview, lang: Lang, timezone: string) {
  const es = lang === "es";
  return [item.title, item.order.fulfilment_mode === "immediate" ? (es ? "Imprimir ahora" : "Print now") : (es ? "Recogida en establecimiento" : "Collection at shop"),
    orderState(item, lang).label,
    item.order.created_at ? dateLabel(item.order.created_at, lang, timezone) : "",
    item.order.confirmed_deadline_at ? dateLabel(item.order.confirmed_deadline_at, lang, timezone) : "",
    item.order.requested_deadline_at ? dateLabel(item.order.requested_deadline_at, lang, timezone) : ""].filter(Boolean).join(" ");
}

export function OrderCards({ items, lang, timezone, shop, onOpen, busy = false, staff = false }: {
  items: OrderOverview[]; lang: Lang; timezone: string; shop: string;
  onOpen(id: string): void; busy?: boolean; staff?: boolean;
}) {
  if (!items.length) return null;
  const es = lang === "es", sorted = orderedOverview(items, lang);
  const groups = staff ? ["pending", "preparing", "ready", "finished", "cancelled"] : ["active", "history"];
  const labels: Record<string, string> = {
    active: es ? "Activos" : "Active", history: es ? "Historial" : "History",
    pending: es ? "Pendientes" : "Pending", preparing: es ? "En preparación" : "Preparing",
    ready: es ? "Preparados · pendientes de recogida" : "Ready · awaiting collection",
    finished: es ? "Finalizados" : "Finished", cancelled: es ? "Cancelados y rechazados" : "Cancelled and declined",
  };
  return <div className="order-overview">
    {groups.map(group => {
      const orders = sorted.filter(item => {
        const state = orderState(item, lang);
        return staff ? state.group === group : state.history === (group === "history");
      });
      if (!orders.length) return null;
      return <section key={group} className="order-overview-group" aria-label={labels[group]}>
        <h2>{labels[group]}</h2>
        {orders.map(item => {
          const order = item.order, state = orderState(item, lang);
          return <button type="button" className={`order-overview-card state-${state.tone}`} key={item.id}
            onClick={() => onOpen(item.id)} disabled={busy}>
            <strong>{item.title || (es ? "Pedido" : "Order")}</strong>
            <span className={`order-state state-${state.tone}`}>{state.label}</span>
            <span>{shop}</span>
            <span>{order.fulfilment_mode === "immediate" ? (es ? "Imprimir ahora · en establecimiento" : "Print now · at shop") : (es ? "Recogida en establecimiento" : "Collection at shop")}</span>
            {order.created_at && <span>{dateLabel(order.created_at, lang, timezone)}</span>}
            {isCollectionOrder(order) && <>
              {order.requested_deadline_at && <span>{es ? "Solicitado" : "Requested"}: {dateLabel(order.requested_deadline_at, lang, timezone)}</span>}
              <span>{order.confirmed_deadline_at
                ? `${es ? "Confirmado" : "Confirmed"}: ${dateLabel(order.confirmed_deadline_at, lang, timezone)}`
                : (es ? "Horario pendiente de confirmar" : "Time awaiting confirmation")}</span>
            </>}
            <span className="order-open">{es ? "Ver pedido" : "View order"} →</span>
            {item.price && <strong>{item.price}</strong>}
          </button>;
        })}
      </section>;
    })}
  </div>;
}
