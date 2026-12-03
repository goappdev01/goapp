import {CompactPrintChoices} from './compact-print-options';
import {DocumentSummaryBlocks} from './document-summary';
import type { PrintOption, PrintShop } from "@workspace/api-zod/go-print";
import { clientOrbitTree, type OrbitNode } from "./orbit-model";
import {
  appendDraftFiles,
  changePrintingChoice,
  printingChoices,
  orderSheetErrors,
} from "./guided-order";
import {
  ImmediatePriceBreakdown,
  immediateFailure,
  type ImmediateController,
  type PublicProducts,
} from "./immediate";
import type { DocumentSettingDraft } from "./client-pricing";
import { money } from "./i18n";
import { ApiError, parsePrivateLink } from "./api";
import type { Lang } from "./types";
import {resultFailure,resultWarning} from './print-result-labels';

export function clientActionTree(
  modes: readonly ("black_white" | "color")[],
  automatic: boolean,
): OrbitNode {
  const tree = clientOrbitTree(false, modes, automatic);
  const tracking = tree.children!.find((n) => n.id === "tracking")!;
  tracking.children = clientOrbitTree(true, modes, automatic).children;
  tree.children!.find((n) => n.id === "deadline")!.children = tracking.children;
  tree.children!.find(n => n.id === "review")!.children!.push({
    id: "collection_prepare", label: ["Preparar recogida", "Prepare collection"], icon: "clock", tone: "green",
  });
  return tree;
}
export function clientAction(id: string, documents: number, orders: number) {
  if (id === "documents") return documents ? "documents" : "pick";
  if (["options", "copies", "review"].includes(id))
    return documents ? id : "none";
  if (id === "tracking") return orders ? "tracking" : "none";
  if (id === "deadline") return orders ? "deadline" : "none";
  return "none";
}
export function parseClientTrackingLink(
  value: string,
  origin: string,
  slug: string,
  business: string,
) {
  let url: URL;
  try {
    url = new URL(value, origin);
  } catch {
    throw new ApiError("INVALID_PRIVATE_LINK", 400);
  }
  if (
    url.origin !== origin ||
    url.pathname.replace(/\/$/, "") !== `/imprimir/${slug}`
  )
    throw new ApiError("INVALID_PRIVATE_LINK", 400);
  const access = parsePrivateLink(url.hash);
  if (!access || access.business !== business)
    throw new ApiError("INVALID_PRIVATE_LINK", 400);
  return access;
}
export function appendSessionFiles<
  T extends Pick<File, "name" | "size" | "type"> & { lastModified?: number },
