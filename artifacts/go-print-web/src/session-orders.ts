import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import { ApiError, orderPath, parsePrivateLink, privateHeaders, request } from "./api";
import { immediatePath, type ImmediateView } from "./immediate";
import type { Document, PrivateAccess, TrackingOrder } from "./types";

export type KnownClientOrder = {
  label?: string; access: PrivateAccess; order: TrackingOrder;
  documents: Document[]; immediate: ImmediateView | null; observed_at?: number;
};
const cacheLifetime = 24 * 60 * 60 * 1000;
const cacheKey = (slug: string, business: string) => `go-print:guest-tab:${slug}:${business}`;
type StorageAccess = Pick<Storage, "getItem" | "setItem" | "removeItem">;
export function cachedOrderAccesses(storage: StorageAccess, slug: string, business: string, now = Date.now()): PrivateAccess[] {
  try {
    const rows: unknown = JSON.parse(storage.getItem(cacheKey(slug, business)) ?? "[]");
    if (!Array.isArray(rows)) return [];
    return rows.slice(0, 20).flatMap(row => {
      if (!row || typeof row.saved_at !== "number" || row.saved_at > now || now - row.saved_at >= cacheLifetime || typeof row.fragment !== "string") return [];
      try {
        const access = parsePrivateLink(row.fragment);
        return access && access.business === business ? [access] : [];
      } catch { return []; }
    });
  } catch { return []; }
}
export function cacheOrderAccesses(storage: StorageAccess, slug: string, business: string, records: Pick<KnownClientOrder, "access">[], now = Date.now()) {
  try {
    const previous = new Map(cachedOrderAccessesWithDates(storage, slug, business));
    const seen = new Set<string>();
    const unique = records.filter(r => {
      if (r.access.business !== business || seen.has(r.access.order)) return false;
      seen.add(r.access.order); return true;
    });
    const rows = unique.slice(0, 20).map(r => ({
      saved_at: previous.get(r.access.order) ?? now,
      fragment: new URLSearchParams({ business: r.access.business, order: r.access.order,
        ...(r.access.token?{token:r.access.token}:{account:"1"}), lang: r.access.lang,
        ...(r.access.control ? { control: r.access.control } : {}),
        ...(r.access.pickup ? { pickup: r.access.pickup } : {}),
      }).toString(),
    }));
    if (rows.length) storage.setItem(cacheKey(slug, business), JSON.stringify(rows));
    else storage.removeItem(cacheKey(slug, business));
  } catch { /* Private browsing can deny storage. In-memory access still works. */ }
}
function cachedOrderAccessesWithDates(storage: StorageAccess, slug: string, business: string): [string, number][] {
  try {
    const rows = JSON.parse(storage.getItem(cacheKey(slug, business)) ?? "[]");
    return Array.isArray(rows) ? rows.flatMap(r => {
      try { const a = parsePrivateLink(r.fragment); return a?.business === business && Number.isFinite(r.saved_at) ? [[a.order, r.saved_at] as [string, number]] : []; }
      catch { return []; }
    }) : [];
  } catch { return []; }
}
export function deniedOrderAccess(error: unknown) {
  return error instanceof ApiError && [401, 403, 404, 410].includes(error.status);
}
export function mergeKnownOrders(current: KnownClientOrder[], record: KnownClientOrder) {
  const existing = current.find(r => r.access.business === record.access.business && r.access.order === record.access.order);
  if (existing && existing.order.version > record.order.version) return current;
  return [{ ...record, observed_at: existing?.observed_at ?? record.observed_at ?? Date.now() },
    ...current.filter(r => r.access.order !== record.access.order || r.access.business !== record.access.business)];
}
export function retainOrderDates(order: TrackingOrder, source?: TrackingOrder) {
  return { ...order,
    ...(source?.created_at && Number.isFinite(Date.parse(source.created_at)) ? { created_at: source.created_at } : {}),
    ...(source?.updated_at && Number.isFinite(Date.parse(source.updated_at)) ? { updated_at: source.updated_at } : {}),
  };
}
export async function verifySessionOrder(access: PrivateAccess, business: string, send = request): Promise<KnownClientOrder> {
  if (access.business !== business) throw new ApiError("PRINT_ACCESS_DENIED", 403);
  const result = await send<{ order: TrackingOrder; documents: Document[] }>(orderPath(access), { headers: privateHeaders(access) });
  if (result.order.id !== access.order) throw new ApiError("PRINT_ACCESS_DENIED", 403);
  const immediate = result.order.fulfilment_mode === "immediate"
    ? await send<ImmediateView>(immediatePath(access), { headers: privateHeaders(access) }) : null;
  if (immediate && immediate.order.id !== access.order) throw new ApiError("PRINT_ACCESS_DENIED", 403);
  return { access, ...result, order: retainOrderDates(result.order, immediate?.order), immediate, label: result.documents.map(d => d.original_name).join(", ") };
}

