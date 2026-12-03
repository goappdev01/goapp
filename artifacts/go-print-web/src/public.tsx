import {
  GuidedOrder,
  orderSheetErrors,
  fileMime,
  retainRetryFiles,
  canApplyOrderRefresh,
} from "./guided-order";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { SafeDocumentPreview } from "./document-preview";
import {useClientReview,VisualizeWorkspace} from "./review-flow";
import {PrintResultWorkspace} from './print-result';
import {DocumentPrintAdjustments,printAdjustmentError} from './print-adjustments';
import {clientCatalogError} from './client-print-catalog';
import {
  createPricedPrintOrderSchema,
  printTariffBookSchema,
  validatePrintOrderRequest,
  type PrintTariffBook,
} from "@workspace/api-zod/go-print";
import {
  ApiError,
  businessPath,
  json,
  orderPath,
  privateHeaders,
  request,
} from "./api";
import { ErrorNotice } from "./shared";
import { OrderAccessActions, PrivateOrderQr } from "./order-access";
import { QrLauncher } from "./qr";
import { resolvePrintQr,type PrintQrReference } from "./qr-links";
import { OrderCards, clientOrbitIds, needsCollection } from "./order-overview";
import { useSessionOrders, deniedOrderAccess, retainOrderDates, type KnownClientOrder } from "./session-orders";
import {
  clientActionTree,
  clientAction,
  appendSessionFiles,
  selectedSessionIndex,
  ClientDocuments,
  ClientOptions,
  ClientCopies,
  ClientReview,
  defaultDocumentSetting,immediateDocumentOptions,
} from "./client-actions";
import { dateLabel, money, statusLabel, words } from "./i18n";
import { useOrbitalNavigation } from "./orbit-model";
import { OrbitalShell } from "./orbital";
import {
  ClientPriceWorkspace,
  documentSettingsForFiles,
  offeredTariffOptions,
  useClientPricing,
  type DocumentSettingDraft,
} from "./client-pricing";
import type { OrderPricing } from "./tariffs";
import {
  ImmediateTracking,
  useImmediateOrder,
  immediatePath,
  type ImmediateView,
  type PublicProducts,
} from "./immediate";
import type {
  Catalog,
  Document,
  Lang,
  PrivateAccess,
  Receipt,
  TrackingOrder,
} from "./types";
type SessionDraft = {
  files: File[];
  settings: Map<File, DocumentSettingDraft>;
  selected: File | null;
  deadline: string;
  mode: "automatic" | "special";
};

