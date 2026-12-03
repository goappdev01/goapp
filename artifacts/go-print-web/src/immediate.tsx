import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type {
  OperationPrice,
  PrintProduct,
  PrintOption,
  PrintLayoutSettings,
} from "@workspace/api-zod/go-print";
import {printLayoutSettingsSchema} from '@workspace/api-zod/go-print';
import type {PreviewReceipt} from './document-preview';
import {
  ApiError,
  businessPath,
  json,
  orderPath,
  privateHeaders,
  request,
} from "./api";
import { OrderAccessActions, PrivateOrderQr } from "./order-access";
import { SafeDocumentPreview } from "./document-preview";
import {
  GuidedOrder,
  fileMime,
  orderSheetErrors,
  appendDraftFiles,
} from "./guided-order";
import type { DocumentSettingDraft } from "./client-pricing";
import type {
  Catalog,
  Document,
  Lang,
  PrivateAccess,
  Receipt,
  TrackingOrder,
} from "./types";
import { ErrorNotice } from "./shared";
import { money } from "./i18n";
function unitLabel(unit: string, lang: Lang) {
  return (
    (lang === "es"
      ? {
          printed_side: "cara impresa",
          physical_sheet: "hoja física",
          copy: "copia",
          item: "unidad",
        }
      : {
          printed_side: "printed side",
          physical_sheet: "physical sheet",
          copy: "copy",
          item: "item",
        })[unit as "printed_side" | "physical_sheet" | "copy" | "item"] ?? unit
  );
}
export function ImmediatePriceBreakdown({
  line,
  lang,
}: {
  line: OperationPrice["lines"][number];
  lang: Lang;
}) {
  const es = lang === "es";
  return (
    <details className="sheet-extra">
      <summary>
        {es ? "Desglose" : "Breakdown"} · {line.page_count}{" "}
        {es
          ? line.page_count === 1
            ? "página"
            : "páginas"
          : line.page_count === 1
            ? "page"
            : "pages"}{" "}
        · {line.printed_sides}{" "}
        {es
          ? line.printed_sides === 1
            ? "cara"
            : "caras"
          : line.printed_sides === 1
            ? "side"
            : "sides"}{" "}
        · {line.physical_sheets}{" "}
        {es
          ? line.physical_sheets === 1
            ? "hoja"
            : "hojas"
          : line.physical_sheets === 1
            ? "sheet"
            : "sheets"}
      </summary>
      <p>
        {line.options_snapshot.paper_type}
        {line.options_snapshot.grammage
          ? ` · ${line.options_snapshot.grammage} g/m²`
          : ""}
      </p>
      {line.base_snapshot && (
        <p>
          {es ? "Impresión básica" : "Basic printing"}:{" "}
          {line.base_snapshot.billable_units} ×{" "}
          {money(
            line.base_snapshot.tariff_snapshot.unit_price_minor,
            "EUR",
            lang,
          )}
          /{unitLabel(line.base_snapshot.tariff_snapshot.billing_unit, lang)} ={" "}
          {money(line.base_snapshot.line_total_minor, "EUR", lang)}
        </p>
      )}
      {line.charges.map((charge) => (
        <p key={charge.product_snapshot.id}>
          {charge.product_snapshot.name}: {charge.quantity} ×{" "}
          {money(charge.product_snapshot.unit_price_minor, "EUR", lang)}/
          {unitLabel(charge.product_snapshot.billing_unit, lang)} ={" "}
          {money(charge.total_minor, "EUR", lang)}
        </p>
      ))}
    </details>
  );
}

