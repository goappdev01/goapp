import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { QrCode, QrLauncher, QrAccessControl } from "./qr";
import {InternalPreviewLauncher} from './internal-preview';
import {OrderAcceptanceSummary} from "./review-flow";
import { resolvePrintQr,shopQrLink,type PrintQrReference } from "./qr-links";
import { OrderCards, orderDescription } from "./order-overview";
import { decimalToPrintMinor } from "@workspace/api-zod/go-print";
import { ApiError, businessPath, copyText, json, request } from "./api";
import { Documents } from "./public";
import { ErrorNotice } from "./shared";
import { dateLabel, money, statusLabel, words } from "./i18n";
import { OrbitalShell } from "./orbital";
import { jobStateLabel } from "./immediate";
import {
  OperationsWorkspace,
  DispatchWorkspace,
  useOperationsEditor,
} from "./operations-workspace";
import { staffOrbitTree, useOrbitalNavigation } from "./orbit-model";
import {
  OrderPricingSummary,
  TariffsWorkspace,
  useTariffEditor,
  type OrderPricing,
} from "./tariffs";
import {
  emptyStaffDraft,
  staffQueueOrders,
  updateStaffDraft,
  type StaffDraft,
  type StaffDrafts,
} from "./staff-state";
import type {
  Catalog,
  Configuration,
  Detail,
  Document,
  Lang,
  PrintOrder,
  PrintStatus,
} from "./types";

type StaffSession = { access_token: string; refresh_token: string };

// One coordinator per mounted panel. Refresh-token rotation is shared across
// simultaneous queue/configuration requests and never revives a signed-out session.
export function createStaffRequestCoordinator(access: {
  current(): StaffSession | null;
  publish(session: StaffSession | null): void;
  expired(): void;
  refreshPath?: string;
}) {
  type Renewal = { promise: Promise<StaffSession>; session?: StaffSession };
  const renewals = new WeakMap<StaffSession, Renewal>();
  function latest(source: StaffSession): StaffSession {
    let current = source;
    const visited = new Set<StaffSession>();
    while (!visited.has(current)) {
      visited.add(current);
      const next = renewals.get(current)?.session;
      if (!next || next === current) break;
      current = next;
    }
    return current;
  }
  return async function authorisedRequest<T>(
    path: string,
    options: RequestInit = {},
    supplied = access.current(),
  ): Promise<T> {
    if (!supplied) throw new ApiError("PRINT_AUTH_REQUIRED", 401);
    const source = latest(supplied),
      provisional = access.current() === null;
    const requestedToken = source.access_token;
    const isCurrent = () => access.current() === latest(source);
    const assertCurrent = () => {
      if (!isCurrent() && !(provisional && access.current() === null))
        throw new ApiError("PRINT_AUTH_REQUIRED", 401);
    };
    const send = (session: StaffSession) =>
      request<T>(path, {
        ...options,
        headers: {
          ...options.headers,
          Authorization: `Bearer ${session.access_token}`,
        },
      });
    assertCurrent();
    try {
      const result = await send(source);
      assertCurrent();
      return result;
    } catch (error) {
      assertCurrent();
      if (!(error instanceof ApiError) || error.status !== 401) throw error;
      let refreshed: StaffSession;
      try {
        const newer = latest(source);
        if (newer !== source || source.access_token !== requestedToken)
          refreshed = newer;
        else {
          if (!source.refresh_token) throw error;
          let renewal = renewals.get(source);
          if (!renewal) {
            const pending: Renewal = {
              promise: null as unknown as Promise<StaffSession>,
            };
            renewals.set(source, pending);
            pending.promise = (async () => {
              const replacement = await request<StaffSession>(
                access.refreshPath ?? "/api/supabase/auth/refresh",
                json({ refresh_token: source.refresh_token }),
              );
              if (!replacement.access_token || !replacement.refresh_token)
                throw new ApiError("PRINT_AUTH_REQUIRED", 401);
              assertCurrent();
              if (provisional) {
                // Login has not yet passed this business's permissions. Keep its
                // rotated credentials private until both authorisation reads pass.
                Object.assign(source, replacement);
                pending.session = source;
                // The provisional object will be published by login. A later
                // expiry must start a fresh rotation; late old-token responses
                // are recognised by requestedToken above.
                renewals.delete(source);
              } else {
                pending.session = replacement;
                access.publish(replacement);
              }
              return pending.session;
            })();
            renewal = pending;
          }
          refreshed = await renewal.promise;
        }
        assertCurrent();
      } catch (refreshError) {
        if (!provisional && isCurrent()) {
          access.publish(null);
          access.expired();
        }
        throw refreshError;
      }
      try {
        const result = await send(refreshed);
        assertCurrent();
        return result;
      } catch (retryError) {
        // Business conflicts and permission errors must retain the session/draft.
        // A late failure from an older credential cannot clear a newer session.
        if (
          retryError instanceof ApiError &&
          retryError.status === 401 &&
          !provisional &&
          access.current() === refreshed
        ) {
          access.publish(null);
          access.expired();
        }
        throw retryError;
      }
    }
  };
}