export function PublicShop({
  slug,
  lang,
  initialAccess,
  active = true,
  initialError,
  onQrOpen,
  personalRequest,
}: {
  slug: string;
  lang: Lang;
  initialAccess: PrivateAccess | null;
  active?: boolean;
  initialError?: unknown;
  onQrOpen?(reference:PrintQrReference,audience:"client"|"staff"):void;
  personalRequest?:typeof request;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null),
    [error, setError] = useState<unknown>(initialError ?? null);
  const [products, setProducts] = useState<PublicProducts | null>(null),
    [flow, setFlow] = useState<"immediate" | "collection">("immediate"),
    [immediateTracking, setImmediateTracking] = useState<ImmediateView | null>(
      null,
    );
  const [access, setAccess] = useState<PrivateAccess|null>(null),
    [receipt, setReceipt] = useState<{
      order: TrackingOrder;
      documents: Document[];
    } | null>(null);
  const [files, setFiles] = useState<File[]>([]),
    [fileMap, setFileMap] = useState<Record<string, File>>({});
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const orderHistory = useSessionOrders(slug, catalog?.shop.business_id, active);
  const { orders: knownOrders, setOrders: setKnownOrders } = orderHistory;
  const fileInput = useRef<HTMLInputElement>(null),
    pickMode = useRef<"immediate" | "collection">("immediate"),
    immediateSession = useRef<SessionDraft | null>(null),
    collectionSession = useRef<SessionDraft | null>(null);
  const [specialDraft, setSpecialDraft] = useState<DocumentSettingDraft>({
    print_option_id: "",
    copies: "1",
  });
  const [fileSettings, setFileSettings] = useState<
    Map<File, DocumentSettingDraft>
  >(new Map());
  const [tariffBook, setTariffBook] = useState<PrintTariffBook | null>(null),
    [orderMode, setOrderMode] = useState<"automatic" | "special">("automatic");
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const operationInFlight = useRef(false);
  const refreshSequence = useRef(0),
    latestAccess = useRef(access);
  latestAccess.current = access;
  const [attempted, setAttempted] = useState(false),
    [openCreatedTracking, setOpenCreatedTracking] = useState(
      Boolean(initialAccess),
    );
  const [configurationError,setConfigurationError]=useState("");
  const t = words[lang],
    es = lang === "es",
    hasOrder = Boolean(access);
  const sessionOrders = knownOrders.filter(
    (o) => o.access.business === catalog?.shop.business_id,
  );
  const canCreateCollection = Boolean(
    catalog?.shop.enabled && catalog.options.some((o) => o.active),
  );
  const visibleOrbitIds = clientOrbitIds(files.length, sessionOrders.map(r => r.order));
  const priceState = useClientPricing({
    access,
    order: receipt?.order ?? null,
    refresh: async () => refresh(),
  });
  const automaticOrder = priceState.pricing?.mode === "automatic";
  const offeredOptions = useMemo(
    () => offeredTariffOptions(catalog?.options ?? [], tariffBook),
    [catalog, tariffBook],
  );
  const availableOptions =
    orderMode === "automatic" ? offeredOptions : (catalog?.options ?? []);
  const documentSettings = documentSettingsForFiles(
    files,
    fileSettings,
    orderMode === "special"
      ? specialDraft
      : { print_option_id: "", copies: "1" },
    orderMode,
  );
  const immediateOptions = [
    ...offeredOptions,
    ...(catalog?.options ?? []).filter((option) =>
      products?.product_options.some(
        (mapping) =>
          mapping.option_id === option.id &&
          products.products.some(
            (p) => p.id === mapping.product_id && p.pricing_kind === "complete",
          ),
      ),
    ),
  ].filter((v, i, a) => a.findIndex((o) => o.id === v.id) === i);
  const immediate = useImmediateOrder({
    catalog,
    products,
    options: immediateOptions,
    files,
    settings: files.map(
      (file) => fileSettings.get(file) ?? { print_option_id: "", copies: "1" },
    ),
    lang,
    enabled: active && !access && flow === "immediate",
    refreshCatalog: async () => {
      const [nextCatalog, nextTariffs, nextProducts] = await Promise.all([
        request<Catalog>(`/api/go-print/shops/${slug}`),
        request<PrintTariffBook>(`/api/go-print/shops/${slug}/tariffs`),
        request<PublicProducts>(`/api/go-print/shops/${slug}/products`),
      ]);
      if (
        nextProducts.business_id !== nextCatalog.shop.business_id ||
        nextTariffs.business_id !== nextCatalog.shop.business_id
      )
        throw new ApiError("PRINT_ACCESS_DENIED", 403);
      setCatalog(nextCatalog);
      setTariffBook(printTariffBookSchema.parse(nextTariffs));
      setProducts(nextProducts);
    },
    clear: () => {
      setFiles([]);
      setFileSettings(new Map());
      setSelectedFile(null);
      immediateSession.current = null;
    },
    sent: (current, view) => {
      setKnownOrders((previous) => [
        { access: current, label:files.map(f=>f.name).join(", "), order: view.order, documents: [], immediate: view },
        ...previous.filter((o) => o.access.order !== current.order),
      ]);
      setMessage(
        es
          ? "Pedido recibido. Puedes preparar otro o consultar Seguimiento."
          : "Order received. Prepare another or open Tracking.",
      );
      setAccess(current);setReceipt({order:view.order,documents:[]});setImmediateTracking(view);
      setOpenCreatedTracking(true);
    },
  });
  const sessionSettings=files.map(f=>fileSettings.get(f)??{print_option_id:"",copies:"1"});
  const reviewFlow=useClientReview(files,sessionSettings,immediate,active&&!access&&flow==="immediate");
  const modes = useMemo(
    () =>
      Array.from(
        new Set(
          (hasOrder
            ? automaticOrder
              ? offeredOptions
              : (catalog?.options ?? [])
            : availableOptions
          ).map((value) => value.options.color_mode),
        ),
      ),
    [catalog, tariffBook, orderMode, hasOrder, automaticOrder],
  );
  const tree = useMemo(
      () => clientActionTree(modes, automaticOrder),
      [hasOrder, modes, automaticOrder, Boolean(immediateTracking)],
    ),
    directNavigation = useOrbitalNavigation(tree);
  const navigation = {
    ...directNavigation,
    jump: (path: string[]) =>
      directNavigation.jump(
        [
          "status",
          "quote",
          "received_documents",
          "collection",
          "private_link",
          "new_order",
        ].includes(path[0])
          ? [
              directNavigation.path[0] === "deadline" ? "deadline" : "tracking",
              ...path,
            ]
          : path,
      ),
  };
  const view = navigation.node.id,
    timezone = catalog?.shop.timezone ?? "Europe/Madrid";
  function beginGuided() {
    if (files.length) navigation.jump(["documents"]);
    else pickFiles("immediate");
  }
  function newImmediate() {
    pickFiles("immediate");
  }
  const sessionIndex = selectedSessionIndex(files, selectedFile);
  function rememberDraft() {
    return {
      files,
      settings: fileSettings,
      selected: selectedFile,
      deadline,
      mode: orderMode,
    };
  }
  function leaveOrder() {
    refreshSequence.current++;
    latestAccess.current = null;
    setAccess(null);
    setReceipt(null);
    setImmediateTracking(null);
    setFileMap({});
    priceState.clear();
    setMessage("");
    setError(null);
    history.replaceState(null, "", location.pathname);
  }
  function switchDraft(mode: "immediate" | "collection") {
    if (mode !== flow) {
      (flow === "immediate" ? immediateSession : collectionSession).current =
        rememberDraft();
      const saved = (
        mode === "immediate" ? immediateSession : collectionSession
      ).current;
      setFiles(saved?.files ?? []);
      setFileSettings(saved?.settings ?? new Map());
      setSelectedFile(saved?.selected ?? null);
      setDeadline(saved?.deadline ?? "");
      setOrderMode(saved?.mode ?? "automatic");
      setFlow(mode);
    }
    leaveOrder();
    setAttempted(false);
  }
  function pickFiles(mode: "immediate" | "collection") {
    pickMode.current = mode;
    fileInput.current?.click();
  }
  function addFiles(added: File[]) {
    if (!added.length) return;
    try {
      const mode = pickMode.current,
        saved = (mode === "immediate" ? immediateSession : collectionSession)
          .current;
      const base = mode === flow ? files : (saved?.files ?? []),
        settings =
          mode === flow ? fileSettings : (saved?.settings ?? new Map());
      const next = appendSessionFiles(base, added, catalog?.shop);
      if(mode===flow&&next.length===base.length&&next.every((f,i)=>f===base[i]))return;
      const nextSettings=new Map(settings);for(const file of next)if(!nextSettings.has(file))nextSettings.set(file,defaultDocumentSetting(mode==="immediate"?immediateOptions:availableOptions,mode==="immediate"?products:null));
      switchDraft(mode);
      setFiles(next);
      setFileSettings(nextSettings);
      setSelectedFile(
        next.find((f) => !base.includes(f)) ?? selectedFile ?? next[0] ?? null,
      );
      setConfigurationError("");navigation.jump(["options"]);
    } catch (e) {
      setError(e);
    }
  }
  function updateSetting(index: number, patch: Partial<DocumentSettingDraft>) {
    setConfigurationError("");
    const file = files[index];
    if (file)
      setFileSettings((previous) =>
        new Map(previous).set(file, {
          ...(previous.get(file) ?? { print_option_id: "", copies: "1" }),
          ...patch,
        }),
      );
  }
  function acceptConfiguration(index:number){
    const choices=flow==="immediate"?immediateDocumentOptions(immediateOptions,products,sessionSettings[index]):availableOptions;
    const errors=orderSheetErrors([files[index]],[sessionSettings[index]],choices,"",catalog!.shop.max_copies,lang,true);
    if(!errors.valid||!sessionSettings[index].orientation){setConfigurationError(errors.documents[0]||(es?"Selecciona la orientación":"Select orientation"));return;}
    if(flow==='collection'){setConfigurationError("");navigation.jump(["review"]);return;}
    const catalogError=clientCatalogError(immediateOptions,products,sessionSettings[index],lang);if(catalogError){setConfigurationError(catalogError);return;}
    const adjustmentError=printAdjustmentError(sessionSettings[index],reviewFlow.sourcePageCount(index),lang);if(adjustmentError){setConfigurationError(adjustmentError);return;}
    reviewFlow.acceptConfiguration(index);setConfigurationError("");
    const next=files.findIndex((_,i)=>i!==index&&!reviewFlow.configured(i)&&!reviewFlow.state?.documents[i]?.configuration_accepted);
    if(next>=0){setSelectedFile(files[next]);navigation.jump(["options"]);}else navigation.jump(["review"]);
  }
  useEffect(()=>{const choices=flow==='immediate'?immediateOptions:availableOptions;if(!choices.length)return;setFileSettings(previous=>{let changed=false;const next=new Map(previous);for(const file of files){const draft=next.get(file);if(!draft||!draft.print_option_id&&!draft.paper_size&&!draft.color_mode&&!draft.sides&&!draft.product_ids?.length){next.set(file,{...defaultDocumentSetting(choices,flow==='immediate'?products:null),copies:draft?.copies??"1",orientation:draft?.orientation??"portrait"});changed=true;}}return changed?next:previous;});},[files.length,flow,tariffBook?.version,products?.version,catalog?.shop.business_id]);
  function openKnown(
    record: KnownClientOrder,
    from: "tracking" | "deadline" = "tracking",
  ) {
    if (access?.order !== record.access.order) priceState.clear();
    else void perform(() => refresh(record.access));
    setAccess(record.access);
    setReceipt({ order: record.order, documents: record.documents });
    setImmediateTracking(record.immediate);
    setMessage("");
    setError(null);
    navigation.jump([from, "status"]);
  }
  function orbitAction(id: string) {
    const action = clientAction(id, files.length, sessionOrders.length);
    if (action === "pick") pickFiles(flow);
    else if (action === "deadline") {
      if (sessionOrders.some(o => needsCollection(o.order)))
        navigation.jump(["deadline"]);
    } else if (action !== "none") {
      if (
        ["documents", "options", "copies", "review"].includes(action) &&
        access
      )
        leaveOrder();
      setMessage("");
      setError(null);
      navigation.jump([action]);
    }
    return true;
  }
  function prepareCollection() {
    if (!files.length || !canCreateCollection) return;
    if (flow === "immediate") {
      immediateSession.current = rememberDraft();
      setFlow("collection");
      setDeadline(collectionSession.current?.deadline ?? "");
    }
    leaveOrder();
    navigation.jump(["review", "collection_prepare"]);
  }
  function orderError(error: unknown, current = access) {
    if (current && deniedOrderAccess(error)) {
      setKnownOrders(previous => previous.filter(r => r.access.order !== current.order));
      if (latestAccess.current?.order === current.order) {
        setAccess(null); setReceipt(null); setImmediateTracking(null); priceState.clear();
        navigation.home();
      }
    }
    setError(error);
  }
  useEffect(() => {
    if (!initialAccess && !initialError) return;
    let alive=true;
    setAccess(null);setReceipt(null);setImmediateTracking(null);priceState.clear();
    if(initialError){setError(new ApiError("INVALID_PRIVATE_LINK",400));navigation.home();return;}
    if(initialAccess)void resolvePrintQr({kind:"order",slug,business:initialAccess.business,order:initialAccess.order,...(initialAccess.token?{token:initialAccess.token}:{})},"client",personalRequest??request)
      .then(()=>{if(alive){setAccess(initialAccess);setOpenCreatedTracking(true);setError(null);}})
      .catch(e=>{if(alive)orderError(e,initialAccess);});
    return()=>{alive=false;};
  }, [initialAccess, initialError]);
  useEffect(() => {
    const clear = () => {
      leaveOrder();
      setFiles([]); setFileSettings(new Map()); setSelectedFile(null);
      immediateSession.current = null; collectionSession.current = null;
      setDeadline(""); setOrderMode("automatic"); setFlow("immediate");
      setSpecialDraft({ print_option_id: "", copies: "1" }); setAttempted(false);
      navigation.home();
    };
    window.addEventListener("go-print-session-cleared", clear);
    return () => window.removeEventListener("go-print-session-cleared", clear);
  }, []);
  useEffect(() => {
    if (files.length === 0 && ["documents", "options", "copies", "review", "review_summary", "collection_prepare"].includes(view)) navigation.home();
    if (view === "tracking" && !sessionOrders.length) navigation.home();
    if (view === "deadline" && !sessionOrders.some(r => needsCollection(r.order))) navigation.home();
  }, [files.length, sessionOrders.length, view]);
  useEffect(() => {
    if (access && receipt && !knownOrders.some(r => r.access.business === access.business && r.access.order === access.order)) {
      setAccess(null); setReceipt(null); setImmediateTracking(null); priceState.clear(); navigation.home();
    }
  }, [knownOrders]);
  useEffect(() => {
    if (access && openCreatedTracking) {
      navigation.jump([
        flow === "collection" ? "deadline" : "tracking",
        "status",
      ]);
      setOpenCreatedTracking(false);
    }
  }, [access?.order, openCreatedTracking]);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    Promise.allSettled([
      request<Catalog>(`/api/go-print/shops/${slug}`),
      request<PrintTariffBook>(`/api/go-print/shops/${slug}/tariffs`),
      request<PublicProducts>(`/api/go-print/shops/${slug}/products`).then(
        setProducts,
      ),
    ])
      .then(([catalogResult, tariffResult]) => {
        if (!alive) return;
        if (catalogResult.status === "rejected") throw catalogResult.reason;
        const value = catalogResult.value;
        setCatalog(value);
        const book =
          tariffResult.status === "fulfilled"
            ? printTariffBookSchema.parse(tariffResult.value)
            : null;
        if (book && book.business_id !== value.shop.business_id)
          throw new ApiError("PRINT_ACCESS_DENIED", 403);
        setTariffBook(book);
        if (tariffResult.status === "rejected") setError(tariffResult.reason);
      })
      .catch((e) => {
        if (alive) setError(e);
      });
    return () => {
      alive = false;
    };
  }, [slug, active]);
  async function refresh(current = access) {
    if (!current) return;
    const sequence = ++refreshSequence.current;
    const value = await request<{
      order: TrackingOrder;
      documents: Document[];
    }>(orderPath(current), { headers: privateHeaders(current) });
    const isImmediate = value.order.fulfilment_mode === "immediate";
    const [pricing, nextCatalog, nextTariffs, immediateValue] =
      await Promise.all([
        isImmediate
          ? Promise.resolve(null)
          : request<OrderPricing>(orderPath(current) + "/pricing", {
              headers: privateHeaders(current),
            }),
        request<Catalog>(`/api/go-print/shops/${slug}`),
        request<PrintTariffBook>(`/api/go-print/shops/${slug}/tariffs`),
        isImmediate
          ? request<ImmediateView>(immediatePath(current), {
              headers: privateHeaders(current),
            })
          : Promise.resolve(null),
      ]);
    const book = printTariffBookSchema.parse(nextTariffs);
    if (
      !canApplyOrderRefresh(
        sequence,
        refreshSequence.current,
        current,
        latestAccess.current,
      )
    )
      return;
    if (
      current.business !== nextCatalog.shop.business_id ||
      book.business_id !== current.business
    )
      throw new ApiError("PRINT_ACCESS_DENIED", 403);
    const datedOrder = retainOrderDates(value.order, immediateValue?.order);
    setReceipt({ ...value, order: datedOrder });
    setFileMap((previous) => retainRetryFiles(previous, value.documents));
    if (pricing) priceState.received(pricing);
    else priceState.clear();
    setImmediateTracking(immediateValue);
    setCatalog(nextCatalog);
    setTariffBook(book);
    setKnownOrders((previous) => [
      {
        access: current,
        label: value.documents.map((f) => f.original_name).join(", "),
        order: datedOrder,
        documents: value.documents,
        immediate: immediateValue,
      },
      ...previous.filter((o) => o.access.order !== current.order),
    ]);
  }
  useEffect(() => {
    if (!active || !access || !catalog) return;
    if (access.business !== catalog.shop.business_id) {
      setError(new ApiError("PRINT_ACCESS_DENIED", 403));
      return;
    }
    refresh(access).catch(e => orderError(e, access));
  }, [access?.order, access?.business, catalog?.shop.business_id, active]);
  async function perform(work: () => Promise<void>) {
    if (operationInFlight.current) return;
    operationInFlight.current = true;
    setBusy(true);
    setError(null);
    setMessage("");
    try {
      await work();
    } catch (e) {
      orderError(e);
    } finally {
      operationInFlight.current = false;
      setBusy(false);
    }
  }
  async function upload(
    current: PrivateAccess,
    document: Document,
    file: File,
  ) {
    await request(orderPath(current) + `/documents/${document.id}`, {
      method: "PUT",
      headers: { ...privateHeaders(current), "Content-Type": fileMime(file) },
      body: file,
    });
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    const settings = files.map((file) =>
      orderMode === "special"
        ? specialDraft
        : (fileSettings.get(file) ?? { print_option_id: "", copies: "1" }),
    );
    if (
      !catalog ||
      !orderSheetErrors(
        files,
        settings,
        availableOptions,
        deadline,
        catalog.shop.max_copies,
        lang,
      ).valid
    )
      return;
    await perform(async () => {
      if (!catalog) return;
      if (!deadline || !Number.isFinite(Date.parse(deadline)))
        throw new ApiError("DEADLINE_NOT_FUTURE", 400);
      if (
        orderMode === "automatic" &&
        (!offeredOptions.length ||
          documentSettings.some(
            (line) =>
              !offeredOptions.some(
                (value) => value.id === line.print_option_id,
              ),
          ))
      )
        throw new ApiError("PRINT_TARIFF_MISSING", 409);
      const firstSetting = documentSettings[0] ?? {
        print_option_id: specialDraft.print_option_id,
        copies: Number(specialDraft.copies),
      };
      const payload = {
        business_id: catalog.shop.business_id,
        print_option_id: firstSetting.print_option_id,
        copies: firstSetting.copies,
        language: lang,
        payment_method: "in_store",
        requested_deadline_at: new Date(deadline).toISOString(),
        documents: files.map((file) => ({
          original_name: file.name,
          mime_type: fileMime(file),
          size_bytes: file.size,
        })),
      };
      for (const setting of documentSettings.length
        ? documentSettings
        : [firstSetting])
        validatePrintOrderRequest(
          {
            ...payload,
            print_option_id: setting.print_option_id,
            copies: setting.copies,
          },
          catalog.shop,
          catalog.options.find((value) => value.id === setting.print_option_id),
          new Date(),
        );
      const command = createPricedPrintOrderSchema.parse({
        order: payload,
        mode: orderMode,
        document_settings: documentSettings,
      });
      const result = await request<Receipt>(
        businessPath(catalog.shop.business_id) + "/pricing/orders",
        json(command),
      );
      const current: PrivateAccess = {
        business: catalog.shop.business_id,
        order: result.order.id,
        token: result.tracking_token,
        control: result.upload_token,
        pickup: result.pickup_code,
        lang,
      };
      setReceipt(result);
      setAccess(current);
      setOpenCreatedTracking(true);
      setFileMap(
        Object.fromEntries(
          result.documents.map((doc, index) => [doc.id, files[index]]),
        ),
      );
      navigation.home();
      // The upload loop holds its own references; retry state keeps only failed uploads.
      setFiles([]);
      setFileSettings(new Map());
      setSelectedFile(null);
      collectionSession.current = null;
      let failed = false;
      for (const [index, doc] of result.documents.entries())
        try {
          await upload(current, doc, files[index]);
        } catch {
          failed = true;
        }
      await refresh(current);
      setMessage(
        failed
          ? t.uploadProblem
          : orderMode === "automatic"
            ? es
              ? "Borrador recibido para análisis. Todavía no hay importe cerrado ni producción confirmada."
              : "Draft received for analysis. There is no confirmed amount or production yet."
            : t.received,
      );
    });
  }
  const safeReceipt =
    access && receipt?.order.id === access.order && catalog?.shop.business_id === access.business ? receipt : null;
  function replaceFiles(next: File[]) {
    setFiles(next);
    setFileSettings(
      (previous) =>
        new Map([...previous].filter(([file]) => next.includes(file))),
    );
  }
  function removeFile(file: File) {
    setFiles((previous) => previous.filter((value) => value !== file));
    if (selectedFile === file) setSelectedFile(files.find(value => value !== file) ?? null);
    setFileSettings((previous) => {
      const next = new Map(previous);
      next.delete(file);
      return next;
    });
  }
  function dates(order: TrackingOrder) {
    return (
      <>
        <dl className="facts">
          <div>
            <dt>{t.requested}</dt>
            <dd>{dateLabel(order.requested_deadline_at, lang, timezone)}</dd>
          </div>
          <div>
            <dt>{t.proposed}</dt>
            <dd>{dateLabel(order.proposed_deadline_at, lang, timezone)}</dd>
          </div>
          <div>
            <dt>{t.confirmed}</dt>
            <dd>{dateLabel(order.confirmed_deadline_at, lang, timezone)}</dd>
          </div>
        </dl>
        <p className="muted">
          {t.timezone}: {timezone}
        </p>
      </>
    );
  }
  let content;
  if (!navigation.depth) {
    content = null;
  } else if (!catalog) {
    content = <p role="status">{error ? t.unavailable : t.loading}</p>;
  } else if (["documents", "options", "copies", "review", "review_summary"].includes(view)) {
    const settings = files.map(
      (file) => fileSettings.get(file) ?? { print_option_id: "", copies: "1" },
    );
    const selectedProps = {
      files,
      settings,
      index: sessionIndex,
      lang,
      busy: busy || immediate.sending,
      onSelect: (i: number) => setSelectedFile(files[i]),
      onSetting: updateSetting,
    };
    if (view === "documents")
      content = (
        <ClientDocuments
          {...selectedProps}
          onOptions={(i) => { setSelectedFile(files[i]); navigation.jump(["options"]); }}
          onAdd={() => pickFiles(flow)}
          onRemove={(file) => {
            removeFile(file);
            if (files.length === 1) navigation.home();
          }}
          onFixture={
            products?.simulation_available
              ? async () => {
                  const response = await fetch("/__demo/blank.pdf", {
                    cache: "no-store",
                    credentials: "omit",
                  });
                  if (response.ok) {
                    pickMode.current = flow;
                    addFiles([
                      new File(
                        [await response.blob()],
                        `Documento-ficticio-${files.length + 1}.pdf`,
                        { type: "application/pdf" },
                      ),
                    ]);
                  }
                }
              : undefined
          }
        />
      );
    else if (view === "options")
      content = (
        <section className="client-configuration">
        <ClientOptions
          {...selectedProps}
          options={flow === "immediate" ? immediateOptions : availableOptions}
          products={flow === "immediate" ? products : null}
          controller={flow === "immediate" ? immediate : undefined}
        />
        {flow==="immediate"&&<DocumentPrintAdjustments quantityControl={<ClientCopies {...selectedProps} hidePicker maxCopies={catalog.shop.max_copies}/>} file={files[sessionIndex]} index={sessionIndex} draft={settings[sessionIndex]} controller={immediate} review={reviewFlow} lang={lang} busy={selectedProps.busy} onChange={patch=>updateSetting(sessionIndex,patch)}/>}
        {configurationError&&<p className="sheet-error" role="alert">{configurationError}</p>}
        {flow==='immediate'&&<button type="button" className="options-visualize" disabled={selectedProps.busy} onClick={()=>{reviewFlow.choosePreview('preview');navigation.jump(['review']);}}>{es?'Visualizar':'Preview'}</button>}
        <button type="button" className={`acceptance-button ${reviewFlow.configured(sessionIndex)||reviewFlow.state?.documents[sessionIndex]?.configuration_accepted?"accepted":"pending"}`} disabled={selectedProps.busy} onClick={()=>acceptConfiguration(sessionIndex)}>✓ {es?"Aceptar":"Accept"}</button>
        </section>
      );
    else if (view === "copies")
      content = (
        <section>
        <ClientCopies {...selectedProps} maxCopies={catalog.shop.max_copies} />
        {configurationError&&<p className="sheet-error" role="alert">{configurationError}</p>}
        <button type="button" className="acceptance-button pending" disabled={selectedProps.busy} onClick={()=>acceptConfiguration(sessionIndex)}>✓ {es?"Aceptar":"Accept"}</button>
        </section>
      );
    else if(view==="review"&&flow==="immediate")content=reviewFlow.state&&!reviewFlow.state.print_result?<VisualizeWorkspace files={files} settings={settings} controller={immediate} review={reviewFlow} lang={lang} onEdit={i=>{setSelectedFile(files[i]);navigation.jump(["options"]);}} onSummary={()=>navigation.jump(["review","review_summary"])}/>:<PrintResultWorkspace files={files} settings={settings} index={sessionIndex} options={immediateOptions} products={products} shop={catalog.shop} controller={immediate} review={reviewFlow} lang={lang} onSelect={i=>setSelectedFile(files[i])} onSetting={updateSetting} onEdit={i=>{setSelectedFile(files[i]);navigation.jump(['options']);}} onAcceptConfiguration={acceptConfiguration} configurationError={configurationError} onCollection={prepareCollection} canCreateCollection={canCreateCollection}/>;
    else
      content = (
        <ClientReview
          files={files}
          settings={settings}
          options={flow === "immediate" ? immediateOptions : availableOptions}
          products={flow === "immediate" ? products : null}
          shop={catalog.shop}
          controller={immediate}
          lang={lang}
          onOptions={(i) => {
            setSelectedFile(files[i]);
            navigation.jump(["options"]);
          }}
          enforceReview={flow==="immediate"&&!reviewFlow.state?.print_result} review={reviewFlow.state}
          configurationAccepted={flow==='immediate'?files.every((_,i)=>reviewFlow.configured(i)||reviewFlow.state?.documents[i]?.configuration_accepted):undefined}
          collection={flow === "collection"}
          canCreateCollection={canCreateCollection}
          onCollection={prepareCollection}
          onImmediate={() => { switchDraft("immediate"); navigation.jump(["review"]); }}
        />
      );
  } else if (view === "tracking" || view === "deadline") {
    const records = sessionOrders.filter(r => view !== "deadline" || needsCollection(r.order));
    content = records.length ? (
      <section className="client-action">
        <OrderCards items={records.map(r => ({ id: r.access.order, order: r.order, title: r.label,
          immediate: r.immediate, observed_at: r.observed_at }))} lang={lang} timezone={timezone}
          shop={es ? "Esta imprenta" : "This print shop"}
          onOpen={id => { const record = records.find(r => r.access.order === id); if (record) openKnown(record, view === "deadline" ? "deadline" : "tracking"); }} />
        <button type="button" onClick={() => { orderHistory.clear(); leaveOrder(); navigation.home(); }}>
          {es ? "Olvidar accesos guardados" : "Forget saved access"}
        </button>
      </section>
    ) : null;
  } else if (!access) {
    if (view === "collection_prepare" && flow === "collection" && files.length)
      content = (
        <GuidedOrder
          submitLabel={es ? "Solicitar recogida" : "Request collection"}
          hideLibrary
          onFixture={
            products?.simulation_available
              ? async () => {
                  const response = await fetch("/__demo/blank.pdf", {
                    cache: "no-store",
                    credentials: "omit",
                  });
                  if (response.ok) {
                    const fixture = new File(
                      [await response.blob()],
                      `Recogida-ficticia-${files.length + 1}.pdf`,
                      { type: "application/pdf" },
                    );
                    replaceFiles(
                      appendSessionFiles(files, [fixture], catalog.shop),
                    );
                    setSelectedFile(fixture);
                  }
                }
              : undefined
          }
          lang={lang}
          files={files}
          options={availableOptions}
          settings={files.map((file) =>
            orderMode === "special"
              ? specialDraft
              : (fileSettings.get(file) ?? {
                  print_option_id: "",
                  copies: "1",
                }),
          )}
          shop={catalog.shop}
          mode={orderMode}
          deadline={deadline}
          busy={busy}
          attempted={attempted}
          onDeadline={setDeadline}
          onSubmit={submit}
          onMode={setOrderMode}
          onFiles={(added) => {
            try {
              replaceFiles(appendSessionFiles(files, added, catalog.shop));
              setError(null);
            } catch (error) {
              setError(error);
            }
          }}
          onRemove={removeFile}
          onSetting={(index, patch) => {
            if (orderMode === "special") {
              setSpecialDraft((previous) => ({ ...previous, ...patch }));
              return;
            }
            const file = files[index];
            if (file)
              setFileSettings((previous) =>
                new Map(previous).set(file, {
                  ...(previous.get(file) ?? {
                    print_option_id: "",
                    copies: "1",
                  }),
                  ...patch,
                }),
              );
          }}
        />
      );
  } else if (immediateTracking && access) {
    content = (
      <ImmediateTracking
        access={access}
        view={immediateTracking}
        lang={lang}
        slug={slug}
        refresh={() => perform(() => refresh())}
      />
    );
  } else if (!safeReceipt) {
    content = <p role="status">{error ? t.unavailable : t.loading}</p>;
  } else {
    const order = safeReceipt.order;
    if (view === "status")
      content = (
        <section className="workspace-section client-action">
          <div className="order-status-large">
            <span className="status">{statusLabel(order.status, lang)}</span>
          </div>
          {dates(order)}
          <p>{t.payment}</p>
          <OrderAccessActions access={access} slug={slug} lang={lang} />
          <PrivateOrderQr access={access} slug={slug} lang={lang} />
          <Documents documents={safeReceipt.documents} lang={lang} documentBase={orderPath(access)} documentHeaders={privateHeaders(access)} />
          {automaticOrder ? (
            priceState.pricing?.state === "ready" ||
            priceState.pricing?.state === "confirmed" ? (
              <details>
                <summary>
                  {es ? "Precio y confirmación" : "Price and confirmation"}
                </summary>
                <ClientPriceWorkspace
                  view="price_confirm"
                  state={priceState}
                  access={access}
                  documents={safeReceipt.documents}
                  order={order}
                  timezone={timezone}
                  choices={offeredOptions}
                  maxCopies={catalog.shop.max_copies}
                  lang={lang}
                  busy={busy}
                  perform={perform}
                  refresh={async () => refresh()}
                />
              </details>
            ) : access.control ? (
              <button
                type="button"
                onClick={() => navigation.jump(["quote", "price_options"])}
              >
                {es ? "Opciones del pedido" : "Order selections"}
              </button>
            ) : null
          ) : (
            ["quoted", "agreed"].includes(order.quote_status) && (
              <button
                className="secondary"
                disabled={busy}
                onClick={() => navigation.jump(["quote"])}
              >
                {es ? "Ver presupuesto y condiciones" : "View quote and terms"}
              </button>
            )
          )}
          {safeReceipt.documents.some(
            (doc) => !doc.uploaded && doc.status === "quarantined",
          ) && (
            <button
              className="secondary"
              disabled={busy}
              onClick={() =>
                navigation.jump(["received_documents", "document_retry"])
              }
            >
              {t.retry}
            </button>
          )}
          <button
            className="secondary"
            disabled={busy}
            onClick={() => perform(() => refresh())}
          >
            {t.refresh}
          </button>
        </section>
      );
    else if (automaticOrder && (view === "quote" || view.startsWith("price_")))
      content = (
        <ClientPriceWorkspace
          view={view}
          state={priceState}
          access={access}
          documents={safeReceipt.documents}
          order={order}
          timezone={timezone}
          choices={offeredOptions}
          maxCopies={catalog.shop.max_copies}
          lang={lang}
          busy={busy}
          perform={perform}
          refresh={async () => refresh()}
        />
      );
    else if (view === "quote" || view.startsWith("quote_")) {
      const offered =
        order.quote_status === "quoted" &&
        ["pendiente_revision", "propuesta_alternativa"].includes(order.status);
      const actions =
        view === "quote_accept"
          ? ["approve"]
          : view === "quote_decline"
            ? ["decline"]
            : ["approve", "decline"];
      content = (
        <section className="workspace-section">
          <div className="quote-box">
            <strong className="price">
              {money(order.price_minor, order.currency, lang)}
            </strong>
            <p>
              {t.proposed}:{" "}
              {dateLabel(
                order.proposed_deadline_at ?? order.requested_deadline_at,
                lang,
                timezone,
              )}
            </p>
            <p>{t.payment}</p>
            {order.quote_status === "agreed" && (
              <span className="status">✓ {t.agreed}</span>
            )}
          </div>
          {offered ? (
            access.control ? (
              <>
                <p>
                  {view === "quote_decline"
                    ? es
                      ? "Rechazar este presupuesto cancela el pedido."
                      : "Rejecting this quote cancels the order."
                    : es
                      ? "Revisa el precio y el plazo propuesto. Aceptarlos no inicia la producción."
                      : "Review the price and proposed deadline. Accepting them does not start production."}
                </p>
                <div className="button-row">
                  {actions.map((action) => (
                    <button
                      key={action}
                      className={
                        action === "approve" ? "primary" : "danger-button"
                      }
                      disabled={busy}
                      onClick={() =>
                        perform(async () => {
                          await request(
                            orderPath(access) + `/${action}`,
                            json(
                              {
                                business_id: access.business,
                                order_id: access.order,
                                expected_version: order.version,
                              },
                              privateHeaders(access),
                            ),
                          );
                          await refresh();
                        })
                      }
                    >
                      {action === "approve" ? t.accept : t.decline}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <p className="notice">{t.viewOnly}</p>
            )
          ) : (
            <p className="muted">
              {order.quote_status === "agreed"
                ? t.agreed
                : es
                  ? "No hay un presupuesto pendiente de respuesta."
                  : "There is no quote awaiting a response."}
            </p>
          )}
        </section>
      );
    } else if (view === "received_documents" || view.startsWith("document_"))
      content = (
        <section className="workspace-section">
          <Documents documents={safeReceipt.documents} lang={lang} documentBase={orderPath(access)} documentHeaders={privateHeaders(access)} />
          {["received_documents", "document_retry"].includes(view) &&
            access.control &&
            safeReceipt.documents
              .filter((doc) => !doc.uploaded && doc.status === "quarantined")
              .map((doc) => (
                <div className="retry" key={doc.id}>
                  <label className="field">
                    {t.retry}: {doc.original_name}
                    <input
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      disabled={busy}
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file)
                          setFileMap((map) => ({ ...map, [doc.id]: file }));
                      }}
                    />
                  </label>
                  <button
                    disabled={busy || !fileMap[doc.id]}
                    onClick={() =>
                      perform(async () => {
                        const file = fileMap[doc.id];
                        if (
                          file.size !== doc.size_bytes ||
                          file.name !== doc.original_name ||
                          fileMime(file) !== doc.mime_type
                        )
                          throw new ApiError("FILE_SIZE_MISMATCH", 413);
                        await upload(access, doc, file);
                        await refresh();
                      })
                    }
                  >
                    {t.retry}
                  </button>
                </div>
              ))}
          {view === "document_remove" &&
            (access.control ? (
              <>
                {safeReceipt.documents
                  .filter((doc) => doc.status !== "deleted")
                  .map((doc) => (
                    <button
                      className="danger-button"
                      key={doc.id}
                      disabled={busy}
                      onClick={() =>
                        perform(async () => {
                          await request(
                            orderPath(access) + `/documents/${doc.id}`,
                            {
                              method: "DELETE",
                              headers: privateHeaders(access),
                            },
                          );
                          await refresh();
                        })
                      }
                    >
                      {t.remove}: {doc.original_name}
                    </button>
                  ))}
              </>
            ) : (
              <p>{t.viewOnly}</p>
            ))}
        </section>
      );
    else if (view === "collection")
      content = (
        <section className="workspace-section client-action">
          {dates(order)}
          <p>{es ? "Recogida en establecimiento" : "Collection at shop"}</p>
          <PrivateOrderQr access={access} slug={slug} lang={lang} />
          <OrderAccessActions access={access} slug={slug} lang={lang} />
        </section>
      );
    else if (view === "private_link")
      content = <section className="workspace-section client-action">
        <OrderAccessActions access={access} slug={slug} lang={lang} />
        <PrivateOrderQr access={access} slug={slug} lang={lang} />
      </section>;
    else if (view === "new_order")
      content = (
        <section className="workspace-section">
          <p>
            {es
              ? "Guarda primero el enlace privado. Esta acción limpia la sesión de este navegador; no cancela tu pedido."
              : "Save your private link first. This clears this browser session; it does not cancel your order."}
          </p>
          <button
            className="primary"
            disabled={busy}
            onClick={() => {
              setAccess(null);
              setReceipt(null);
              setFiles([]);
              setFileMap({});
              setFileSettings(new Map());
              setOrderMode("automatic");
              priceState.clear();
              setDeadline("");
              setAttempted(false);
              setSpecialDraft({ print_option_id: "", copies: "1" });
              setError(null);
              setMessage("");
              navigation.home();
              history.replaceState(null, "", location.pathname);
            }}
          >
            {t.newOrder}
          </button>
        </section>
      );
  }
  return (
    <>
      <input
        ref={fileInput}
        type="file"
        multiple
        accept="application/pdf,image/jpeg,image/png"
        hidden
        aria-hidden="true"
        tabIndex={-1}
        data-testid="client-file-picker"
        onChange={(event) => {
          const added = Array.from(event.target.files ?? []);
          event.target.value = "";
          addFiles(added);
        }}
      />
      <OrbitalShell
        key={access?.order ?? "new-order"}
        lang={lang}
        audience="client"
        onContinueManually={() => beginGuided()}
        onNewOrder={newImmediate}
        onOrbitAction={orbitAction}
        visibleOrbitIds={visibleOrbitIds}
        navigation={navigation}
        unifiedOrder={true}
        title={view === "tracking" ? (es ? "Mis pedidos" : "My orders") : navigation.node.label[es ? 0 : 1]}
        busy={busy || immediate.sending}
        toolbar={<>
          <QrLauncher lang={lang} audience="client" onRead={async reference=>{await resolvePrintQr(reference,"client",personalRequest??request);if(reference.kind==="shop")navigation.home();onQrOpen?.(reference,"client");}}/>
          {access ? (
            <button
              className="toolbar-button"
              disabled={busy}
              onClick={() => perform(() => refresh())}
            >
              {t.refresh}
            </button>
          ) : null}
        </>}
        notice={
          <>
            <ErrorNotice error={error} lang={lang} />
            {message && (
              <div role="status" className="notice">
                {message}
              </div>
            )}
          </>
        }
      >
        {content}
      </OrbitalShell>
    </>
  );
}