export type PublicProducts = {
  business_id: string;
  version: number;
  products: PrintProduct[];
  product_options: { product_id: string; option_id: string }[];
  simulation_available: boolean;
  formats?: {name:string;width_mm:number;height_mm:number}[];
};
export type ImmediateView = {
  order: TrackingOrder;
  state: "draft" | "submitted" | "abandoned";
  price: OperationPrice | null;
  calculation_hash: string | null;
  can_confirm: boolean;
  fixture_only: boolean;
  fixture_documents: string[];
  reason: string | null;
  accepted_snapshot: OperationPrice | null;
  jobs: { id: string; document_id: string; state: string }[];
  review?:import("@workspace/api-zod/go-print").OrderReview;
};
export const immediatePath = (
  access: Pick<PrivateAccess, "business" | "order">,
) => businessPath(access.business) + `/immediate/${access.order}`;
const pendingWords = (lang: Lang) =>
  lang === "es"
    ? "Documento pendiente de análisis seguro. No se puede cerrar el precio ni imprimir."
    : "Document awaiting safe analysis. A fixed price and printing are blocked.";
export function jobStateLabel(state: string, lang: Lang) {
  const es = lang === "es";
  return (
    (
      {
        pending: es ? "Pendiente" : "Pending",
        enqueued: es ? "Enviado a cola" : "Sent to queue",
        processing: es ? "Procesando" : "Processing",
        completed: es ? "Completado por la cola" : "Completed by the queue",
        error: es ? "Error: requiere revisión" : "Error: review required",
        uncertain: es
          ? "Resultado sin verificar: revisar antes de repetir"
          : "Unverified result: check before retrying",
      } as Record<string, string>
    )[state] ?? (es ? "Pendiente" : "Pending")
  );
}
export function immediateFailure(error: unknown, lang: Lang) {
  const es = lang === "es",
    code = error instanceof ApiError ? error.code : "";
  return (
    (
      {
        PRINT_PRICE_CHANGED: es
          ? "El precio ha cambiado. Revisa el nuevo total y pulsa GO para aceptarlo."
          : "The price changed. Review the new total and press GO to accept it.",
        PRINT_VERSION_CONFLICT: es
          ? "El pedido se ha actualizado. Revisa las opciones antes de confirmar."
          : "The order changed. Review the selections before confirming.",
        PRINT_RESULT_CHANGED: es
          ? "La composición ha cambiado. Revisa el resultado actualizado antes de confirmar."
          : "The layout changed. Review the updated result before confirming.",
        PRINT_RESULT_NOT_READY: es
          ? "La composición segura todavía no está lista. Conservamos tus ajustes."
          : "The safe paper layout is not ready yet. Your settings are preserved.",
        PRINT_CROP_CONFIRMATION_REQUIRED: es
          ? "Corrige el posible recorte o confirma que lo aceptas."
          : "Correct the possible cropping or confirm you accept it.",
        DOCUMENT_NOT_VALIDATED: pendingWords(lang),
        INVALID_PRINT_PAGE_RANGE: es ? "Revisa el intervalo de páginas seleccionado." : "Check the selected page range.",
        PAGE_SELECTION_UNAVAILABLE: es ? "Este pedido no admite intervalos de páginas." : "This order does not support page ranges.",
        PRINT_TARIFF_MISSING: es
          ? "Esta modalidad no tiene una tarifa disponible."
          : "This selection has no available rate.",
        PRODUCT_UNAVAILABLE: es
          ? "El producto seleccionado ya no está disponible. Revisa la selección."
          : "The selected product is no longer available. Review your selection.",
        IMMEDIATE_DRAFT_EXPIRED: es
          ? "La sesión del pedido ha caducado. Vuelve a preparar los archivos."
          : "The draft expired. Prepare your files again.",
      } as Record<string, string>
    )[code] ??
    (es
      ? "No se ha completado la operación. Conservamos la hoja; puedes volver a intentarlo."
      : "The operation did not complete. Your sheet is preserved; please try again.")
  );
}

