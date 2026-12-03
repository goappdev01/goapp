import { useState } from "react";
import {
  changePrintSelectionSchema,
  confirmPrintPriceSchema,
  type PrintOption,
  type PrintTariffBook,
} from "@workspace/api-zod/go-print";
import { ApiError, json, orderPath, privateHeaders, request } from "./api";
import { dateLabel, money, words } from "./i18n";
import { OrderPricingSummary, type OrderPricing } from "./tariffs";
import type { Document, Lang, PrivateAccess, TrackingOrder } from "./types";

export type DocumentSettingDraft = {
  print_option_id: string;
  copies: string;
  paper_size?: string;
  color_mode?: "black_white" | "color";
  sides?: "single" | "double";
  paper_type?: string;
  product_ids?: string[];
  orientation?: "portrait"|"landscape";
  duplex_binding?: "long_edge"|"short_edge";
  layout?:import('@workspace/api-zod/go-print').PrintLayoutSettings;
};
export type SelectionDrafts = Record<string, DocumentSettingDraft>;
export function offeredTariffOptions(
  options: PrintOption[],
  book: PrintTariffBook | null,
): PrintOption[] {
  if (!book || book.version === 0) return [];
  return options.filter(
    (option) =>
      option.active &&
      option.business_id === book.business_id &&
      option.currency === "EUR" &&
      book.items.some(
        (item) =>
          item.active &&
          item.paper_size === option.options.paper_size &&
          item.paper_type === option.options.paper_type &&
          item.color_mode === option.options.color_mode &&
          item.sides === option.options.sides,
      ),
  );
}
export function documentSettingsForFiles<T extends object>(
  files: T[],
  drafts: Map<T, DocumentSettingDraft>,
  defaults: DocumentSettingDraft,
  mode: "automatic" | "special",
) {
  return files.map((file) => {
    const draft =
      mode === "special" ? defaults : (drafts.get(file) ?? defaults);
    return {
      print_option_id: draft.print_option_id,
      copies: Number(draft.copies),
    };
  });
}
export function selectionIsDirty(
  pricing: OrderPricing | null,
  drafts: SelectionDrafts,
): boolean {
  if (pricing?.state === "confirmed") return false;
  return Boolean(
    pricing?.lines.some(
      (line) =>
        drafts[line.document_id] &&
        (drafts[line.document_id].print_option_id !== line.print_option_id ||
          drafts[line.document_id].copies !== String(line.copies)),
    ),
  );
}
function requireControl(access: PrivateAccess) {
  if (!access.control) throw new ApiError("PRINT_ACCESS_DENIED", 403);
}
export function selectionCommand(
  access: PrivateAccess,
  order: TrackingOrder,
  pricing: OrderPricing,
  drafts: SelectionDrafts,
) {
  requireControl(access);
  if (pricing.mode !== "automatic" || pricing.state === "confirmed")
    throw new ApiError("PRINT_SELECTION_CLOSED", 409);
  return changePrintSelectionSchema.parse({
    business_id: access.business,
    order_id: access.order,
    expected_version: order.version,
    expected_revision: pricing.revision,
    lines: pricing.lines.map((line) => ({
      document_id: line.document_id,
      print_option_id:
        drafts[line.document_id]?.print_option_id ?? line.print_option_id,
      copies: Number(drafts[line.document_id]?.copies ?? line.copies),
    })),
  });
}
export function priceConfirmationCommand(
  access: PrivateAccess,
  order: TrackingOrder,
  pricing: OrderPricing,
  dirty: boolean,
  outdated: boolean,
) {
  requireControl(access);
  if (
    pricing.mode !== "automatic" ||
    pricing.state !== "ready" ||
    pricing.can_confirm !== true ||
    !pricing.snapshot ||
    !pricing.calculation_hash ||
    dirty ||
    outdated
  )
    throw new ApiError("PRINT_PRICE_NOT_READY", 409);
  return confirmPrintPriceSchema.parse({
    business_id: access.business,
    order_id: access.order,
    expected_version: order.version,
    expected_revision: pricing.revision,
    expected_tariff_version: pricing.snapshot.tariff_version,
    expected_total_minor: pricing.snapshot.total_minor,
    calculation_hash: pricing.calculation_hash,
  });
}
export function useClientPricing(options: {
  access: PrivateAccess | null;
  order: TrackingOrder | null;
  refresh(): Promise<void>;
}) {
  const [pricing, setPricing] = useState<OrderPricing | null>(null),
    [drafts, setDrafts] = useState<SelectionDrafts>({}),
    [outdated, setOutdated] = useState(false);
  const dirty = selectionIsDirty(pricing, drafts);
  function received(value: OrderPricing) {
    setPricing(value);
    setOutdated(false);
  }
  function clear() {
    setPricing(null);
    setDrafts({});
    setOutdated(false);
  }
  function edit(
    id: string,
    initial: DocumentSettingDraft,
    patch: Partial<DocumentSettingDraft>,
  ) {
    setDrafts((current) => ({
      ...current,
      [id]: { ...(current[id] ?? initial), ...patch },
    }));
  }
  async function save() {
    if (!options.access || !options.order || !pricing) return;
    try {
      const result = await request<OrderPricing>(
        orderPath(options.access) + "/pricing/selection",
        {
          ...json(
            selectionCommand(options.access, options.order, pricing, drafts),
            privateHeaders(options.access),
          ),
          method: "PUT",
        },
      );
      setPricing(result);
      setDrafts({});
      setOutdated(false);
      await options.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setOutdated(true);
      throw error;
    }
  }
  async function confirm() {
    if (!options.access || !options.order || !pricing) return;
    try {
      const result = await request<OrderPricing>(
        orderPath(options.access) + "/pricing/confirm",
        json(
          priceConfirmationCommand(
            options.access,
            options.order,
            pricing,
            dirty,
            outdated,
          ),
          privateHeaders(options.access),
        ),
      );
      received(result);
      await options.refresh();
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setOutdated(true);
      throw error;
    }
  }
  return {
    pricing,
    drafts,
    dirty,
    outdated,
    received,
    clear,
    edit,
    save,
    confirm,
  };
}