export function Documents({
  documents,
  lang,
  onDownload,
  documentBase,
  documentHeaders,
}: {
  documents: Document[];
  lang: Lang;
  onDownload?: (doc: Document) => void;
  documentBase?: string;
  documentHeaders?: Record<string,string>;
}) {
  const t = words[lang];
  return (
    <section className="documents">
      <h3>{t.files}</h3>
      {documents.map((doc) => {
        const expired = Boolean(doc.expires_at && Date.parse(doc.expires_at) <= Date.now());
        return (
        <div className="document" key={doc.id}>
          <div>
            <strong>{doc.original_name}</strong>
            <small>{(doc.size_bytes / 1048576).toFixed(2)} MB</small>
          </div>
          {documentBase&&documentHeaders&&doc.uploaded&&!expired&&doc.status!=="deleted"&&<SafeDocumentPreview path={documentBase+`/documents/${doc.id}`} headers={documentHeaders} lang={lang}/>}
          <div>
            {!(documentBase&&documentHeaders&&doc.uploaded&&!expired&&doc.status!=="deleted")&&<span className={`file-status ${expired ? "deleted" : doc.status}`}>
              {expired ? (lang === "es" ? "Archivo caducado" : "File expired") : doc.status === "validated"
                ? t.readyFile
                : doc.status === "rejected"
                  ? t.rejectedFile
                  : doc.status === "deleted"
                    ? t.deleted
                    : doc.uploaded
                      ? t.quarantine
                      : t.waitingUpload}
            </span>}
            {doc.status === "validated" &&
              doc.uploaded &&
              doc.expires_at &&
              Date.parse(doc.expires_at) > Date.now() &&
              onDownload && (
                <button onClick={() => onDownload(doc)}>
                  {lang === "es" ? "Descargar" : "Download"}
                </button>
              )}
          </div>
        </div>
      ); })}
      {!(documentBase&&documentHeaders)&&documents.some((doc) => doc.status === "quarantined") && (
        <p className="notice warning">{t.noScanner}</p>
      )}
    </section>
  );
}