export function useImmediateOrder(input: {
  catalog: Catalog | null;
  products: PublicProducts | null;
  options: PrintOption[];
  files: File[];
  settings: DocumentSettingDraft[];
  lang: Lang;
  enabled: boolean;
  clear(): void;
  sent(access: PrivateAccess, view: ImmediateView): void;
  refreshCatalog?(): Promise<void>;
}) {
  const [view, setView] = useState<ImmediateView | null>(null),
    [preparing, setPreparing] = useState(false),
    [sending, setSending] = useState(false),
    [error, setError] = useState<unknown>(null),
    [attempted, setAttempted] = useState(false),
    [items, setItems] = useState<Record<string, string>>({}),
    [retry, setRetry] = useState(0),
    [pricedSignature, setPricedSignature] = useState("");
  const [cropConsent,setCropConsent]=useState(false),resultPages=useRef(new Map<string,PreviewReceipt[]>());
  const fileIds = useRef(new WeakMap<File, number>()),
    counter = useRef(0),
    serial = useRef(Promise.resolve()),
    latest = useRef(0),
    inFlight = useRef(false);
  const draft = useRef<{
    access: PrivateAccess;
    documents: Document[];
    files: string;
    selection: string;
    submitted: boolean;
    uploaded: Set<string>;
  } | null>(null);
  const fileKey = input.files
    .map((file) => {
      if (!fileIds.current.has(file))
        fileIds.current.set(file, ++counter.current);
      return fileIds.current.get(file);
    })
    .join(",");
  const selectionKey = JSON.stringify({ settings: input.settings, items });
  const latestFiles = useRef(fileKey);
  latestFiles.current = fileKey;
  const signature = `${fileKey}:${selectionKey}`;
  const itemsPayload = () =>
    Object.entries(items)
      .filter(([, q]) => Number(q) > 0)
      .map(([product_id, q]) => ({ product_id, quantity: Number(q) }));
  const valid = Boolean(
    input.settings.every(s=>printLayoutSettingsSchema.safeParse(s.layout??{}).success)&&
    input.settings.every((s) => Boolean(s.orientation)) &&
    Object.values(items).every(
      (q) => /^(0|[1-9]\d{0,4})$/.test(q) && Number(q) <= 10000,
    ) &&
    input.catalog &&
    orderSheetErrors(
      input.files,
      input.settings,
      input.options,
      "",
      input.catalog.shop.max_copies,
      input.lang,
      true,
    ).valid,
  );
  async function abandon() {
    const current = draft.current;
    draft.current = null;
    resultPages.current.clear();setCropConsent(false);
    if (current && !current.submitted)
      await request(
        immediatePath(current.access) + "/abandon",
        json({}, privateHeaders(current.access)),
      ).catch(() => {});
  }
  useEffect(() => {
    const generation = ++latest.current;
    setView(null);
    setError(null);
    if (!input.enabled || !valid) {
      setPreparing(false);
      if (!input.files.length) void abandon();
      return;
    }
    setPreparing(true);
    const timer = setTimeout(() => {
      serial.current = serial.current
        .catch(() => {})
        .then(async () => {
          if (generation !== latest.current) return;
          try {
            const current = input,
              catalog = current.catalog!;
            if (draft.current?.files !== fileKey) {
              if(draft.current&&!draft.current.submitted){
                const d=draft.current,oldIds=d.files.split(","),previous=await request<ImmediateView>(immediatePath(d.access),{headers:privateHeaders(d.access)});
                const result=await request<{documents:Document[]}>(immediatePath(d.access)+"/documents",json({expected_version:previous.order.version,documents:current.files.map((f,i)=>{const oldIndex=oldIds.indexOf(String(fileIds.current.get(f))),setting=current.settings[i];return {...(oldIndex>=0?{document_id:d.documents[oldIndex].id}:{client_key:String(fileIds.current.get(f)),original_name:f.name,mime_type:fileMime(f),size_bytes:f.size}),print_option_id:setting.print_option_id,copies:Number(setting.copies),product_ids:setting.product_ids??[],orientation:setting.orientation??"portrait",...(setting.layout?{layout:setting.layout}:{}),...(setting.sides==="double"?{duplex_binding:setting.duplex_binding??"long_edge"}:{})};}),items:itemsPayload()},privateHeaders(d.access)));
                d.documents=result.documents;d.files=fileKey;d.selection=selectionKey;
              }else{
              const result = await request<Receipt>(
                businessPath(catalog.shop.business_id) + "/immediate/drafts",
                json({
                  business_id: catalog.shop.business_id,
                  language: current.lang,
                  documents: current.files.map((f, i) => ({
                    original_name: f.name,
                    mime_type: fileMime(f),
                    size_bytes: f.size,
                    print_option_id: current.settings[i].print_option_id,
                    copies: Number(current.settings[i].copies),
                    product_ids: current.settings[i].product_ids ?? [],
                    orientation: current.settings[i].orientation ?? "portrait",
                    ...(current.settings[i].layout?{layout:current.settings[i].layout}:{}),
                    ...(current.settings[i].sides === "double"
                      ? {
                          duplex_binding:
                            current.settings[i].duplex_binding ?? "long_edge",
                        }
                      : {}),
                  })),
                  items: itemsPayload(),
                }),
              );
              const access: PrivateAccess = {
                business: catalog.shop.business_id,
                order: result.order.id,
                token: result.tracking_token,
                control: result.upload_token,
                pickup: result.pickup_code,
                lang: current.lang,
              };
              draft.current = {
                access,
                documents: result.documents,
                files: fileKey,
                selection: selectionKey,
                submitted: false,
                uploaded: new Set(),
              };
              }
            } else if (draft.current.selection !== selectionKey) {
              const d = draft.current,
                previous = await request<ImmediateView>(
                  immediatePath(d.access),
                  { headers: privateHeaders(d.access) },
                );
              await request(
                immediatePath(d.access) + "/selection",
                json(
                  {
                    expected_version: previous.order.version,
                    lines: d.documents.map((doc, i) => ({
                      document_id: doc.id,
                      print_option_id: current.settings[i].print_option_id,
                      copies: Number(current.settings[i].copies),
                      product_ids: current.settings[i].product_ids ?? [],
                      orientation:
                        current.settings[i].orientation ?? "portrait",
                      ...(current.settings[i].layout?{layout:current.settings[i].layout}:{}),
                      ...(current.settings[i].sides === "double"
                        ? {
                            duplex_binding:
                              current.settings[i].duplex_binding ?? "long_edge",
                          }
                        : {}),
                    })),
                    items: itemsPayload(),
                  },
                  privateHeaders(d.access),
                ),
              );
              d.selection = selectionKey;
            }
            const d = draft.current!;
            // Successful uploads are never repeated when changing options or retrying.
            for (const [index, document] of d.documents.entries())
              if (!d.uploaded.has(document.id)) {
                await request(
                  orderPath(d.access) + `/documents/${document.id}`,
                  {
                    method: "PUT",
                    headers: {
                      ...privateHeaders(d.access),
                      "Content-Type": fileMime(current.files[index]),
                    },
                    body: current.files[index],
                  },
                );
                d.uploaded.add(document.id);
              }
            const next = await request<ImmediateView>(immediatePath(d.access), {
              headers: privateHeaders(d.access),
            });
            if (generation === latest.current) {
              setView(next);
              setPricedSignature(signature);
              setPreparing(false);
            }
          } catch (e) {
            if (generation === latest.current) {
              setError(e);
              setPreparing(false);
            }
          }
        });
    }, 450);
    return () => clearTimeout(timer);
  }, [
    signature,
    input.enabled,
    valid,
    input.catalog?.shop.business_id,
    input.products?.version,
    retry,
  ]);
  useEffect(()=>{
    setCropConsent(false);
  },[signature]);
  useEffect(()=>{
    if(!input.enabled||!view||view.reason!=="DOCUMENT_NOT_VALIDATED"||!draft.current||pricedSignature!==signature)return;
    const current=draft.current,generation=latest.current;let alive=true,timer:ReturnType<typeof setTimeout>|undefined,attempts=0;
    const update=async()=>{try{const next=await request<ImmediateView>(immediatePath(current.access),{headers:privateHeaders(current.access)});if(alive&&generation===latest.current&&draft.current===current){setView(next);if(next.reason==="DOCUMENT_NOT_VALIDATED"&&++attempts<80)timer=setTimeout(()=>void update(),15000);}}catch{if(alive&&++attempts<80)timer=setTimeout(()=>void update(),15000);}};
    timer=setTimeout(()=>void update(),15000);return()=>{alive=false;if(timer)clearTimeout(timer);};
  },[view?.reason,input.enabled,signature,pricedSignature]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    setAttempted(true);
    if (
      !valid ||
      preparing ||
      !draft.current ||
      !view ||
      inFlight.current ||
      pricedSignature !== signature ||
      draft.current.selection !== selectionKey ||
      draft.current.files !== fileKey
    )
      return;
    inFlight.current = true;
    setSending(true);
    setError(null);
    try {
      const d = draft.current;
      await request(
        immediatePath(d.access) + "/submit",
        json(
          {
            expected_version: view.order.version,
            calculation_hash: view.calculation_hash,
            expected_total_minor: view.price?.total_minor ?? null,
            ...(view.review?.print_result?{review_confirmation_hash:view.review.print_result.confirmation_hash,accept_crop:cropConsent,preview_receipts:d.documents.map(doc=>({document_id:doc.id,tokens:(resultPages.current.get(doc.id)??[]).map(p=>p.token)}))}:{}),
          },
          privateHeaders(d.access),
        ),
      );
      d.submitted = true;
      const next = await request<ImmediateView>(immediatePath(d.access), {
        headers: privateHeaders(d.access),
      });
      input.sent(d.access, next);
      draft.current = null;
      setView(null);
      setItems({});
      resultPages.current.clear();setCropConsent(false);
      setAttempted(false);
      input.clear();
    } catch (e) {
      setError(e);
      if (draft.current) {
        const next = await request<ImmediateView>(
          immediatePath(draft.current.access),
          { headers: privateHeaders(draft.current.access) },
        ).catch(() => null);
        setView(next);
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  }
  function reset() {
    ++latest.current;
    void abandon();
    setView(null);
    setItems({});
    setAttempted(false);
    setError(null);
    input.clear();
  }
  return {
    view: pricedSignature === signature ? view : null,
    cropConsent,setCropConsent,
    recordResultPage:(document:string,page:PreviewReceipt)=>{resultPages.current.set(document,[...(resultPages.current.get(document)??[]).filter(p=>p.page!==page.page),page]);},
    documentPreviews: draft.current?.files===fileKey?draft.current.documents.map(d=>({path:orderPath(draft.current!.access)+`/documents/${d.id}`,headers:privateHeaders(draft.current!.access)})):[],
    reviewAccess:draft.current?.files===fileKey?{path:orderPath(draft.current.access),headers:privateHeaders(draft.current.access)}:null,
    refresh:async()=>{const d=draft.current;if(!d)return;const value=await request<ImmediateView>(immediatePath(d.access),{headers:privateHeaders(d.access)});if(d===draft.current&&d.files===latestFiles.current)setView(value);},
    preparing,
    sending,
    error,
    attempted,
    items,
    setItems,
    submit,
    reset,
    retry: async () => {
      try {
        await input.refreshCatalog?.();
        setAttempted(true);
        setRetry((value) => value + 1);
      } catch (e) {
        setError(e);
      }
    },
  };
}
export type ImmediateController = ReturnType<typeof useImmediateOrder>;
export function ImmediateSheet({
  catalog,
  products,
  baseOptions,
  files,
  settings,
  controller,
  lang,
  onFiles,
  onRemove,
  onSetting,
}: {
  catalog: Catalog;
  products: PublicProducts | null;
  baseOptions: PrintOption[];
  files: File[];
  settings: DocumentSettingDraft[];
  controller: ImmediateController;
  lang: Lang;
  onFiles(files: File[]): void;
  onRemove(file: File): void;
  onSetting(index: number, patch: Partial<DocumentSettingDraft>): void;
}) {
  const es = lang === "es",
    c = controller;
  const complete =
      products?.products.filter((p) => p.pricing_kind === "complete") ?? [],
    supplements =
      products?.products.filter((p) => p.pricing_kind === "supplement") ?? [],
    independent =
      products?.products.filter((p) => p.pricing_kind === "independent") ?? [];
  const allOptions = [
    ...baseOptions,
    ...catalog.options.filter((option) =>
      products?.product_options.some(
        (m) =>
          m.option_id === option.id &&
          complete.some((p) => p.id === m.product_id),
      ),
    ),
  ].filter((v, i, a) => a.findIndex((o) => o.id === v.id) === i);
  const documentOptions = (index: number) => {
    const selected = settings[index]?.product_ids?.find((id) =>
      complete.some((p) => p.id === id),
    );
    return selected
      ? allOptions.filter((o) =>
          products?.product_options.some(
            (m) => m.product_id === selected && m.option_id === o.id,
          ),
        )
      : baseOptions;
  };
  return (
    <>
      <GuidedOrder
        lang={lang}
        files={files}
        settings={settings}
        options={allOptions}
        documentOptions={documentOptions}
        shop={catalog.shop}
        mode="automatic"
        deadline=""
        immediate
        busy={c.sending}
        preparing={c.preparing}
        attempted={c.attempted}
        onDeadline={() => {}}
        onMode={() => {}}
        onFiles={onFiles}
        onRemove={onRemove}
        onSetting={onSetting}
        onSubmit={c.submit}
        totalMinor={!c.preparing ? c.view?.price?.total_minor : undefined}
        linePrices={
          !c.preparing
            ? c.view?.price?.lines.map((line) => line.line_total_minor)
            : undefined
        }
        onFixture={
          products?.simulation_available
            ? async () => {
                const response = await fetch("/__demo/blank.pdf", {
                  cache: "no-store",
                  credentials: "omit",
                });
                if (response.ok)
                  onFiles([
                    new File(
                      [await response.blob()],
                      "Documento-ficticio-en-blanco.pdf",
                      { type: "application/pdf" },
                    ),
                  ]);
              }
            : undefined
        }
        statusNotice={
          <>
            {c.error && (
              <div className="notice error" role="alert">
                {immediateFailure(c.error, lang)}
                <button
                  type="button"
                  disabled={c.preparing || c.sending}
                  onClick={c.retry}
                >
                  {es ? "Reintentar preparación" : "Retry preparation"}
                </button>
              </div>
            )}
            {c.view?.fixture_only && (
              <p className="notice warning">
                {es
                  ? "Documento ficticio autorizado solo para simulación. El precio usa tus tarifas; no se enviará a una impresora física."
                  : "Fictional document authorised for simulation only. The price uses your rates; it cannot reach a physical printer."}
              </p>
            )}
            {c.view?.reason && c.view.reason !== "DOCUMENT_NOT_VALIDATED" && (
              <p className="notice warning">
                {immediateFailure(new ApiError(c.view.reason, 409), lang)}{" "}
                <button type="button" onClick={c.retry}>
                  {es ? "Actualizar modalidades" : "Refresh available options"}
                </button>
              </p>
            )}
            {c.preparing && (
              <p role="status">
                {es
                  ? "Preparando el precio de forma segura…"
                  : "Preparing your price safely…"}
              </p>
            )}
          </>
        }
        documentExtras={(index) => {
          const ids = settings[index].product_ids ?? [],
            fixtureId = c.view?.fixture_documents.find(
              (id) =>
                c.view?.price?.lines.findIndex(
                  (line) => line.document_id === id,
                ) === index,
            );
          const pricedLine = c.view?.price?.lines[index];
          return (
            <>
              <fieldset className="compact-checks">
                <legend>{es ? "Orientación" : "Orientation"}</legend>
                {(["portrait", "landscape"] as const).map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={settings[index].orientation === value}
                    disabled={c.sending}
                    onClick={() => onSetting(index, { orientation: value })}
                  >
                    {value === "portrait"
                      ? es
                        ? "Vertical"
                        : "Portrait"
                      : es
                        ? "Horizontal"
                        : "Landscape"}
                  </button>
                ))}
              </fieldset>
              {c.attempted && !settings[index].orientation && (
                <small className="sheet-error">
                  {es ? "Selecciona la orientación" : "Select orientation"}
                </small>
              )}
              {settings[index].sides === "double" && (
                <fieldset className="compact-checks">
                  <legend>
                    {es ? "Volteo de doble cara" : "Duplex binding"}
                  </legend>
                  {(["long_edge", "short_edge"] as const).map((value) => (
                    <button
                      type="button"
                      key={value}
                      aria-pressed={
                        (settings[index].duplex_binding ?? "long_edge") ===
                        value
                      }
                      disabled={c.sending}
                      onClick={() =>
                        onSetting(index, { duplex_binding: value })
                      }
                    >
                      {value === "long_edge"
                        ? es
                          ? "Borde largo"
                          : "Long edge"
                        : es
                          ? "Borde corto"
                          : "Short edge"}
                    </button>
                  ))}
                </fieldset>
              )}
              {fixtureId ? (
                <figure
                  className="safe-thumbnail"
                  aria-label={
                    es
                      ? "Miniatura del documento ficticio en blanco"
                      : "Blank test document thumbnail"
                  }
                >
                  <span />
                  <figcaption>
                    {es
                      ? "Documento ficticio · 1 página en blanco"
                      : "Test document · 1 blank page"}
                  </figcaption>
                </figure>
              ) : c.documentPreviews?.[index] ? <SafeDocumentPreview {...c.documentPreviews[index]} lang={lang}/> : (
                <p className="muted">
                  {es
                    ? "Vista previa bloqueada hasta completar el análisis seguro."
                    : "Preview blocked until safe analysis is complete."}
                </p>
              )}
              {complete.length > 0 && (
                <label className="field">
                  {es ? "Producto de impresión" : "Print product"}
                  <select
                    value={
                      ids.find((id) => complete.some((p) => p.id === id)) ?? ""
                    }
                    disabled={c.sending}
                    onChange={(e) =>
                      onSetting(index, {
                        product_ids: [
                          ...ids.filter(
                            (id) => !complete.some((p) => p.id === id),
                          ),
                          ...(e.target.value ? [e.target.value] : []),
                        ],
                        print_option_id: "",
                        paper_size: undefined,
                        color_mode: undefined,
                        sides: undefined,
                        paper_type: undefined,
                      })
                    }
                  >
                    <option value="">
                      {es ? "Impresión básica" : "Basic printing"}
                    </option>
                    {complete.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.grammage ? ` · ${p.grammage} g/m²` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {supplements.length > 0 && (
                <details>
                  <summary>
                    {es ? "Suplementos disponibles" : "Available supplements"}
                  </summary>
                  {supplements.map((p) => (
                    <label className="check-line" key={p.id}>
                      <input
                        type="checkbox"
                        checked={ids.includes(p.id)}
                        disabled={c.sending}
                        onChange={(e) =>
                          onSetting(index, {
                            product_ids: e.target.checked
                              ? [...ids, p.id]
                              : ids.filter((id) => id !== p.id),
                          })
                        }
                      />
                      {p.name}
                      {p.grammage ? ` · ${p.grammage} g/m²` : ""}
                    </label>
                  ))}
                </details>
              )}
              {pricedLine && Number.isInteger(pricedLine.page_count) && (
                <ImmediatePriceBreakdown line={pricedLine} lang={lang} />
              )}
            </>
          );
        }}
        additionalItems={
          independent.length > 0 ? (
            <details className="sheet-extra">
              <summary>{es ? "Otros productos" : "Other products"}</summary>
              {independent.map((p) => (
                <label className="field" key={p.id}>
                  {p.name} · {money(p.unit_price_minor, "EUR", lang)}/
                  {es ? "unidad" : "item"}
                  <input
                    type="number"
                    min="0"
                    max="10000"
                    step="1"
                    value={c.items[p.id] ?? "0"}
                    aria-invalid={
                      !/^(0|[1-9]\d{0,4})$/.test(c.items[p.id] ?? "0") ||
                      Number(c.items[p.id] ?? 0) > 10000
                    }
                    disabled={c.sending}
                    onChange={(e) =>
                      c.setItems((v) => ({ ...v, [p.id]: e.target.value }))
                    }
                  />
                  {(!/^(0|[1-9]\d{0,4})$/.test(c.items[p.id] ?? "0") ||
                    Number(c.items[p.id] ?? 0) > 10000) && (
                    <small className="sheet-error">
                      {es
                        ? "Indica una cantidad entera entre 0 y 10000."
                        : "Enter a whole quantity from 0 to 10000."}
                    </small>
                  )}
                </label>
              ))}
            </details>
          ) : undefined
        }
      />
      {c.view?.price && (
        <small>
          {es
            ? "Al pulsar GO aceptas el importe mostrado. La disponibilidad la confirma el establecimiento."
            : "Pressing GO accepts the displayed total. The shop confirms availability."}
        </small>
      )}
    </>
  );
}
export function ImmediateTracking({
  access,
  view,
  lang,
  slug,
  refresh,
}: {
  access: PrivateAccess;
  view: ImmediateView;
  lang: Lang;
  slug: string;
  refresh(): void;
}) {
  const es = lang === "es";
  return (
    <section className="workspace-section">
      <h2>{es ? "Imprimir ahora" : "Print now"}</h2>
      <p className="notice">
        {view.accepted_snapshot
          ? es
            ? "Pedido recibido con importe aceptado. El establecimiento revisa y autoriza la impresión."
            : "Order received with accepted price. The shop reviews and authorises printing."
          : pendingWords(lang)}
      </p>
      {view.fixture_only && (
        <p className="notice warning">
          {es
            ? "Simulación con documento ficticio. Sin impresión física."
            : "Fictional document simulation. No physical printing."}
        </p>
      )}
      {view.price && (
        <>
          <strong>{money(view.price.total_minor, "EUR", lang)}</strong>
          <ul>
            {view.price.lines.map((line) => (
              <li key={line.document_id}>
                {line.options_snapshot.paper_size} · {line.copies}{" "}
                {es ? "copias" : "copies"} · {line.printed_sides}{" "}
                {es ? "caras" : "sides"} · {line.physical_sheets}{" "}
                {es ? "hojas" : "sheets"} —{" "}
                {money(line.line_total_minor, "EUR", lang)}
              </li>
            ))}
          </ul>
        </>
      )}
      {view.jobs.map((job) => (
        <p key={job.id}>{jobStateLabel(job.state, lang)}</p>
      ))}
      <button onClick={refresh}>
        {es ? "Actualizar estado" : "Refresh status"}
      </button>
      <OrderAccessActions access={access} slug={slug} lang={lang} />
      <PrivateOrderQr access={access} slug={slug} lang={lang} />
      <p>{es ? "Pago en el establecimiento" : "Pay at the shop"}</p>
    </section>
  );
}