// This is a per-tab guest access wallet, not an account's document library.
// Persist grants only; fetch all order metadata again under server authorisation.
export function useSessionOrders(slug: string, business: string | undefined, active: boolean) {
  const [orders, setOrders] = useState<KnownClientOrder[]>([]), records = useRef(orders), epoch = useRef(0);
  const [reset, setReset] = useState(0);
  const publish = useCallback((change: SetStateAction<KnownClientOrder[]>, retainAccesses: PrivateAccess[] = []) => {
    const raw = typeof change === "function" ? change(records.current) : change;
    const next = raw.map(r => ({ ...r, observed_at: r.observed_at ?? records.current.find(previous => previous.access.business === r.access.business && previous.access.order === r.access.order)?.observed_at ?? Date.now() }));
    records.current = next;
    setOrders(next);
    if (business) try { cacheOrderAccesses(sessionStorage, slug, business, [...next, ...retainAccesses.map(access => ({ access }))]); } catch { /* unavailable */ }
  }, [slug, business]);
  const clear = useCallback(() => { epoch.current++; publish([]); setReset(n => n + 1); }, [publish]);
  useEffect(() => {
    if (!active || !business) return;
    let alive = true, running = false;
    const generation = ++epoch.current;
    let cached: PrivateAccess[] = [];
    try { cached = cachedOrderAccesses(sessionStorage, slug, business); } catch { /* unavailable */ }
    async function verify() {
      if (!alive || running || generation !== epoch.current) return;
      running = true;
      const grants = new Map([...cached, ...records.current.map(r => r.access)]
        .filter(a => a.business === business).map(a => [a.order, a]));
      const checks = await Promise.allSettled([...grants.values()].map(a => verifySessionOrder(a, business!)));
      running = false;
      if (!alive || generation !== epoch.current) return;
      let next = records.current.filter(r => r.access.business === business);
      const denied = new Set<string>();
      checks.forEach((result, index) => {
        if (result.status === "fulfilled") next = mergeKnownOrders(next, result.value);
        else if (deniedOrderAccess(result.reason)) denied.add([...grants.keys()][index]);
      });
      next = next.filter(r => !denied.has(r.access.order));
      cached = [...grants.values()].filter(a => !denied.has(a.order));
      // A transient offline error must not erase an otherwise valid saved
      // access. It still cannot populate the UI until the server authorises it.
      publish(next, cached);
    }
    void verify();
    const onFocus = () => { if (document.visibilityState === "visible") void verify(); };
    const timer = setInterval(onFocus, 30000);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => { alive = false; clearInterval(timer); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [slug, business, active, publish, reset]);
  useEffect(() => {
    window.addEventListener("go-print-session-cleared", clear);
    return () => window.removeEventListener("go-print-session-cleared", clear);
  }, [clear]);
  return { orders, setOrders: publish, clear };
}