export function DocumentSelections({
  rows,
  options,
  maxCopies,
  lang,
  busy,
  locked,
  onChange,
}: {
  rows: {
    id: string;
    name: string;
    selection: DocumentSettingDraft;
    fallbackLabel?: string;
  }[];
  options: PrintOption[];
  maxCopies: number;
  lang: Lang;
  busy: boolean;
  locked: boolean;
  onChange(id: string, patch: Partial<DocumentSettingDraft>): void;
}) {
  const es = lang === "es";
  return (
    <div className="order-list">
      {rows.map((row) => (
        <section className="workspace-section" key={row.id}>
          <h3>{row.name}</h3>
          <div
            className="choice-grid"
            role="radiogroup"
            aria-label={`${words[lang].options}: ${row.name}`}
          >
            {options.map((option) => (
              <button
                key={option.id}
                className={`choice ${row.selection.print_option_id === option.id ? "selected" : ""}`}
                type="button"
                role="radio"
                aria-checked={row.selection.print_option_id === option.id}
                disabled={busy || locked}
                onClick={() => onChange(row.id, { print_option_id: option.id })}
              >
                <strong>{option.label}</strong>
                <small>
                  {option.options.paper_size} · {option.options.paper_type} ·{" "}
                  {option.options.color_mode === "color"
                    ? es
                      ? "Color"
                      : "Colour"
                    : es
                      ? "Blanco y negro"
                      : "Black & white"}{" "}
                  ·{" "}
                  {option.options.sides === "double"
                    ? es
                      ? "Doble cara"
                      : "Double sided"
                    : es
                      ? "Una cara"
                      : "Single sided"}
                </small>
              </button>
            ))}
          </div>
          {!options.some(
            (option) => option.id === row.selection.print_option_id,
          ) && (
            <p className="notice">
              {row.fallbackLabel ??
                (es
                  ? "La modalidad seleccionada no está ofertada con tarifa activa. Elige una disponible."
                  : "The selected modality is not offered with an active tariff. Choose an available one.")}
            </p>
          )}
          <label className="field">
            {es ? "Copias de este documento" : "Copies of this document"}
            <input
              type="number"
              min="1"
              max={maxCopies}
              step="1"
              value={row.selection.copies}
              disabled={busy || locked}
              onChange={(event) =>
                onChange(row.id, { copies: event.target.value })
              }
            />
          </label>
        </section>
      ))}
    </div>
  );
}

