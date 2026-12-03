import { useEffect, useRef, useState } from "react";
import {
  decimalToPrintMinor,
  printTariffBookSchema,
  setPrintTariffsSchema,
  type PrintTariffBook,
  type PrintTariffItem,
  type PrintPriceSnapshot,
} from "@workspace/api-zod/go-print";
import { ApiError, businessPath, json } from "./api";
import { money } from "./i18n";
import type { Catalog, Lang } from "./types";

type Combination = Pick<
  PrintTariffItem,
  "paper_size" | "paper_type" | "color_mode" | "sides"
>;
export type TariffDraft = Combination & {
  id?: string;
  price: string;
  billing_unit: PrintTariffItem["billing_unit"] | "";
  active: boolean;
};
export type TariffDrafts = Record<string, TariffDraft>;
export type StaffRequest = <T>(
  path: string,
  options?: RequestInit,
) => Promise<T>;
export type OrderPricing = {
  mode: "automatic" | "special";
  can_confirm?: boolean;
  state:
    "pending_security" | "pending_tariff" | "ready" | "confirmed" | "special";
  revision: number;
  reason?: string;
  lines: {
    document_id: string;
    print_option_id: string;
    copies: number;
    options_snapshot: Combination;
  }[];
  snapshot: PrintPriceSnapshot | null;
  calculation_hash?: string;
  accepted_at?: string | null;
};

export const tariffKey = (item: Combination) =>
  JSON.stringify([
    item.paper_size,
    item.paper_type,
    item.color_mode,
    item.sides,
  ]);
const minorText = (minor: number) =>
  `${BigInt(minor) / 100n}.${(BigInt(minor) % 100n).toString().padStart(2, "0")}`;
export function tariffDraft(
  combination: Combination,
  item?: PrintTariffItem,
): TariffDraft {
  return {
    ...combination,
    ...(item ? { id: item.id } : {}),
    price: item ? minorText(item.unit_price_minor) : "",
    billing_unit: item?.billing_unit ?? "",
    active: item?.active ?? false,
  };
}
export function patchTariffDraft(
  drafts: TariffDrafts,
  initial: TariffDraft,
  patch: Partial<Pick<TariffDraft, "price" | "billing_unit" | "active">>,
): TariffDrafts {
  const key = tariffKey(initial);
  return { ...drafts, [key]: { ...(drafts[key] ?? initial), ...patch } };
}
// Apply only deliberately edited combinations; untouched concurrent rows survive
// an explicit rebase. The shared decimal parser rejects rounding/extra decimals.
export function tariffCommand(
  book: PrintTariffBook,
  drafts: TariffDrafts,
  nextId: () => string = () => crypto.randomUUID(),
) {
  const rows = new Map(book.items.map((item) => [tariffKey(item), item]));
  for (const draft of Object.values(drafts)) {
    const key = tariffKey(draft),
      current = rows.get(key);
    if (!current && !draft.active && !draft.price.trim()) continue;
    if (!draft.billing_unit)
      throw new ApiError("PRINT_TARIFF_UNIT_REQUIRED", 400);
    rows.set(key, {
      id: current?.id ?? draft.id ?? nextId(),
      paper_size: draft.paper_size,
      paper_type: draft.paper_type,
      color_mode: draft.color_mode,
      sides: draft.sides,
      billing_unit: draft.billing_unit,
      unit_price_minor: decimalToPrintMinor(draft.price),
      active: draft.active,
    });
  }
  return setPrintTariffsSchema.parse({
    business_id: book.business_id,
    expected_version: book.version,
    currency: "EUR",
    items: [...rows.values()],
  });
}