>(
  current: T[],
  added: T[],
  shop?: Pick<PrintShop, "max_files" | "max_file_bytes" | "max_order_bytes">,
) {
  const key = (f: T) =>
    JSON.stringify([f.name, f.size, f.type, f.lastModified ?? null]);
  const seen = new Set(current.map(key));
  return appendDraftFiles(
    current,
    added.filter((f) => {
      const id = key(f);
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    }),
    shop,
  );
}
export function selectedSessionIndex<T>(files: T[], selected: T | null) {
  const found = selected === null ? -1 : files.indexOf(selected);
  return found < 0 ? 0 : found;
}
export function immediateDocumentOptions(
  options: PrintOption[],
  products: PublicProducts | null,
  draft: DocumentSettingDraft,
) {
  const complete =
    products?.products.filter(
      (p) => p.active && !p.retired && p.pricing_kind === "complete",
    ) ?? [];
  const selected = draft.product_ids?.find((id) =>
    complete.some((p) => p.id === id),
  );
  const extra = new Set(
    products?.product_options.map((m) => m.option_id) ?? [],
  );
  return options.filter(
    (o) =>
      o.active &&
      (selected
        ? products?.product_options.some(
            (m) => m.option_id === o.id && m.product_id === selected,
          )
        : !extra.has(o.id)),
  );
}
export function defaultDocumentSetting(options:PrintOption[],products:PublicProducts|null):DocumentSettingDraft{
 const basic=immediateDocumentOptions(options,products,{print_option_id:"",copies:"1"});
 const score=(o:PrintOption)=>(o.options.paper_size==="A4"?0:4)+(o.options.color_mode==="black_white"?0:2)+(o.options.sides==="single"?0:1);
 const selected=[...basic].sort((a,b)=>score(a)-score(b)||a.id.localeCompare(b.id))[0];
 return {print_option_id:selected?.id??"",copies:"1",orientation:"portrait",product_ids:[],...(selected?.options.sides==="double"?{duplex_binding:"long_edge" as const}:{})};
}
export function SessionDocumentPicker({
  files,
  index,
  lang,
  onSelect,
}: {
  files: File[];
  index: number;
  lang: Lang;
  onSelect(index: number): void;
}) {
  if (!files.length) return null;
  if (files.length === 1)
    return <h2 className="session-document-name">{files[0].name}</h2>;
  return (
    <div
      className="session-document-picker"
      role="group"
      aria-label={
        lang === "es" ? "Documento seleccionado" : "Selected document"
      }
    >
      {files.map((f, i) => (
        <button
          type="button"
          key={i}
          aria-pressed={i === index}
          onClick={() => onSelect(i)}
        >
          {f.name}
        </button>
      ))}
    </div>
  );
}
export function ClientDocuments({
  files,
  index,
  lang,
  onSelect,
  onRemove,
  onAdd,
  onFixture,
  onOptions,
}: {
  files: File[];
  index: number;
  lang: Lang;
  onSelect(index: number): void;
  onRemove(file: File): void;
  onAdd(): void;
  onFixture?(): void;
  onOptions?(index: number): void;
}) {
  if (!files.length) return null;
  const es = lang === "es";
  return (
    <section
      className="client-action client-document-list"
      aria-label={es ? "Documentos de la sesión" : "Session documents"}
    >
      {files.map((f, i) => (
        <article key={i}>
          <button
            type="button"
            aria-pressed={i === index}
            onClick={() => onSelect(i)}
          >
            {f.name}
          </button>
          {onOptions && <button type="button" onClick={() => onOptions(i)}>{es ? "Opciones" : "Options"}</button>}
          <button
            type="button"
            aria-label={`${es ? "Eliminar" : "Remove"}: ${f.name}`}
            onClick={() => onRemove(f)}
          >
            {es ? "Eliminar" : "Remove"}
          </button>
        </article>
      ))}
      <button type="button" onClick={onAdd}>
        {es ? "Añadir documentos" : "Add documents"}
      </button>
      {onFixture && (
        <button type="button" onClick={onFixture}>
          {es
            ? "Añadir documento ficticio en blanco"
            : "Add a blank test document"}
        </button>
      )}
    </section>
  );
}
type SelectedProps = {
  files: File[];
  index: number;
  settings: DocumentSettingDraft[];
  lang: Lang;
  busy: boolean;
  onSelect(index: number): void;
  onSetting(index: number, patch: Partial<DocumentSettingDraft>): void;
  hidePicker?:boolean;
};
export function ClientCopies(p: SelectedProps & { maxCopies: number }) {
  if (!p.files.length) return null;
  const es = p.lang === "es",
    draft = p.settings[p.index],
    name = p.files[p.index].name;
  return (
    <section className="client-action client-copies">
      {!p.hidePicker&&<SessionDocumentPicker {...p} />}
      <label className="sheet-copies">
        {es ? "Copias" : "Copies"}
        <div className="copy-stepper">
          <button
            type="button"
            aria-label={`${es ? "Reducir copias" : "Decrease copies"}: ${name}`}
            disabled={p.busy || Number(draft.copies) <= 1}
            onClick={() =>
              p.onSetting(p.index, {
                copies: String(Math.max(1, (Number(draft.copies) || 1) - 1)),
              })
            }
          >
            −
          </button>
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={p.maxCopies}
            step={1}
            value={draft.copies}
            disabled={p.busy}
            aria-label={`${es ? "Copias" : "Copies"}: ${name}`}
            onChange={(e) => p.onSetting(p.index, { copies: e.target.value })}
          />
          <button
            type="button"
            aria-label={`${es ? "Aumentar copias" : "Increase copies"}: ${name}`}
            disabled={p.busy || Number(draft.copies) >= p.maxCopies}
            onClick={() =>
              p.onSetting(p.index, {
                copies: String(
                  Math.min(p.maxCopies, (Number(draft.copies) || 0) + 1),
                ),
              })
            }
          >
            +
          </button>
        </div>
      </label>
      {(!/^\d+$/.test(draft.copies) ||
        Number(draft.copies) < 1 ||
        Number(draft.copies) > p.maxCopies) && (
        <p className="sheet-error" role="alert">
          {es
            ? `Indica entre 1 y ${p.maxCopies} copias`
            : `Enter between 1 and ${p.maxCopies} copies`}
        </p>
      )}
    </section>
  );
}
export function ClientOptions(
  p: SelectedProps & { options: PrintOption[]; products: PublicProducts | null; controller?: ImmediateController },
) {
  if (!p.files.length) return null;
  return <section className="client-action client-options">
    <SessionDocumentPicker {...p}/>
    <CompactPrintChoices draft={p.settings[p.index]} options={p.options} products={p.products} controller={p.controller} lang={p.lang} busy={p.busy} onChange={patch=>p.onSetting(p.index,patch)}/>
  </section>;
}
export function ClientReview(p: {
  files: File[];
  settings: DocumentSettingDraft[];
  options: PrintOption[];
  products: PublicProducts | null;
  shop: PrintShop;
  controller: ImmediateController;
  lang: Lang;
  onOptions(index: number): void;
  configurationAccepted?: boolean;
  collection?: boolean;
  onCollection?(): void;
  onImmediate?(): void;
  canCreateCollection?: boolean;
  enforceReview?:boolean;
  review?:import("@workspace/api-zod/go-print").OrderReview|null;
}) {
  if (!p.files.length) return null;
  const es = p.lang === "es",
    c = p.controller,
    errors = orderSheetErrors(
      p.files,
      p.settings,
      p.options,
      "",
      p.shop.max_copies,
      p.lang,
      true,
    );
  const valid = errors.valid && p.settings.every((s) => Boolean(s.orientation));
  const result=p.review?.print_result??c.view?.review?.print_result,crop=Boolean(result?.documents.some(d=>d.plan?.warnings.includes('POSSIBLE_CROP')));
  return (
    <section className="client-action client-review">
      {(p.enforceReview||result)&&<><h2>{es?"Resumen y precio":"Summary and price"}</h2><p>{es?"En esta imprenta":"At this print shop"}</p></>}
      <ul className="session-review-list">
        {p.files.map((file, i) => {
          const draft = p.settings[i],
            choice = printingChoices(draft, p.options),
            line = c.view?.price?.lines[i];
          return (
            <li key={i}>
              <DocumentSummaryBlocks name={file.name} draft={draft} options={p.options} products={p.products} lang={p.lang} line={p.collection?undefined:line} sourcePages={p.review?.documents?.[i]?.preview.ready?p.review.documents[i].preview.page_count:undefined} plan={result?.documents[i]?.plan}/>
              {p.enforceReview&&<p className={`acceptance-status ${p.review?.documents[i]?.visual_accepted?"accepted":"pending"}`}>{p.review?.documents[i]?.visual_accepted?(es?"✓ Configuración y visualización aceptadas":"✓ Settings and preview accepted"):(es?"Aceptación de visualización pendiente":"Preview acceptance pending")}</p>}
              {(errors.documents[i] || !draft.orientation) && (
                <p className="sheet-error">
                  {errors.documents[i] ||
                    (es
                      ? "Selecciona la orientación"
                      : "Select orientation")}{" "}
                  <button type="button" onClick={() => p.onOptions(i)}>
                    {es ? "Opciones" : "Options"}
                  </button>
                </p>
              )}
              {!p.collection && line && (
                <>
                  <ImmediatePriceBreakdown line={line} lang={p.lang} />
                </>
              )}
            </li>
          );
        })}
      </ul>
      {result&&<section className="result-confirmation-status">
       {result.decision==='skip'&&<p>{es?'Continúas sin previsualizar. GO confirmará las opciones indicadas.':'Continuing without preview. GO will confirm the selected settings.'}</p>}
       {result.documents.map((d,i)=><div key={d.document_id}><strong>{p.files[i]?.name}</strong>{d.plan&&<p>{d.plan.settings.mode==='fit'?(es?'Ajustar a página':'Fit to page'):d.plan.settings.mode==='actual'?(es?'Tamaño real':'Actual size'):`${d.plan.settings.scale_percent}%`} · {d.plan.paper.width_mm} × {d.plan.paper.height_mm} mm</p>}{d.plan?.warnings.filter(code=>code!=='PAPER_SIZE_DIFFERS').map(code=><p key={code} className="notice warning">{resultWarning(code,p.lang)}</p>)}{!d.ready&&d.reason&&d.reason!==c.view?.reason&&<p role="status">{d.state==='queued'||d.state==='rendering'?(es?'Preparando el resultado sobre papel…':'Preparing the paper result…'):resultFailure(d.reason,p.lang)}</p>}</div>)}
       {crop&&<label className="check-line crop-consent"><input type="checkbox" checked={c.cropConsent??false} onChange={e=>c.setCropConsent(e.target.checked)}/>{es?'He revisado los posibles recortes.':'I have checked the possible cropping.'}</label>}
      </section>}
      {!p.collection && p.canCreateCollection && <button type="button" onClick={p.onCollection}>
        {es ? "Preparar pedido para recoger" : "Prepare a collection order"}
      </button>}
      {p.collection ? (
        <div className="button-row">
          <button type="button" onClick={p.onCollection}>
            {es ? "Continuar pedido para recoger" : "Continue collection order"}
          </button>
          {p.onImmediate && <button type="button" onClick={p.onImmediate}>
            {es ? "Imprimir ahora" : "Print now"}
          </button>}
        </div>
      ) : (
        <>
          {c.error && (
            <p className="notice error" role="alert">
              {immediateFailure(c.error, p.lang)}{" "}
              <button
                type="button"
                disabled={c.preparing || c.sending}
                onClick={c.retry}
              >
                {es ? "Reintentar" : "Retry"}
              </button>
            </p>
          )}
          {c.view?.fixture_only && (
            <p className="notice warning">
              {es
                ? "Documento ficticio: solo simulación, sin impresión física."
                : "Test document: simulation only, no physical printing."}
            </p>
          )}
          {!c.preparing && c.view && !c.view.price && (
            <p className="notice warning">
              {es
                ? "Análisis de seguridad pendiente. Precio cerrado e impresión bloqueados."
                : "Security analysis pending. Fixed price and printing are blocked."}
            </p>
          )}
          {c.view?.reason && c.view.reason !== "DOCUMENT_NOT_VALIDATED" && (
            <p className="notice warning">
              {immediateFailure(new ApiError(c.view.reason, 409), p.lang)}{" "}
              <button type="button" onClick={c.retry}>
                {es ? "Actualizar" : "Refresh"}
              </button>
            </p>
          )}
          <div className="sheet-total">
            <span>Total</span>
            <strong>
              {c.preparing
                ? es
                  ? "Calculando…"
                  : "Calculating…"
                : c.view?.price
                  ? money(c.view.price.total_minor, "EUR", p.lang)
                  : es
                    ? "Precio pendiente"
                    : "Price pending"}
            </strong>
          </div>
          {c.view?.price?.items.map((item) => (
            <p key={item.product_snapshot.id}>
              {item.product_snapshot.name} · {item.quantity} ·{" "}
              {money(item.total_minor, "EUR", p.lang)}
            </p>
          ))}
          <p>{es ? "Pago en el establecimiento" : "Pay at the shop"}</p>
          {c.view?.price && (
            <p>
              {es
                ? "Al pulsar GO aceptas el importe mostrado. El establecimiento confirma la disponibilidad."
                : "Pressing GO accepts the displayed total. The shop confirms availability."}
            </p>
          )}
          <form onSubmit={c.submit}>
            <button
              type="submit"
              className="primary sheet-go"
              disabled={
                !valid ||
                p.configurationAccepted===false ||
                Boolean(p.enforceReview&&!p.review?.set_accepted) ||
                Boolean(result&&(!result.ready||!result.decision||crop&&!c.cropConsent)) ||
                c.preparing ||
                c.sending ||
                !c.view?.can_confirm ||
                !c.view.price
              }
            >
              {c.sending ? (es ? "Enviando…" : "Sending…") : "GO"}
            </button>
          </form>
        </>
      )}
    </section>
  );
}