export function StaffPanel({
  slug,
  lang,
  onAuthorisedChange,
  onRegister,
  accountLogin = false,
  incomingQr,
  onQrOpen,
}: {
  slug: string;
  lang: Lang;
  onAuthorisedChange?(authorised: boolean): void;
  onRegister?(): void;
  accountLogin?: boolean;
  incomingQr?:PrintQrReference|null;
  onQrOpen?(reference:PrintQrReference,audience:"client"|"staff"):void;
}) {
  const t = words[lang],
    en = lang === "en";
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [session, setSession] = useState<StaffSession | null>(null);
  useEffect(() => {
    onAuthorisedChange?.(Boolean(session));
  }, [Boolean(session), onAuthorisedChange]);
  const sessionRef = useRef(session),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [queue, setQueue] = useState<
    (Omit<PrintOrder, "customer_id"> & {
      pricing_mode?: "automatic" | "special";
      immediate_total_minor?: number | null;
      execution_state?: string | null;
    })[]
  >([]);
  const [configuration, setConfiguration] = useState<Configuration>({
    slots: [],
    drawers: [],
  });
  const [selected, setSelected] = useState<string | null>(null),
    [detail, setDetail] = useState<Detail | null>(null);
  const [pricing, setPricing] = useState<OrderPricing | null>(null);
  const [drafts, setDrafts] = useState<StaffDrafts>({}),
    [lookup, setLookup] = useState("");
  const [error, setError] = useState<unknown>(null),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const operationInFlight = useRef(false);
  const pendingQr=useRef<PrintQrReference|null>(incomingQr??null);
  const seenIncomingQr=useRef<PrintQrReference|null>(null);
  const tree = useMemo(
    () =>
      staffOrbitTree(
        Boolean(session),
        Boolean(selected),
        detail?.order.fulfilment_mode === "immediate",
      ),
    [session, selected, detail?.order.fulfilment_mode],
  );
  const navigation = useOrbitalNavigation(tree),
    view = navigation.node.id;
  const openOrdersAfterLogin = useRef(false);
  useEffect(() => {
    if (session && openOrdersAfterLogin.current) {
      openOrdersAfterLogin.current = false;
      if(!pendingQr.current)navigation.jump(new URLSearchParams(location.search).has("configurar") ? ["shop"] : ["orders", "orders_all"]);
    }
  }, [Boolean(session)]);
  const publicUrl = shopQrLink(location.origin,slug),
    timezone = catalog?.shop.timezone ?? "Europe/Madrid";
  const base = catalog ? businessPath(catalog.shop.business_id) : "";
  const draft = selected
    ? (drafts[selected] ?? emptyStaffDraft())
    : emptyStaffDraft();
  const patchDraft = (patch: Partial<StaffDraft>) => {
    if (selected)
      setDrafts((current) => updateStaffDraft(current, selected, patch));
  };
  const headers = (current = sessionRef.current) => ({
    Authorization: `Bearer ${current?.access_token ?? ""}`,
  });

  useEffect(() => {
    let alive = true;
    request<Catalog>(`/api/go-print/shops/${slug}`)
      .then((value) => {
        if (alive) setCatalog(value);
      })
      .catch((e) => {
        if (alive) setError(e);
      });
    return () => {
      alive = false;
    };
  }, [slug]);

  const sessionRequests = useRef<ReturnType<
    typeof createStaffRequestCoordinator
  > | null>(null);
  if (!sessionRequests.current)
    sessionRequests.current = createStaffRequestCoordinator({
      current: () => sessionRef.current,
      publish: (value) => {
        sessionRef.current = value;
        setSession(value);
      },
      expired: () => navigation.home(),
    });
  async function staffRequest<T>(
    path: string,
    options: RequestInit = {},
    current = sessionRef.current,
  ): Promise<T> {
    return sessionRequests.current!<T>(path, options, current);
  }
  const tariffs = useTariffEditor({
    businessId: catalog?.shop.business_id ?? null,
    enabled: Boolean(session),
    active: view === "tariffs" || view.startsWith("tariffs_"),
    lang,
    request: staffRequest,
    perform,
    onSaved: async () =>
      setCatalog(await request<Catalog>(`/api/go-print/shops/${slug}`)),
  });
  const operations = useOperationsEditor({
    business: catalog?.shop.business_id ?? null,
    enabled: Boolean(session),
    active: ["products", "printers", "routing"].includes(view),
    send: staffRequest,
    perform,
    onSaved: async () => {
      setCatalog(await request<Catalog>(`/api/go-print/shops/${slug}`));
    },
  });
  async function loadQueue(current = sessionRef.current) {
    if (!base || !current) return;
    const [orders, config] = await Promise.all([
      staffRequest<typeof queue>(base + "/queue", {}, current),
      staffRequest<Configuration>(base + "/configuration", {}, current),
    ]);
    setQueue(orders);
    setConfiguration(config);
  }
  async function loadDetail(id = selected) {
    if (id) {
      const management = await staffRequest<Detail>(
        base + `/orders/${id}/management`,
      );
      const orderPricing =
        management.order.fulfilment_mode === "immediate"
          ? null
          : await staffRequest<OrderPricing>(base + `/orders/${id}/pricing`);
      setDetail(management);
      setPricing(orderPricing);
    }
  }
  async function perform(work: () => Promise<void>) {
    if (operationInFlight.current) return;
    operationInFlight.current = true;
    setBusy(true);
    setError(null);
    setNotice("");
    try {
      await work();
    } catch (e) {
      setError(e);
    } finally {
      operationInFlight.current = false;
      setBusy(false);
    }
  }
  async function login(event: FormEvent) {
    event.preventDefault();
    await perform(async () => {
      const result = await request<StaffSession>(
        accountLogin ? "/api/go-print/accounts/login" : "/api/supabase/auth/login",
        json({ email, password }),
      );
      if (!result.access_token) throw new ApiError("PRINT_AUTH_REQUIRED", 401);
      // Authorise this business before exposing its private navigation or cached content.
      await loadQueue(result);
      sessionRef.current = result;
      openOrdersAfterLogin.current = true;
      setSession(result);
      setPassword("");
    });
  }
  function signOut() {
    pendingQr.current=null;
    sessionRef.current = null;
    setSession(null);
    setQueue([]);
    setConfiguration({ slots: [], drawers: [] });
    setDetail(null);
    setPricing(null);
    setSelected(null);
    tariffs.clear();
    operations.clear();
    setDrafts({});
    setLookup("");
    setPassword("");
    setError(null);
    setNotice("");
    navigation.home();
  }
  async function select(id: string, path = [...navigation.path, "detail"]) {
    setSelected(id);
    setDetail(null);
    setPricing(null);
    await loadDetail(id);
    navigation.jump(path);
  }
  async function scanned(reference:PrintQrReference) {
    if(reference.kind==="shop") {await resolvePrintQr(reference,"client");onQrOpen?.(reference,"client");return;}
    if(!sessionRef.current){pendingQr.current=reference;navigation.jump(["login"]);return;}
    await resolvePrintQr(reference,"staff",staffRequest);
    if(reference.slug!==slug){onQrOpen?.(reference,"staff");return;}
    if(reference.business!==catalog?.shop.business_id)throw new ApiError("PRINT_ACCESS_DENIED",403);
    await select(reference.order,["orders","orders_all","detail"]);
  }
  useEffect(()=>{
    if(incomingQr && incomingQr!==seenIncomingQr.current){seenIncomingQr.current=incomingQr;pendingQr.current=incomingQr;}
    if(!pendingQr.current)return;
    if(!session || !catalog){navigation.jump(["login"]);return;}
    const target=pendingQr.current;pendingQr.current=null;
    void perform(()=>scanned(target));
  },[incomingQr,Boolean(session),catalog?.shop.business_id]);
  async function refresh() {
    await loadQueue();
    await loadDetail();
    setNotice(
      en
        ? "Orders refreshed. Your drafts are preserved; review them before submitting."
        : "Pedidos actualizados. Conservamos los borradores; revísalos antes de enviar.",
    );
  }
  const command = () => ({
    business_id: catalog!.shop.business_id,
    order_id: detail!.order.id,
    expected_version: detail!.order.version,
  });
  async function transition(status: PrintStatus) {
    await perform(async () => {
      if (!detail) return;
      await staffRequest(
        base + `/orders/${detail.order.id}/transitions`,
        json({
          ...command(),
          status,
          ...(draft.reason.trim() ? { reason: draft.reason.trim() } : {}),
          ...(status === "aceptado"
            ? {
                capacity_slot_id: draft.slot,
                confirmed_deadline_at:
                  detail.order.proposed_deadline_at ??
                  detail.order.requested_deadline_at,
              }
            : {}),
          ...(status === "preparado" ? { drawer_id: draft.drawer } : {}),
        }),
      );
      await refresh();
    });
  }
  async function quote(event: FormEvent) {
    event.preventDefault();
    await perform(async () => {
      if (!detail) return;
      if (!detail.actions.can_quote || pricing?.mode === "automatic")
        throw new ApiError("PRINT_PRICE_AUTOMATIC", 409);
      const priceMinor = decimalToPrintMinor(draft.price);
      await staffRequest(
        base + `/orders/${detail.order.id}/quote`,
        json({
          ...command(),
          price_minor: priceMinor,
          currency: detail.order.currency,
          proposed_deadline_at: draft.proposed
            ? new Date(draft.proposed).toISOString()
            : null,
        }),
      );
      await refresh();
    });
  }
  async function download(doc: Document) {
    await perform(async () => {
      if (
        doc.status !== "validated" ||
        !doc.uploaded ||
        !doc.expires_at ||
        !(Date.parse(doc.expires_at) > Date.now())
      )
        throw new ApiError("DOCUMENT_NOT_VALIDATED", 423);
      const response = await fetch(
        base + `/orders/${selected}/documents/${doc.id}/download`,
        {
          headers: headers(),
          cache: "no-store",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        },
      );
      if (!response.ok) {
        const payload = await response.json();
        throw new ApiError(payload.code ?? "DOWNLOAD_FAILED", response.status);
      }
      const blob = await response.blob(),
        url = URL.createObjectURL(blob),
        anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `document.${doc.mime_type === "application/pdf" ? "pdf" : doc.mime_type === "image/png" ? "png" : "jpg"}`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  }

  const detailIndex = navigation.path.lastIndexOf("detail"),
    detailPath =
      detailIndex >= 0
        ? navigation.path.slice(0, detailIndex + 1)
        : ["orders", "detail"];
  const toActions = () =>
    navigation.jump([...detailPath, "detail_actions", "detail_transitions"]);
  const queueViews = [
    "orders_all",
    "orders_pending",
    "orders_quotes",
    "orders_accepted",
    "orders_closed",
    "production_accepted",
    "production_working",
    "collections_ready",
    "collections_delivered",
  ];
  const listedOrders = staffQueueOrders(queue, view);
  const canChooseCapacity = detail?.actions.transitions.some(
      (value) => value.status === "aceptado",
    ),
    canChooseDrawer = detail?.actions.transitions.some(
      (value) => value.status === "preparado",
    );
  const overview = (
    <div
      className="compact-stats"
      aria-label={en ? "Shop activity" : "Actividad de la imprenta"}
    >
      <div>
        <strong>{queue.length}</strong>
        <span>{en ? "Recent orders" : "Pedidos recientes"}</span>
      </div>
      <div>
        <strong>
          {configuration.slots.reduce(
            (sum, value) => sum + value.available_orders,
            0,
          )}
        </strong>
        <span>{en ? "Available capacity" : "Capacidad disponible"}</span>
      </div>
      <div>
        <strong>
          {
            configuration.drawers.filter(
              (value) => value.enabled && !value.occupied,
            ).length
          }
        </strong>
        <span>{en ? "Free drawers" : "Gavetas libres"}</span>
      </div>
    </div>
  );
  const orderHeading = detail && (
    <div className="section-title">
      <h2>{en ? "Order" : "Pedido"} · {dateLabel(detail.order.created_at, lang, timezone)}</h2>
      <span className="status">{statusLabel(detail.order.status, lang)}</span>
    </div>
  );
  let content: ReactNode;
  if (!session)
    content =
      view === "login" ? (
        <form onSubmit={login} className="workspace-section login-card">
          <label className="field">
            Email
            <input
              type="email"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="next"
              required
              value={email}
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="field">
            {en ? "Password" : "Contraseña"}
            <input
              type="password"
              autoComplete="current-password"
              enterKeyHint="go"
              required
              value={password}
              disabled={busy}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <button className="primary" disabled={busy || !catalog}>
            {busy ? t.busy : en ? "Sign in" : "Entrar"}
          </button>
        </form>
      ) : null;
  else if (
    ["products", "printers", "routing"].includes(view) ||
    view === "tariffs" ||
    view.startsWith("tariffs_")
  )
    content = null;
  else if (
    detail?.order.fulfilment_mode === "immediate" &&
    view.startsWith("detail")
  )
    content =
      view === "detail_documents" ? (
        <Documents documents={detail.documents} lang={lang} documentBase={businessPath(detail.order.business_id)+`/orders/${detail.order.id}`} documentHeaders={headers()} />
      ) : (
        <DispatchWorkspace
          detail={detail}
          lang={lang}
          busy={busy}
          send={staffRequest}
          perform={perform}
          onUpdated={refresh}
        />
      );
  else if (view === "staff-root")
    content = (
      <div
        className="draft-pills"
        aria-label={en ? "Shop activity" : "Actividad de la imprenta"}
      >
        <span>
          {queue.length} {en ? "recent orders" : "pedidos recientes"}
        </span>
        <span>
          {configuration.slots.reduce(
            (sum, value) => sum + value.available_orders,
            0,
          )}{" "}
          {en ? "available capacity" : "capacidad disponible"}
        </span>
        <span>
          {
            configuration.drawers.filter(
              (value) => value.enabled && !value.occupied,
            ).length
          }{" "}
          {en ? "free drawers" : "gavetas libres"}
        </span>
      </div>
    );
  else if (queueViews.includes(view) || view === "search") {
    const source = view === "search" ? queue : listedOrders;
    const items = source.map(order => ({ id: order.id, order, execution_state: order.execution_state,
      price: money(order.fulfilment_mode === "immediate" ? (order.immediate_total_minor ?? null) : order.price_minor, order.currency, lang) }));
    const query = lookup.trim().toLocaleLowerCase(lang);
    const matches = view === "search" && query
      ? items.filter(item => orderDescription(item, lang, timezone).toLocaleLowerCase(lang).includes(query)) : items;
    content = <section className="workspace-section">
      {view === "search" && queue.length > 0 && <label className="field">
        {en ? "Find an order" : "Buscar pedido"}
        <input type="search" value={lookup} onChange={e => setLookup(e.target.value)} autoComplete="off" />
      </label>}
      <OrderCards items={matches} lang={lang} timezone={timezone} shop={en ? "Your print shop" : "Tu establecimiento"}
        staff busy={busy} onOpen={id => perform(() => select(id, view === "search" ? ["search", "detail"] : [...navigation.path, "detail"]))} />
      {!matches.length && <p role="status">{en ? "No orders in this view." : "No hay pedidos en esta vista."}</p>}
    </section>;
  }
  else if (view === "capacity" || view === "detail_capacity") {
    const choosing = view === "detail_capacity";
    content = (
      <section className="workspace-section">
        <h2>{en ? "Capacity slots" : "Franjas de capacidad"}</h2>
        <p>
          {en
            ? "Server availability. Allocation is confirmed when the order is accepted."
            : "Disponibilidad del servidor. La asignación se confirma al aceptar el pedido."}
        </p>
        {choosing && !canChooseCapacity && (
          <p className="notice">
            {en
              ? "Capacity cannot be assigned in the current state."
              : "El estado actual no permite asignar capacidad."}
          </p>
        )}
        <div className="choice-grid">
          {configuration.slots.map((value) => (
            <button
              key={value.id}
              className={`choice ${choosing && draft.slot === value.id ? "selected" : ""}`}
              aria-pressed={choosing ? draft.slot === value.id : undefined}
              disabled={
                busy || !choosing || !canChooseCapacity || !value.enabled
              }
              onClick={() => patchDraft({ slot: value.id })}
            >
              <strong>{dateLabel(value.starts_at, lang, timezone)}</strong>
              <span>→ {dateLabel(value.ends_at, lang, timezone)}</span>
              <span>
                {value.available_orders} {en ? "free orders" : "pedidos libres"}{" "}
                · {value.available_units}{" "}
                {en ? "free page copies" : "páginas/copia libres"}
              </span>
              <small>
                {value.enabled
                  ? en
                    ? "Enabled"
                    : "Habilitada"
                  : en
                    ? "Disabled"
                    : "Deshabilitada"}
              </small>
            </button>
          ))}
        </div>
        {configuration.slots.length === 0 && (
          <p>
            {en
              ? "No capacity slots configured."
              : "No hay franjas configuradas."}
          </p>
        )}
        {choosing && (
          <button className="secondary" onClick={toActions}>
            {en ? "Review authorised actions" : "Revisar acciones autorizadas"}
          </button>
        )}
      </section>
    );
  } else if (view === "drawers" || view === "detail_drawer") {
    const choosing = view === "detail_drawer";
    content = (
      <section className="workspace-section">
        <h2>{en ? "Drawers" : "Gavetas"}</h2>
        <p>
          {en
            ? "Each prepared order has an exclusive drawer. The server confirms allocation."
            : "Cada pedido preparado tiene una gaveta exclusiva. El servidor confirma la asignación."}
        </p>
        {choosing && !canChooseDrawer && (
          <p className="notice">
            {en
              ? "A drawer cannot be assigned in the current state."
              : "El estado actual no permite asignar una gaveta."}
          </p>
        )}
        <div className="choice-grid">
          {configuration.drawers.map((value) => (
            <button
              key={value.id}
              className={`choice ${choosing && draft.drawer === value.id ? "selected" : ""}`}
              aria-pressed={choosing ? draft.drawer === value.id : undefined}
              disabled={
                busy ||
                !choosing ||
                !canChooseDrawer ||
                !value.enabled ||
                value.occupied
              }
              onClick={() => patchDraft({ drawer: value.id })}
            >
              <strong>
                {en ? "Drawer" : "Gaveta"} {value.number}
              </strong>
              <span>
                {!value.enabled
                  ? en
                    ? "Disabled"
                    : "Deshabilitada"
                  : value.occupied
                    ? en
                      ? "Occupied"
                      : "Ocupada"
                    : en
                      ? "Free"
                      : "Libre"}
              </span>
            </button>
          ))}
        </div>
        {configuration.drawers.length === 0 && (
          <p>
            {en ? "No drawers configured." : "No hay gavetas configuradas."}
          </p>
        )}
        {choosing && (
          <button className="secondary" onClick={toActions}>
            {en ? "Review authorised actions" : "Revisar acciones autorizadas"}
          </button>
        )}
      </section>
    );
  } else if (view === "shop_link" || view === "shop_qr")
    content = (
      <section className="workspace-section shop-qr">
        <h2>
          {view === "shop_qr"
            ? en
              ? "Shop QR"
              : "QR de la imprenta"
            : en
              ? "Shop link"
              : "Enlace de la imprenta"}
        </h2>
        {view === "shop_qr" && <QrCode value={publicUrl} lang={lang} label={en?"Open this print shop":"Abrir esta imprenta"} printable/>}
        <p>
          <a href={publicUrl}>{publicUrl}</a>
        </p>
        <button
          className="secondary"
          onClick={() =>
            perform(async () => {
              await copyText(publicUrl);
              setNotice(t.copied);
            })
          }
        >
          {en ? "Copy shop link" : "Copiar enlace de la imprenta"}
        </button>
        <button onClick={()=>void perform(async()=>{if(navigator.share)await navigator.share({title:"GO Imprimir",url:publicUrl});else {await copyText(publicUrl);setNotice(t.copied);}})}>{en?"Share shop":"Compartir establecimiento"}</button>
      </section>
    );
  else if (view.startsWith("detail")) {
    if (!detail)
      content = (
        <p className="empty-state">
          {selected
            ? t.loading
            : en
              ? "Select an order from an order orbit."
              : "Selecciona un pedido desde una órbita de pedidos."}
        </p>
      );
    else if (view === "detail_documents")
      content = (
        <section className="workspace-section">
          {orderHeading}
          <Documents
            documents={detail.documents}
            lang={lang}
            onDownload={download}
            documentBase={businessPath(detail.order.business_id)+`/orders/${detail.order.id}`}
            documentHeaders={headers()}
          />
          {detail.order.fulfilment_mode==='immediate'&&<OrderAcceptanceSummary path={businessPath(detail.order.business_id)+`/orders/${detail.order.id}`} send={operations.desktopRequest} lang={lang}/>}
        </section>
      );
    else if (view === "detail_quote")
      content = (
        <section className="workspace-section">
          {orderHeading}
          <OrderPricingSummary pricing={pricing} lang={lang} />
          {detail.order.fulfilment_mode!=="immediate" && detail.actions.transitions.some(t=>t.status==="entregado"&&!t.blocked_reason) && <button className="primary" disabled={busy} onClick={()=>void transition("entregado")}>{en?"Confirm collection":"Confirmar recogida"}</button>}
          <h3>{t.quote}</h3>
          <strong className="price">
            {money(detail.order.price_minor, detail.order.currency, lang)}
          </strong>
          <p>
            {detail.order.quote_status === "agreed"
              ? t.agreed
              : detail.order.quote_status === "quoted"
                ? t.awaiting
                : t.pending}
          </p>
          <p>
            {t.proposed}:{" "}
            {dateLabel(detail.order.proposed_deadline_at, lang, timezone)}
          </p>
          {detail.actions.can_quote && pricing?.mode !== "automatic" ? (
            <form onSubmit={quote}>
              <label className="field">
                {t.price} ({detail.order.currency})
                <input
                  required
                  type="number"
                  min="0"
                  step="0.01"
                  value={draft.price}
                  disabled={busy}
                  onChange={(e) => patchDraft({ price: e.target.value })}
                />
              </label>
              <label className="field">
                {t.proposed} · {t.localtime}
                <input
                  type="datetime-local"
                  value={draft.proposed}
                  disabled={busy}
                  onInput={(e) =>
                    patchDraft({ proposed: e.currentTarget.value })
                  }
                  onChange={(e) => patchDraft({ proposed: e.target.value })}
                />
              </label>
              <p className="muted">
                {en
                  ? "Leave the alternative blank to keep the requested deadline. The customer must accept the price and deadline."
                  : "Sin fecha alternativa se mantiene la solicitada. El cliente deberá aceptar el precio y el plazo."}
              </p>
              <button className="primary" disabled={busy}>
                {en ? "Send quote" : "Enviar presupuesto"}
              </button>
            </form>
          ) : (
            <p className="notice">
              {pricing?.mode === "automatic"
                ? en
                  ? "This order uses server tariff calculation. A manual quote cannot replace it."
                  : "Este pedido utiliza el cálculo de tarifas del servidor. Un presupuesto manual no puede sustituirlo."
                : en
                  ? "The server does not permit a quote in the current state."
                  : "El servidor no permite presupuestar en el estado actual."}
            </p>
          )}
        </section>
      );
    else if (view === "detail_note")
      content = (
        <section className="workspace-section">
          {orderHeading}
          <label className="field">
            {en ? "Reason / customer note" : "Motivo / nota para el cliente"}
            <textarea
              maxLength={1000}
              value={draft.reason}
              disabled={busy}
              onChange={(e) => patchDraft({ reason: e.target.value })}
            />
          </label>
          <p>
            {en
              ? "The note is sent with your next order decision."
              : "La nota se envía junto con tu siguiente decisión sobre el pedido."}
          </p>
          <button className="secondary" onClick={toActions}>
            {en ? "Review authorised actions" : "Revisar acciones autorizadas"}
          </button>
        </section>
      );
    else if (view === "detail_transitions")
      content = (
        <section className="workspace-section">
          {orderHeading}
          <h3>{en ? "Authorised actions" : "Acciones autorizadas"}</h3>
          <p className="muted">
            {en
              ? "The server controls states, approval, capacity, drawers and document security."
              : "El servidor controla los estados, la aprobación, la capacidad, las gavetas y la seguridad documental."}
          </p>
          <dl className="facts">
            <div>
              <dt>{en ? "Customer note" : "Nota para el cliente"}</dt>
              <dd>{draft.reason || "—"}</dd>
            </div>
            <div>
              <dt>{en ? "Capacity slot" : "Franja"}</dt>
              <dd>
                {draft.slot
                  ? dateLabel(
                      configuration.slots.find(
                        (value) => value.id === draft.slot,
                      )?.starts_at,
                      lang,
                      timezone,
                    )
                  : "—"}
              </dd>
            </div>
            <div>
              <dt>{en ? "Drawer" : "Gaveta"}</dt>
              <dd>
                {configuration.drawers.find(
                  (value) => value.id === draft.drawer,
                )?.number ?? "—"}
              </dd>
            </div>
          </dl>
          <div className="transition-list">
            {detail.actions.transitions.map((value) => (
              <div key={value.status}>
                <button
                  className={
                    value.status === "aceptado" ? "primary" : "secondary"
                  }
                  disabled={busy || Boolean(value.blocked_reason)}
                  onClick={() => transition(value.status)}
                >
                  {statusLabel(value.status, lang)}
                </button>
                {value.blocked_reason && (
                  <small className="blocked-reason">
                    {value.blocked_reason === "DOCUMENT_NOT_VALIDATED"
                      ? t.noScanner
                      : value.blocked_reason === "CUSTOMER_APPROVAL_REQUIRED"
                        ? en
                          ? "Customer approval required."
                          : "Falta la aprobación del cliente."
                        : value.blocked_reason}
                  </small>
                )}
              </div>
            ))}
          </div>
          {detail.actions.transitions.length === 0 && (
            <p>
              {en
                ? "There are no further authorised transitions."
                : "No hay más transiciones autorizadas."}
            </p>
          )}
        </section>
      );
    else if (view === "detail_actions")
      content = (
        <section className="workspace-section">
          {orderHeading}
          <p>
            {en
              ? "Use the orbits for a note, capacity, drawer or authorised state change. Drafts stay with their order."
              : "Utiliza las órbitas para la nota, la capacidad, la gaveta o un cambio de estado autorizado. Cada borrador se conserva en su pedido."}
          </p>
          {detail.documents.some((doc) => doc.status === "quarantined") && (
            <p className="notice warning">{t.noScanner}</p>
          )}
        </section>
      );
    else
      content = (
        <section className="workspace-section">
          {orderHeading}
          <dl className="facts">
            <div>
              <dt>{t.requested}</dt>
              <dd>
                {dateLabel(detail.order.requested_deadline_at, lang, timezone)}
              </dd>
            </div>
            <div>
              <dt>{t.proposed}</dt>
              <dd>
                {dateLabel(detail.order.proposed_deadline_at, lang, timezone)}
              </dd>
            </div>
            <div>
              <dt>{t.confirmed}</dt>
              <dd>
                {dateLabel(detail.order.confirmed_deadline_at, lang, timezone)}
              </dd>
            </div>
            <div>
              <dt>{t.options}</dt>
              <dd>
                {detail.order.options_snapshot.paper_size} ·{" "}
                {detail.order.options_snapshot.paper_type} ·{" "}
                {detail.order.options_snapshot.color_mode === "color"
                  ? en
                    ? "Colour"
                    : "Color"
                  : en
                    ? "Black & white"
                    : "Blanco y negro"}{" "}
                ·{" "}
                {detail.order.options_snapshot.sides === "double"
                  ? en
                    ? "Double sided"
                    : "Doble cara"
                  : en
                    ? "Single sided"
                    : "Una cara"}{" "}
                ·{" "}
                {pricing?.mode === "automatic"
                  ? en
                    ? "Selections per document below"
                    : "Modalidades por documento debajo"
                  : `${detail.order.copies} ${en ? "copies" : "copias"}`}
              </dd>
            </div>
            <div>
              <dt>{t.price}</dt>
              <dd>
                {money(detail.order.price_minor, detail.order.currency, lang)} ·{" "}
                {detail.order.quote_status === "agreed"
                  ? t.agreed
                  : detail.order.quote_status === "quoted"
                    ? t.awaiting
                    : t.pending}
              </dd>
            </div>
          </dl>
          <p className="muted">
            {t.timezone}: {timezone} · {t.payment}
          </p>
          <OrderPricingSummary pricing={pricing} lang={lang} />
          {detail.order.status_reason && (
            <p className="notice">{detail.order.status_reason}</p>
          )}
          {detail.documents.some((doc) => doc.status === "quarantined") && (
            <p className="notice warning">{t.noScanner}</p>
          )}
        </section>
      );
  } else if (view === "shop" && catalog)
    content = (
      <dl className="facts">
        <div>
          <dt>{en ? "Shop" : "Establecimiento"}</dt>
          <dd>{catalog.shop.slug}</dd>
        </div>
        <div>
          <dt>{en ? "Status" : "Estado"}</dt>
          <dd>
            {catalog.shop.enabled
              ? en
                ? "Open"
                : "Habilitado"
              : en
                ? "Disabled"
                : "Deshabilitado"}
          </dd>
        </div>
        <div>
          <dt>{en ? "Time zone" : "Zona horaria"}</dt>
          <dd>{timezone}</dd>
        </div>
      </dl>
    );
  else
    content = (
      <section className="workspace-section">
        <h2>{en ? "Shop activity" : "Actividad de la imprenta"}</h2>
        {overview}
      </section>
    );

  return (
    <OrbitalShell
      key={session ? "authorized" : "guest"}
      lang={lang}
      audience="staff"
      navigation={navigation}
      title={
        navigation.depth
          ? navigation.node.label[en ? 1 : 0]
          : en
            ? "Your print shop"
            : "Tu imprenta"
      }
      onProfessionalAction={() =>
        navigation.jump(session ? ["orders", "orders_all"] : ["login"])
      }
      onOrbitAction={(id) => { if (id !== "register") return false; onRegister?.(); return true; }}
      busy={busy}
      toolbar={
        <>
        <QrLauncher lang={lang} audience="staff" onRead={scanned}/>
        {session ? (
          <div className="button-row">
            <button
              className="secondary"
              disabled={busy}
              onClick={() => perform(refresh)}
            >
              {t.refresh}
            </button>
            <button className="secondary" disabled={busy} onClick={signOut}>
              {en ? "Sign out" : "Cerrar sesión"}
            </button>
          </div>
        ) : null}
        </>
      }
      notice={
        <>
          <ErrorNotice error={error} lang={lang} />
          {notice && (
            <p role="status" className="notice">
              {notice}
            </p>
          )}
        </>
      }
    >
      {content}
      {session&&view==='shop'&&<InternalPreviewLauncher lang={lang} headers={headers()} send={staffRequest}/>}
      {session && detail && view.startsWith("detail") && <QrAccessControl key={`${base}:${detail.order.id}`} lang={lang} onRevoke={()=>staffRequest(base+`/orders/${detail.order.id}/qr/revoke`,json({}))}/>}
      {session && (
        <OperationsWorkspace
          view={view}
          editor={operations}
          lang={lang}
          busy={busy}
          catalog={catalog}
          perform={perform}
        />
      )}
      <TariffsWorkspace
        view={view}
        lang={lang}
        enabled={Boolean(session)}
        catalog={catalog}
        editor={tariffs}
        busy={busy}
        perform={perform}
      />
    </OrbitalShell>
  );
}