type EditorState = {
  current: PrintTariffBook | null;
  base: PrintTariffBook | null;
  drafts: TariffDrafts;
  conflict: boolean;
  notice: string;
};
const emptyEditor = (): EditorState => ({
  current: null,
  base: null,
  drafts: {},
  conflict: false,
  notice: "",
});
export function useTariffEditor(options: {
  businessId: string | null;
  enabled: boolean;
  active: boolean;
  lang: Lang;
  request: StaffRequest;
  perform(work: () => Promise<void>): Promise<void>;
  onSaved(): Promise<void>;
}) {
  const [state, setState] = useState<EditorState>(emptyEditor),
    latest = useRef(options),
    epoch = useRef(0);
  latest.current = options;
  const valid = (scope: number, business: string) =>
    scope === epoch.current &&
    latest.current.enabled &&
    latest.current.businessId === business;
  function clear() {
    epoch.current++;
    setState(emptyEditor());
  }
  async function load() {
    const business = latest.current.businessId,
      scope = epoch.current;
    if (!business || !latest.current.enabled) return;
    const current = printTariffBookSchema.parse(
      await latest.current.request(businessPath(business) + "/tariffs"),
    );
    if (current.business_id !== business)
      throw new ApiError("PRINT_ACCESS_DENIED", 403);
    if (!valid(scope, business)) return;
    setState((previous) => {
      const dirty = Object.keys(previous.drafts).length > 0,
        base = dirty ? (previous.base ?? current) : current;
      return {
        ...previous,
        current,
        base,
        conflict: dirty && base.version !== current.version,
        notice: "",
      };
    });
  }
  useEffect(() => {
    if (
      options.enabled &&
      options.active &&
      options.businessId &&
      !state.current
    )
      void latest.current.perform(load);
  }, [
    options.enabled,
    options.active,
    options.businessId,
    state.current === null,
  ]);
  function edit(
    initial: TariffDraft,
    patch: Parameters<typeof patchTariffDraft>[2],
  ) {
    setState((previous) => ({
      ...previous,
      drafts: patchTariffDraft(previous.drafts, initial, patch),
      notice: "",
    }));
  }
  function rebase() {
    setState((previous) => ({
      ...previous,
      base: previous.current,
      conflict: false,
      notice:
        latest.current.lang === "es"
          ? "Tus cambios se han reaplicado a la versión vigente. Revísalos; todavía no se han guardado."
          : "Your edits have been reapplied to the current version. Review them; they are not saved yet.",
    }));
  }
  function discard() {
    setState((previous) => ({
      ...previous,
      base: previous.current,
      drafts: {},
      conflict: false,
      notice: "",
    }));
  }
  async function save() {
    const business = latest.current.businessId,
      scope = epoch.current;
    if (!business || !latest.current.enabled || !state.base) return;
    if (state.base.business_id !== business)
      throw new ApiError("PRINT_ACCESS_DENIED", 403);
    if (state.conflict)
      throw new ApiError("PRINT_TARIFF_VERSION_CONFLICT", 409);
    try {
      const command = tariffCommand(state.base, state.drafts);
      const saved = printTariffBookSchema.parse(
        await latest.current.request(businessPath(business) + "/tariffs", {
          ...json(command),
          method: "PUT",
        }),
      );
      if (saved.business_id !== business)
        throw new ApiError("PRINT_ACCESS_DENIED", 403);
      if (!valid(scope, business)) return;
      setState({
        current: saved,
        base: saved,
        drafts: {},
        conflict: false,
        notice:
          latest.current.lang === "es"
            ? `Tarifas guardadas · v${saved.version}. Los pedidos ya confirmados conservan su precio.`
            : `Tariffs saved · v${saved.version}. Confirmed orders keep their price.`,
      });
      try {
        await latest.current.onSaved();
      } catch {
        setState((previous) => ({
          ...previous,
          notice:
            latest.current.lang === "es"
              ? "Tarifas guardadas. Actualiza el catálogo para ver sus opciones."
              : "Tariffs saved. Refresh the catalogue to see its options.",
        }));
      }
    } catch (error) {
      if (
        valid(scope, business) &&
        error instanceof ApiError &&
        error.status === 409
      )
        setState((previous) => ({ ...previous, conflict: true }));
      throw error;
    }
  }
  return { ...state, load, edit, rebase, discard, save, clear };
}

function combinationLabel(item: Combination, en: boolean) {
  return `${item.paper_size} · ${item.paper_type} · ${item.color_mode === "color" ? (en ? "Colour" : "Color") : en ? "Black & white" : "Blanco y negro"} · ${item.sides === "double" ? (en ? "Double sided" : "Doble cara") : en ? "Single sided" : "Una cara"}`;
}
// Only engine-supported dimensions, with paper types already configured by the shop.
export function tariffTableCombinations(
  catalog: Catalog | null,
  book: PrintTariffBook | null,
): Combination[] {
  const types = [
    ...new Set([
      ...(catalog?.options.map((option) => option.options.paper_type) ?? []),
      ...(book?.items.map((item) => item.paper_type) ?? []),
    ]),
  ];
  return types.flatMap((paper_type) =>
    (["A4", "A3"] as const).flatMap((paper_size) =>
      (["black_white", "color"] as const).flatMap((color_mode) =>
        (["single", "double"] as const).map((sides) => ({
          paper_size,
          paper_type,
          color_mode,
          sides,
        })),
      ),
    ),
  );
}