export function ClientPriceWorkspace({
  view,
  state,
  access,
  documents,
  order,
  timezone,
  choices,
  maxCopies,
  lang,
  busy,
  perform,
  refresh,
}: {
  view: string;
  state: ReturnType<typeof useClientPricing>;
  access: PrivateAccess;
  documents: Document[];
  order: TrackingOrder;
  timezone: string;
  choices: PrintOption[];
  maxCopies: number;
  lang: Lang;
  busy: boolean;
  perform(work: () => Promise<void>): Promise<void>;
  refresh(): Promise<void>;
}) {
  const es = lang === "es",
    pricing = state.pricing,
    t = words[lang];
  if (!pricing) return <p role="status">{t.loading}</p>;
  const confirmed = pricing.state === "confirmed",
    readOnly = !access.control;
  const rows = pricing.lines.map((line) => ({
    id: line.document_id,
    name:
      documents.find((doc) => doc.id === line.document_id)?.original_name ??
      `#${line.document_id.slice(0, 8)}`,
    selection: (!confirmed && state.drafts[line.document_id]) || {
      print_option_id: line.print_option_id,
      copies: String(line.copies),
    },
    fallbackLabel: confirmed
      ? `${line.options_snapshot.paper_size} · ${line.options_snapshot.paper_type}`
      : undefined,
  }));
  const canConfirm = Boolean(
    !busy &&
    !readOnly &&
    !state.dirty &&
    !state.outdated &&
    pricing.state === "ready" &&
    pricing.can_confirm === true &&
    pricing.snapshot &&
    pricing.calculation_hash,
  );
  return (
    <section className="workspace-section">
      {state.outdated && (
        <p role="alert" className="notice warning">
          {es
            ? "El cálculo o el pedido ha cambiado. Conservamos tus cambios. Actualiza, revisa el nuevo importe y vuelve a confirmarlo de forma explícita."
            : "The calculation or order changed. Your edits are preserved. Refresh, review the new amount and explicitly confirm it again."}
        </p>
      )}
      {state.dirty && (
        <p className="notice warning">
          {es
            ? "Hay modalidades o copias sin guardar. El importe anterior no se puede confirmar. Guarda primero y revisa el nuevo cálculo."
            : "Some selections or copies are not saved. The previous amount cannot be confirmed. Save first and review the new calculation."}
        </p>
      )}
      {view === "price_options" ? (
        <>
          <h3>
            {es ? "Modalidades por documento" : "Per-document selections"}
          </h3>
          <DocumentSelections
            rows={rows}
            options={choices}
            maxCopies={maxCopies}
            lang={lang}
            busy={busy}
            locked={confirmed || readOnly}
            onChange={(id, patch) => {
              const row = rows.find((value) => value.id === id);
              if (row) state.edit(id, row.selection, patch);
            }}
          />
          {confirmed ? (
            <p className="notice">
              {es
                ? "Importe confirmado. Sus modalidades y precio quedan conservados."
                : "Price confirmed. Its selections and amount are preserved."}
            </p>
          ) : readOnly ? (
            <p className="notice">{t.viewOnly}</p>
          ) : (
            <button
              className="primary"
              disabled={busy || !state.dirty}
              onClick={() => perform(state.save)}
            >
              {es
                ? "Guardar modalidades y recalcular"
                : "Save selections and recalculate"}
            </button>
          )}
        </>
      ) : (
        <>
          {state.dirty || state.outdated ? (
            <p className="notice">
              {es
                ? "Importe pendiente de recalcular. No se muestra un total definitivo con cambios pendientes."
                : "Amount awaiting recalculation. No final total is shown while changes are pending."}
            </p>
          ) : (
            <OrderPricingSummary
              pricing={pricing}
              lang={lang}
              documentNames={Object.fromEntries(
                documents.map((doc) => [doc.id, doc.original_name]),
              )}
            />
          )}
          <dl className="facts">
            <div>
              <dt>{t.requested}</dt>
              <dd>{dateLabel(order.requested_deadline_at, lang, timezone)}</dd>
            </div>
            <div>
              <dt>{t.confirmed}</dt>
              <dd>{dateLabel(order.confirmed_deadline_at, lang, timezone)}</dd>
            </div>
          </dl>
          <small>
            {t.timezone}: {timezone}
          </small>
          <p>{t.payment}</p>
          <p className="muted">
            {es
              ? "Confirmar el importe no confirma la fecha de recogida ni inicia la producción."
              : "Confirming the amount does not confirm collection time or start production."}
          </p>
          {view === "price_confirm" &&
            (confirmed ? (
              <p className="notice">
                {es
                  ? "Este es el importe que confirmaste. Las tarifas posteriores no lo modifican."
                  : "This is the amount you confirmed. Later tariffs do not change it."}
              </p>
            ) : readOnly ? (
              <p className="notice">{t.viewOnly}</p>
            ) : (
              <button
                className="primary"
                disabled={!canConfirm}
                onClick={() => perform(state.confirm)}
              >
                {es ? "Confirmar importe" : "Confirm amount"}
                {canConfirm && pricing.snapshot
                  ? ` · ${money(pricing.snapshot.total_minor, pricing.snapshot.currency, lang)}`
                  : ""}
              </button>
            ))}
        </>
      )}
      <button
        className="secondary"
        disabled={busy}
        onClick={() => perform(refresh)}
      >
        {es ? "Actualizar cálculo y estado" : "Refresh calculation and status"}
      </button>
    </section>
  );
}