function TariffTable({
  catalog,
  editor,
  busy,
  en,
}: {
  catalog: Catalog | null;
  editor: ReturnType<typeof useTariffEditor>;
  busy: boolean;
  en: boolean;
}) {
  const [referenceName, setReferenceName] = useState("");
  const current = editor.current,
    combinations = tariffTableCombinations(catalog, current);
  return (
    <>
      {current &&
        (combinations.length === 0 ? (
          <p className="notice">
            {en
              ? "There is no configured paper type. None will be invented here."
              : "No hay tipos de papel configurados. Aquí no se inventa ninguno."}
          </p>
        ) : (
          <table className="tariff-table">
            <caption>
              {en
                ? "All print services · review before saving"
                : "Todos los servicios de impresión · revisar antes de guardar"}
            </caption>
            <thead>
              <tr>
                <th scope="col">{en ? "Offered" : "Ofertada"}</th>
                <th scope="col">{en ? "Service" : "Servicio"}</th>
                <th scope="col">{en ? "Price (EUR)" : "Precio (EUR)"}</th>
              </tr>
            </thead>
            <tbody>
              {combinations.map((combination) => {
                const key = tariffKey(combination),
                  saved = current.items.find((item) => tariffKey(item) === key),
                  initial = tariffDraft(combination, saved),
                  draft = editor.drafts[key] ?? initial,
                  label = combinationLabel(combination, en);
                return (
                  <tr key={key}>
                    <td className="tariff-enabled">
                      <label className="tariff-availability" title={label}>
                        <input
                          type="checkbox"
                          aria-label={en ? "Offered" : "Ofertada"}
                          checked={draft.active}
                          disabled={busy}
                          onChange={(event) =>
                            editor.edit(initial, {
                              active: event.target.checked,
                            })
                          }
                        />
                      </label>
                    </td>
                    <th scope="row">
                      <strong>
                        {combinations.length > 8
                          ? label
                          : label.replace(` · ${combination.paper_type}`, "")}
                      </strong>
                      <details className="tariff-row-settings">
                        <summary>
                          {draft.billing_unit === "printed_side"
                            ? en
                              ? "per printed side"
                              : "por cara impresa"
                            : draft.billing_unit === "physical_sheet"
                              ? en
                                ? "per physical sheet"
                                : "por hoja física"
                              : en
                                ? "Choose billing unit"
                                : "Elegir unidad de cobro"}
                        </summary>
                        <small>{combination.paper_type}</small>{" "}
                        <small>
                          {!draft.active
                            ? en
                              ? "Not offered"
                              : "No ofertada"
                            : en
                              ? "Offered · price and unit required"
                              : "Ofertada · requiere precio y unidad"}
                        </small>
                        <fieldset className="tariff-units">
                          <legend>
                            {en ? "Billing unit" : "Unidad de cobro"}
                          </legend>
                          <div className="choice-grid">
                            {(["printed_side", "physical_sheet"] as const).map(
                              (unit) => (
                                <button
                                  type="button"
                                  key={unit}
                                  className={`choice ${draft.billing_unit === unit ? "selected" : ""}`}
                                  aria-pressed={draft.billing_unit === unit}
                                  disabled={busy}
                                  onClick={() =>
                                    editor.edit(initial, { billing_unit: unit })
                                  }
                                >
                                  {unit === "printed_side"
                                    ? en
                                      ? "Printed side"
                                      : "Cara impresa"
                                    : en
                                      ? "Physical sheet"
                                      : "Hoja física"}
                                </button>
                              ),
                            )}
                          </div>
                        </fieldset>
                        <small>
                          {en ? "Current price" : "Precio vigente"}:{" "}
                          {saved
                            ? `${money(saved.unit_price_minor, "EUR", en ? "en" : "es")} · ${saved.billing_unit === "printed_side" ? (en ? "per printed side" : "por cara impresa") : en ? "per physical sheet" : "por hoja física"}`
                            : en
                              ? "Not configured; no default price"
                              : "Sin configurar; sin precio por defecto"}
                        </small>
                      </details>
                    </th>
                    <td>
                      <label className="field">
                        <input
                          aria-label={`${label} · EUR`}
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          maxLength={100}
                          placeholder={en ? "Not configured" : "Sin configurar"}
                          value={draft.price}
                          disabled={busy}
                          onChange={(event) =>
                            editor.edit(initial, { price: event.target.value })
                          }
                        />
                      </label>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ))}
      <details className="tariff-help">
        <summary>
          {en
            ? "Availability and billing units"
            : "Disponibilidad y unidades de cobro"}
        </summary>
        <p>
          {en
            ? "Enable only services you offer. Blank is not zero: a free service requires an explicit 0 price and a billing unit."
            : "Activa solo los servicios que ofreces. Vacío no es cero: un servicio gratuito requiere precio 0 explícito y unidad de cobro."}
        </p>
        <p className="muted">
          {en
            ? "Prices are per printed side or physical sheet, not per copy or document. Copies multiply that unit. Double-sided sheets = ceiling(pages / 2) per copy, including odd-page documents."
            : "Precios por cara impresa o por hoja física, no por copia ni documento. Las copias multiplican esa unidad. A doble cara, hojas = redondeo hacia arriba de páginas / 2 por copia, también con páginas impares."}
        </p>
      </details>
      <p className="muted">
        {en
          ? "Edits remain local drafts until you save. Unpriced, unoffered rows do not create tariffs."
          : "Los cambios son borradores locales hasta guardar. Las filas sin precio y no ofertadas no crean tarifas."}
      </p>
      <details
        className="tariff-import"
        aria-label={
          en ? "Price list import" : "Importación de lista de precios"
        }
      >
        <summary>
          {en
            ? "Photo / PDF · automatic import pending"
            : "Foto / PDF · importación automática pendiente"}
        </summary>
        <p id="tariff-import-pending">
          {en
            ? "Import pending: no secure document analyser or tariff extraction service is connected. You can select a local reference; it will not be uploaded, opened, read or used to fill prices. Enter and review the tariffs manually before saving."
            : "Importación pendiente: no hay analizador documental seguro ni extractor de tarifas conectado. Puedes seleccionar una referencia local; no se subirá, abrirá, leerá ni usará para rellenar precios. Introduce y revisa las tarifas manualmente antes de guardar."}
        </p>
        <label className="field">
          {en
            ? "Select photo or PDF · local reference only"
            : "Seleccionar foto o PDF · solo referencia local"}
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
            disabled={busy}
            aria-describedby="tariff-import-pending"
            onChange={(event) => {
              setReferenceName(event.target.files?.[0]?.name ?? "");
              event.target.value = "";
            }}
          />
        </label>
        {referenceName && (
          <p role="status">
            {en
              ? "Selected locally, not imported"
              : "Seleccionado localmente, sin importar"}
            : {referenceName}{" "}
            <button className="secondary" onClick={() => setReferenceName("")}>
              {en ? "Remove reference" : "Quitar referencia"}
            </button>
          </p>
        )}
      </details>
    </>
  );
}
export function TariffsWorkspace({
  view,
  lang,
  enabled,
  catalog,
  editor,
  busy,
  perform,
}: {
  view: string;
  lang: Lang;
  enabled: boolean;
  catalog: Catalog | null;
  editor: ReturnType<typeof useTariffEditor>;
  busy: boolean;
  perform(work: () => Promise<void>): Promise<void>;
}) {
  if (!enabled || !(view === "tariffs" || view.startsWith("tariffs_")))
    return null;
  const en = lang === "en",
    dirty = Object.keys(editor.drafts).length,
    current = editor.current;
  return (
    <section className="workspace-section tariff-workspace">
      {!current ? (
        <p role="status">
          {en
            ? "Open or reload the tariff book to configure prices."
            : "Abre o recarga las tarifas para configurar precios."}
        </p>
      ) : (
        <p className="muted">
          {en ? "Current version" : "Versión vigente"}:{" "}
          {current.version === 0
            ? en
              ? "Not configured"
              : "Sin configurar"
            : `v${current.version}`}{" "}
          · {dirty}{" "}
          {en
            ? "edited combinations, saved together"
            : "combinaciones editadas, se guardan juntas"}
        </p>
      )}
      {editor.notice && (
        <p role="status" className="notice">
          {editor.notice}
        </p>
      )}
      {editor.conflict && (
        <div role="alert" className="notice warning">
          <p>
            {en
              ? "Another operator updated the tariffs. Your edits are preserved. Reload current tariffs, compare them, and explicitly reapply your edits before saving."
              : "Otra persona actualizó las tarifas. Conservamos tus cambios. Recarga las vigentes, compáralas y reaplica tus cambios de forma explícita antes de guardar."}
          </p>
          {current &&
            editor.base &&
            current.version !== editor.base.version && (
              <button
                className="secondary"
                disabled={busy}
                onClick={editor.rebase}
              >
                {en
                  ? `Review and reapply my edits to v${current.version}`
                  : `Revisar y reaplicar mis cambios a v${current.version}`}
              </button>
            )}
        </div>
      )}
      <div className="button-row">
        <button
          className="secondary"
          disabled={busy}
          onClick={() => perform(editor.load)}
        >
          {en ? "Reload current tariffs" : "Recargar tarifas vigentes"}
        </button>

        {dirty > 0 && (
          <button
            className="secondary"
            disabled={busy}
            onClick={editor.discard}
          >
            {en
              ? "Discard drafts; use current tariffs"
              : "Descartar borradores y usar vigentes"}
          </button>
        )}
      </div>
      <TariffTable
        key={current?.business_id ?? "loading"}
        catalog={catalog}
        editor={editor}
        busy={busy}
        en={en}
      />
      <div className="button-row">
        <button
          className="primary"
          disabled={busy || !current || !dirty || editor.conflict}
          onClick={() => perform(editor.save)}
        >
          {en ? "Save all tariffs" : "Guardar todas las tarifas"}
        </button>
      </div>
    </section>
  );
}

export function OrderPricingSummary({
  pricing,
  lang,
  documentNames,
}: {
  pricing: OrderPricing | null;
  lang: Lang;
  documentNames?: Record<string, string>;
}) {
  const en = lang === "en";
  if (!pricing)
    return (
      <p className="notice">
        {en
          ? "Price details are not loaded."
          : "No se han cargado los detalles del precio."}
      </p>
    );
  const labels = {
    pending_security: ["Pendiente de análisis real", "Awaiting real analysis"],
    pending_tariff: [
      "Pendiente de tarifa configurada",
      "Awaiting a configured tariff",
    ],
    ready: [
      "Cálculo disponible para confirmar",
      "Calculation available to confirm",
    ],
    confirmed: ["Precio confirmado conservado", "Confirmed price preserved"],
    special: ["Presupuesto especial", "Special quote"],
  };
  return (
    <section>
      <h3>
        {pricing.mode === "automatic"
          ? en
            ? "Tariff calculation"
            : "Cálculo por tarifas"
          : en
            ? "Special quote"
            : "Presupuesto especial"}
      </h3>
      <p className="notice">
        {labels[pricing.state]?.[en ? 1 : 0] ?? pricing.state}
      </p>
      {pricing.reason && <small>{pricing.reason}</small>}
      {!pricing.snapshot && pricing.mode === "automatic" && (
        <div className="order-list">
          {pricing.lines.map((line) => (
            <article className="document" key={line.document_id}>
              <div>
                <strong>
                  {documentNames?.[line.document_id] ??
                    combinationLabel(line.options_snapshot, en)}
                </strong>
                <small>{combinationLabel(line.options_snapshot, en)}</small>
              </div>
              <span>
                {line.copies} {en ? "copies" : "copias"}
              </span>
            </article>
          ))}
        </div>
      )}
      {pricing.snapshot && (
        <>
          <p>
            <strong className="price">
              {money(
                pricing.snapshot.total_minor,
                pricing.snapshot.currency,
                lang,
              )}
            </strong>{" "}
            · {en ? "Tariff version" : "Versión de tarifas"}{" "}
            {pricing.snapshot.tariff_version}
          </p>
          <div className="order-list">
            {pricing.snapshot.lines.map((line) => (
              <article className="document" key={line.document_id}>
                <div>
                  {documentNames?.[line.document_id] && (
                    <strong>{documentNames[line.document_id]}</strong>
                  )}
                  <strong>
                    {combinationLabel(line.options_snapshot as Combination, en)}
                  </strong>
                  <small>
                    {line.page_count} {en ? "pages" : "páginas"} · {line.copies}{" "}
                    {en ? "copies" : "copias"} · {line.printed_sides}{" "}
                    {en ? "printed sides" : "caras impresas"} ·{" "}
                    {line.physical_sheets}{" "}
                    {en ? "physical sheets" : "hojas físicas"}
                  </small>
                </div>
                <div>
                  <strong>
                    {money(
                      line.line_total_minor,
                      pricing.snapshot!.currency,
                      lang,
                    )}
                  </strong>
                  <small>
                    {line.billable_units} ×{" "}
                    {money(
                      line.tariff_snapshot.unit_price_minor,
                      pricing.snapshot!.currency,
                      lang,
                    )}{" "}
                    /{" "}
                    {line.tariff_snapshot.billing_unit === "printed_side"
                      ? en
                        ? "printed side"
                        : "cara impresa"
                      : en
                        ? "physical sheet"
                        : "hoja física"}
                  </small>
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {pricing.mode === "automatic" && (
        <p className="muted">
          {en
            ? "The server calculates prices after real file analysis. A price does not authorise opening or printing quarantined documents."
            : "El servidor calcula el precio después del análisis real. Un precio no autoriza abrir ni imprimir documentos en cuarentena."}
        </p>
      )}
    </section>
  );
}
