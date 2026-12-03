import { useEffect, useRef, useState } from "react";
import {
  decimalToPrintMinor,
  operationBookSchema,
  type OperationBook,
  type PrintProduct,
  type PrintPrinter,
  type OperationPrice,
  type OperationLine,
} from "@workspace/api-zod/go-print";
import { ApiError, businessPath, json, request } from "./api";
import { money } from "./i18n";
import { jobStateLabel, ImmediatePriceBreakdown } from "./immediate";
import type { Catalog, Detail, Lang } from "./types";
import { DeviceInventory, PrinterDeviceEditor } from "./printer-setup";
import { DesktopAgentPanel } from "./desktop-agent";
import type { DetectedPrintDevice } from "@workspace/api-zod/go-print";

export function localId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const s = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}
type Agent = {
  id: string;
  name: string;
  mode: "windows" | "simulated";
  enabled: boolean;
  last_seen_at: string | null;
  inventory?: DetectedPrintDevice[];
  inventory_at?: string | null;
};
type Configuration = OperationBook & {
  agents: Agent[];
  simulation_available: boolean;
  printer_checks?: PrinterCheck[];
};
export type PrinterCheck = {
  id: string;
  printer_id: string;
  state: string;
  settings: {
    queue: string;
    copies: number;
    options: { paper_size: string; orientation?: string };
    tray_id?: string | null;
  };
  result: { code: string; physical_sent: boolean } | null;
};
type AuthorisedRequest = <T>(path: string, options?: RequestInit) => Promise<T>;
export function useOperationsEditor({
  business,
  enabled,
  active,
  send,
  perform,
  onSaved,
}: {
  business: string | null;
  enabled: boolean;
  active: boolean;
  send: AuthorisedRequest;
  perform(work: () => Promise<void>): Promise<void>;
  onSaved(): Promise<void>;
}) {
  const [book, setBook] = useState<OperationBook | null>(null),
    [agents, setAgents] = useState<Agent[]>([]),
    [checks, setChecks] = useState<PrinterCheck[]>([]),
    [simulation, setSimulation] = useState(false),
    [prices, setPrices] = useState<Record<string, string>>({}),
    [sizeTexts, setSizeTexts] = useState<Record<string, string>>({}),
    [localError, setLocalError] = useState(""),
    [pair, setPair] = useState<{
      id: string;
      business_id: string;
      token: string;
      mode: string;
    } | null>(null);
  const dirty = useRef(false);
  async function load() {
    if (!business) return;
    const result = await send<Configuration>(
      businessPath(business) + "/operations",
    );
    setBook(
      operationBookSchema.parse({
        business_id: result.business_id,
        version: result.version,
        retention_minutes: result.retention_minutes,
        products: result.products,
        printers: result.printers,
        rules: result.rules,
      }),
    );
    setAgents(result.agents);
    setChecks(result.printer_checks ?? []);
    setSimulation(result.simulation_available);
    setPrices(
      Object.fromEntries(
        result.products.map((p) => [
          p.id,
          p.unit_price_minor === null
            ? ""
            : (p.unit_price_minor / 100).toFixed(2),
        ]),
      ),
    );
    setSizeTexts(
      Object.fromEntries(
        result.products.map((p) => [p.id, p.sizes.join(", ")]),
      ),
    );
    dirty.current = false;
    setLocalError("");
  }
  useEffect(() => {
    if (enabled && active && !book) void perform(load);
  }, [business, enabled, active]);
  useEffect(() => {
    if (!enabled) {
      setBook(null);
      setPair(null);
      setPrices({});
      setAgents([]);
      dirty.current = false;
    }
  }, [enabled]);
  const edit = (update: (b: OperationBook) => OperationBook) => {
    dirty.current = true;
    setLocalError("");
    setBook((previous) => (previous ? update(previous) : previous));
  };
  const product = (id: string, patch: Partial<PrintProduct>) =>
    edit((b) => ({
      ...b,
      products: b.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  const printer = (id: string, patch: Partial<PrintPrinter>) =>
    edit((b) => ({
      ...b,
      printers: b.printers.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
  async function save() {
    if (!book || !business) return;
    await perform(async () => {
      let parsed: OperationBook;
      try {
        parsed = operationBookSchema.parse({
          ...book,
          products: book.products.map((p) => ({
            ...p,
            sizes: csv(sizeTexts[p.id] ?? p.sizes.join(",")),
            unit_price_minor:
              (prices[p.id] ?? "").trim() === ""
                ? null
                : decimalToPrintMinor(prices[p.id]),
          })),
        });
      } catch {
        setLocalError(
          "Revisa nombres, precios, modalidades, referencias y límites. / Check names, prices, profiles, references and limits.",
        );
        return;
      }
      const { version, ...payload } = parsed;
      await send(businessPath(business) + "/operations", {
        ...json({ ...payload, expected_version: version }),
        method: "PUT",
      });
      await load();
      await onSaved();
    });
  }
  async function pairAgent(mode: "windows" | "simulated") {
    if (!business) return;
    await perform(async () => {
      setPair(
        await send(
          businessPath(business) + "/agents",
          json({
            name:
              mode === "windows"
                ? "Agente Windows pendiente de asociar"
                : "Agente de simulación local",
            mode,
          }),
        ),
      );
      const result = await send<Configuration>(
        businessPath(business) + "/operations",
      );
      setAgents(result.agents);
    });
  }
  async function prepareSimulation() {
    if (dirty.current) {
      setLocalError(
        "Guarda los cambios del borrador antes de preparar la simulación. / Save draft changes before preparing the simulation.",
      );
      return;
    }
    await perform(async () => {
      await send("/__demo/simulation/start", json({}));
      await load();
    });
  }
  return {
    desktopRequest: send,
    book,
    agents,
    simulation,
    prices,
    setPrices: (update: Parameters<typeof setPrices>[0]) => {
      dirty.current = true;
      setPrices(update);
    },
    sizeTexts,
    setSizeTexts: (update: Parameters<typeof setSizeTexts>[0]) => {
      dirty.current = true;
      setSizeTexts(update);
    },
    localError,
    pair,
    load,
    edit,
    product,
    printer,
    save,
    pairAgent,
    prepareSimulation,
    checks,
    refreshDevices: () =>
      perform(async () => {
        if (!business) return;
        await send(businessPath(business) + "/printers/refresh", json({}));
        const result = await send<Configuration>(
          businessPath(business) + "/operations",
        );
        setAgents(result.agents);
        setChecks(result.printer_checks ?? []);
      }),
    readDevices: () =>
      perform(async () => {
        if (!business) return;
        const result = await send<Configuration>(
          businessPath(business) + "/operations",
        );
        setAgents(result.agents);
        setChecks(result.printer_checks ?? []);
      }),
    checkPrinter: (
      id: string,
      index: number,
      copies: number,
      physical = false,
    ) =>
      perform(async () => {
        if (!business) return;
        if (dirty.current) {
          setLocalError(
            "Guarda la configuración antes de probar. / Save configuration before testing.",
          );
          return;
        }
        await send(
          businessPath(business) + "/printers/check",
          json({
            printer_id: id,
            request_key: localId(),
            profile_index: index,
            copies,
            physical_confirmed: physical,
          }),
        );
        const result = await send<Configuration>(
          businessPath(business) + "/operations",
        );
        setChecks(result.printer_checks ?? []);
      }),
    clear: () => {
      setBook(null);
      setPair(null);
      setPrices({});
    },
  };
}
export type OperationsEditor = ReturnType<typeof useOperationsEditor>;
const csv = (s: string) => [
  ...new Set(
    s
      .split(",")
      .map((v) => v.trim())
      .filter(Boolean),
  ),
];
export function OperationsWorkspace({
  view,
  editor: e,
  lang,
  busy,
  catalog,
  perform,
}: {
  view: string;
  editor: OperationsEditor;
  lang: Lang;
  busy: boolean;
  catalog: Catalog | null;
  perform(work: () => Promise<void>): Promise<void>;
}) {
  if (!["products", "printers", "routing"].includes(view)) return null;
  const es = lang === "es",
    b = e.book;
  if (!b)
    return <p>{es ? "Cargando configuración…" : "Loading configuration…"}</p>;
  const unitNames = {
    printed_side: es ? "cara impresa" : "printed side",
    physical_sheet: es ? "hoja física" : "physical sheet",
    copy: es ? "copia" : "copy",
    item: es ? "unidad" : "item",
  };
  const choiceName = (value: string) =>
    (
      ({
        black_white: es ? "Blanco y negro" : "Black & white",
        color: es ? "Color" : "Colour",
        portrait: es ? "Vertical" : "Portrait",
        landscape: es ? "Horizontal" : "Landscape",
        single: es ? "Una cara" : "Single sided",
        double: es ? "Doble cara" : "Double sided",
      }) as Record<string, string>
    )[value] ?? value;
  const fieldName = (key: string) =>
    (
      ({
        orientation: es ? "Orientación" : "Orientation",
        finish: es ? "Acabado" : "Finish",
        paper_size: es ? "Tamaño" : "Size",
        paper_type: es ? "Tipo de papel" : "Paper type",
        grammage: es ? "Gramaje (g/m²)" : "Grammage (g/m²)",
        color_mode: es ? "Color" : "Colour",
        sides: es ? "Caras" : "Sides",
        min_sheets: es ? "Desde hojas" : "Minimum sheets",
        max_sheets: es ? "Hasta hojas" : "Maximum sheets",
        priority: es ? "Prioridad" : "Priority",
      }) as Record<string, string>
    )[key] ?? key;
  const field = (
    label: string,
    value: string | number,
    onChange: (v: string) => void,
    type = "text",
  ) => (
    <label className="field">
      {label}
      <input
        type={type}
        value={value}
        disabled={busy}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
  const toggles = <T extends string>(
    label: string,
    values: readonly T[],
    selected: T[],
    onChange: (values: T[]) => void,
  ) => (
    <fieldset className="compact-checks">
      <legend>{label}</legend>
      {values.map((value) => (
        <label key={value}>
          <input
            type="checkbox"
            checked={selected.includes(value)}
            disabled={busy}
            onChange={(event) =>
              onChange(
                event.target.checked
                  ? [...selected, value]
                  : selected.filter((v) => v !== value),
              )
            }
          />
          {choiceName(value)}
        </label>
      ))}
    </fieldset>
  );
  return (
    <section className="workspace-section operations-sheet">
      <h2>
        {view === "products"
          ? es
            ? "Productos y servicios"
            : "Products and services"
          : view === "printers"
            ? es
              ? "Impresoras"
              : "Printers"
            : es
              ? "Reglas de distribución"
              : "Routing rules"}
      </h2>
      {e.localError && (
        <p role="alert" className="notice danger">
          {e.localError}
        </p>
      )}
      {view === "products" && (
        <>
          <details className="staff-help">
            <summary>{es ? "Tipos de precio" : "Price types"}</summary>
            <p>
              {es
                ? "Modalidad completa: sustituye la impresión básica. Suplemento: añade solo el coste adicional. Producto independiente: se cobra por unidad."
                : "Complete modality replaces basic printing. A supplement adds only the extra cost. Independent products are billed per item."}
            </p>
          </details>
          <div className="compact-sheet">
            <table className="products-table" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th>{es ? "Ofertado" : "Offered"}</th>
                  <th>
                    {es ? "Producto / configuración" : "Product / settings"}
                  </th>
                  <th>{es ? "Precio (€)" : "Price (€)"}</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {b.products.map((p) => (
                  <tr key={p.id} role="row">
                    <td role="cell">
                      <input
                        aria-label={`${es ? "Ofertado" : "Offered"}: ${p.name}`}
                        type="checkbox"
                        checked={p.active}
                        disabled={busy || p.retired}
                        onChange={(v) =>
                          e.product(p.id, { active: v.target.checked })
                        }
                      />
                    </td>
                    <td role="cell">
                      <input
                        aria-label={es ? "Nombre del producto" : "Product name"}
                        value={p.name}
                        disabled={busy}
                        placeholder={
                          es ? "Nombre del producto" : "Product name"
                        }
                        onChange={(v) =>
                          e.product(p.id, { name: v.target.value })
                        }
                      />
                      <details>
                        <summary>
                          {es
                            ? "Condiciones y compatibilidad"
                            : "Terms and compatibility"}
                          {p.retired ? (es ? " · Retirado" : " · Retired") : ""}
                        </summary>
                        <div className="compact-fields">
                          {field(
                            es ? "Descripción" : "Description",
                            p.description,
                            (v) => e.product(p.id, { description: v }),
                          )}
                          {field(
                            es ? "Categoría" : "Category",
                            p.category,
                            (v) => e.product(p.id, { category: v }),
                          )}
                          <label className="field">
                            {es ? "Tipo de precio" : "Price type"}
                            <select
                              disabled={busy}
                              value={p.pricing_kind}
                              onChange={(v) => {
                                const kind = v.target
                                  .value as PrintProduct["pricing_kind"];
                                e.product(p.id, {
                                  pricing_kind: kind,
                                  component:
                                    kind === "complete"
                                      ? "printing_material"
                                      : kind === "supplement"
                                        ? "material_upgrade"
                                        : "service",
                                  billing_unit:
                                    kind === "independent"
                                      ? "item"
                                      : "printed_side",
                                });
                              }}
                            >
                              <option value="complete">
                                {es
                                  ? "Modalidad completa"
                                  : "Complete modality"}
                              </option>
                              <option value="supplement">
                                {es
                                  ? "Suplemento incremental"
                                  : "Incremental supplement"}
                              </option>
                              <option value="independent">
                                {es
                                  ? "Producto independiente"
                                  : "Independent item"}
                              </option>
                            </select>
                          </label>
                          <label className="field">
                            {es ? "Unidad de cobro" : "Billing unit"}
                            <select
                              value={p.billing_unit}
                              disabled={busy}
                              onChange={(v) =>
                                e.product(p.id, {
                                  billing_unit: v.target
                                    .value as PrintProduct["billing_unit"],
                                })
                              }
                            >
                              {Object.entries(unitNames)
                                .filter(([key]) =>
                                  p.pricing_kind === "independent"
                                    ? key === "item"
                                    : key !== "item",
                                )
                                .map(([key, name]) => (
                                  <option key={key} value={key}>
                                    {name}
                                  </option>
                                ))}
                            </select>
                          </label>
                          {p.pricing_kind === "supplement" && (
                            <label className="field">
                              {es
                                ? "Concepto incremental"
                                : "Incremental component"}
                              <select
                                value={p.component}
                                onChange={(v) =>
                                  e.product(p.id, {
                                    component: v.target
                                      .value as PrintProduct["component"],
                                  })
                                }
                              >
                                <option value="material_upgrade">
                                  {es
                                    ? "Mejora de material"
                                    : "Material upgrade"}
                                </option>
                                <option value="finishing">
                                  {es ? "Acabado" : "Finishing"}
                                </option>
                                <option value="service">
                                  {es ? "Servicio" : "Service"}
                                </option>
                              </select>
                            </label>
                          )}
                          {field(
                            es
                              ? "Tamaños, separados por comas"
                              : "Sizes, comma separated",
                            e.sizeTexts[p.id] ?? p.sizes.join(", "),
                            (v) =>
                              e.setSizeTexts((previous) => ({
                                ...previous,
                                [p.id]: v,
                              })),
                          )}
                          {field(
                            es ? "Tipo de papel" : "Paper type",
                            p.paper_type,
                            (v) => e.product(p.id, { paper_type: v }),
                          )}
                          {field(
                            es ? "Acabado (opcional)" : "Finish (optional)",
                            p.finish ?? "",
                            (v) => e.product(p.id, { finish: v }),
                          )}
                          {field(
                            es
                              ? "Gramaje (g/m²), vacío si no aplica"
                              : "Grammage (g/m²), blank if not applicable",
                            p.grammage ?? "",
                            (v) =>
                              e.product(p.id, {
                                grammage: v === "" ? null : Number(v),
                              }),
                            "number",
                          )}
                          {toggles(
                            es ? "Color" : "Colour",
                            ["black_white", "color"] as const,
                            p.color_modes,
                            (v) => e.product(p.id, { color_modes: v }),
                          )}
                          {toggles(
                            es ? "Caras" : "Sides",
                            ["single", "double"] as const,
                            p.sides,
                            (v) => e.product(p.id, { sides: v }),
                          )}
                          <fieldset className="compact-checks">
                            <legend>
                              {es
                                ? "Impresoras compatibles (vacío: cualquiera compatible)"
                                : "Compatible printers (empty: any compatible printer)"}
                            </legend>
                            {b.printers.map((printer) => (
                              <label key={printer.id}>
                                <input
                                  type="checkbox"
                                  checked={p.printer_ids.includes(printer.id)}
                                  onChange={(v) =>
                                    e.product(p.id, {
                                      printer_ids: v.target.checked
                                        ? [...p.printer_ids, printer.id]
                                        : p.printer_ids.filter(
                                            (id) => id !== printer.id,
                                          ),
                                    })
                                  }
                                />
                                {printer.name}
                              </label>
                            ))}
                          </fieldset>
                          <label className="field">
                            {es ? "Impresora preferida" : "Preferred printer"}
                            <select
                              value={p.preferred_printer_id ?? ""}
                              onChange={(v) =>
                                e.product(p.id, {
                                  preferred_printer_id: v.target.value || null,
                                })
                              }
                            >
                              <option value="">
                                {es ? "Sin preferencia" : "No preference"}
                              </option>
                              {b.printers.map((printer) => (
                                <option key={printer.id} value={printer.id}>
                                  {printer.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            disabled={busy || p.retired}
                            onClick={() =>
                              e.product(p.id, { active: false, retired: true })
                            }
                          >
                            {es ? "Retirar de la oferta" : "Retire from offer"}
                          </button>
                        </div>
                      </details>
                    </td>
                    <td role="cell">
                      <span className="mobile-field-label">
                        {es ? "Precio (€)" : "Price (€)"}
                      </span>
                      <input
                        aria-label={`${es ? "Precio" : "Price"}: ${p.name}`}
                        inputMode="decimal"
                        value={e.prices[p.id] ?? ""}
                        placeholder="—"
                        disabled={busy}
                        onChange={(v) =>
                          e.setPrices((previous) => ({
                            ...previous,
                            [p.id]: v.target.value,
                          }))
                        }
                      />
                      <small>
                        {unitNames[p.billing_unit]} ·{" "}
                        {p.active
                          ? es
                            ? "Ofertado"
                            : "Offered"
                          : es
                            ? "No ofertado"
                            : "Not offered"}
                        {(e.prices[p.id] ?? "") === ""
                          ? es
                            ? " · Sin configurar"
                            : " · Unconfigured"
                          : ""}
                      </small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              e.edit((book) => ({
                ...book,
                products: [
                  ...book.products,
                  {
                    id: localId(),
                    name: "",
                    description: "",
                    category: "Impresión",
                    pricing_kind: "complete",
                    component: "printing_material",
                    unit_price_minor: null,
                    billing_unit: "printed_side",
                    sizes: [],
                    paper_type: "",
                    grammage: null,
                    color_modes: [],
                    sides: [],
                    printer_ids: [],
                    preferred_printer_id: null,
                    active: false,
                    retired: false,
                  },
                ],
              }))
            }
          >
            {es ? "Añadir producto" : "Add product"}
          </button>
        </>
      )}
      {view === "printers" && (
        <>
          <DesktopAgentPanel business={b.business_id} send={e.desktopRequest} lang={lang}/>
          <DeviceInventory editor={e} lang={lang} busy={busy} />
          <p className="notice">
            {es
              ? "Las capacidades deben confirmarse por el agente y el controlador antes de imprimir."
              : "Capabilities must be confirmed by the agent and driver before printing."}
          </p>
          {e.simulation && (
            <button disabled={busy} onClick={e.prepareSimulation}>
              {es
                ? "Preparar cola ficticia y borrado al finalizar"
                : "Prepare a fictional queue and delete files on completion"}
            </button>
          )}
          {b.printers.map((p) => (
            <article className="configuration-row" key={p.id}>
              <div className="compact-fields">
                {field(es ? "Nombre" : "Name", p.name, (v) =>
                  e.printer(p.id, { name: v }),
                )}
                <label className="check-line">
                  <input
                    type="checkbox"
                    checked={p.enabled}
                    disabled={busy}
                    onChange={(v) =>
                      e.printer(p.id, { enabled: v.target.checked })
                    }
                  />
                  {es ? "Habilitada" : "Enabled"}
                </label>
                <strong>
                  {p.capability_source === "unverified"
                    ? es
                      ? "Capacidades sin confirmar"
                      : "Unconfirmed capabilities"
                    : p.capability_source === "simulated"
                      ? es
                        ? "Solo simulación"
                        : "Simulation only"
                      : es
                        ? "Confirmadas por controlador"
                        : "Driver confirmed"}
                </strong>
              </div>
              <details>
                <summary>
                  {es
                    ? "Cola, capacidades y límites"
                    : "Queue, capabilities and limits"}
                </summary>
                <div className="compact-fields">
                  {field(es ? "Modelo" : "Model", p.model, (v) =>
                    e.printer(p.id, { model: v }),
                  )}
                  {field(
                    es
                      ? "Cola de Windows / identificador"
                      : "Windows queue / identifier",
                    p.queue,
                    (v) => e.printer(p.id, { queue: v }),
                  )}
                  {field(
                    es ? "Puerto o conexión" : "Port or connection",
                    p.connection,
                    (v) => e.printer(p.id, { connection: v }),
                  )}
                  <label className="field">
                    {es ? "Agente asociado" : "Associated agent"}
                    <select
                      value={p.agent_id ?? ""}
                      onChange={(v) => {
                        const agent = e.agents.find(
                          (a) => a.id === v.target.value,
                        );
                        e.printer(p.id, {
                          agent_id: agent?.id ?? null,
                          mode: agent?.mode ?? "windows",
                          capability_source: "unverified",
                        });
                      }}
                    >
                      <option value="">
                        {es ? "Sin asociar" : "Not associated"}
                      </option>
                      {e.agents
                        .filter((a) => a.enabled)
                        .map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} · {a.mode}
                          </option>
                        ))}
                    </select>
                  </label>
                  {(
                    [
                      "min_copies",
                      "max_copies",
                      "min_sheets",
                      "max_sheets",
                      "priority",
                    ] as const
                  ).map((key, i) =>
                    field(
                      [
                        es ? "Copias mínimas" : "Minimum copies",
                        es ? "Copias máximas" : "Maximum copies",
                        es ? "Hojas mínimas" : "Minimum sheets",
                        es ? "Hojas máximas" : "Maximum sheets",
                        es
                          ? "Prioridad (mayor primero)"
                          : "Priority (highest first)",
                      ][i],
                      p[key],
                      (v) => e.printer(p.id, { [key]: Number(v) }),
                      "number",
                    ),
                  )}
                </div>
                <p>
                  {es
                    ? "Cada fila es una combinación admitida; no se presuponen todas las combinaciones entre atributos."
                    : "Each row is one supported combination; no cross product of capabilities is assumed."}
                </p>
                <div className="printer-profiles">
                  {p.profiles.map((profile, index) => (
                    <div className="profile-row" key={index}>
                      {(
                        [
                          "paper_size",
                          "paper_type",
                          "grammage",
                          "color_mode",
                          "sides",
                        ] as const
                      ).map((key) =>
                        key === "color_mode" || key === "sides" ? (
                          <select
                            key={key}
                            aria-label={fieldName(key)}
                            value={profile[key]}
                            onChange={(v) =>
                              e.printer(p.id, {
                                profiles: p.profiles.map((value, i) =>
                                  i === index
                                    ? { ...value, [key]: v.target.value }
                                    : value,
                                ),
                              })
                            }
                          >
                            {(key === "color_mode"
                              ? ["black_white", "color"]
                              : ["single", "double"]
                            ).map((value) => (
                              <option key={value} value={value}>
                                {choiceName(value)}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            key={key}
                            aria-label={fieldName(key)}
                            placeholder={fieldName(key)}
                            value={profile[key] ?? ""}
                            type={key === "grammage" ? "number" : "text"}
                            onChange={(v) =>
                              e.printer(p.id, {
                                profiles: p.profiles.map((value, i) =>
                                  i === index
                                    ? {
                                        ...value,
                                        [key]:
                                          key === "grammage"
                                            ? v.target.value
                                              ? Number(v.target.value)
                                              : null
                                            : v.target.value,
                                      }
                                    : value,
                                ),
                              })
                            }
                          />
                        ),
                      )}
                      <button
                        onClick={() =>
                          e.printer(p.id, {
                            profiles: p.profiles.filter((_, i) => i !== index),
                          })
                        }
                      >
                        {es ? "Quitar" : "Remove"}
                      </button>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() =>
                    e.printer(p.id, {
                      profiles: [
                        ...p.profiles,
                        {
                          paper_size: "",
                          paper_type: "",
                          color_mode: "black_white",
                          sides: "single",
                          grammage: null,
                        },
                      ],
                    })
                  }
                >
                  {es ? "Añadir combinación" : "Add capability profile"}
                </button>
              </details>
              <PrinterDeviceEditor
                printer={p}
                editor={e}
                lang={lang}
                busy={busy}
              />
            </article>
          ))}
          <button
            disabled={busy}
            onClick={() =>
              e.edit((book) => ({
                ...book,
                printers: [
                  ...book.printers,
                  {
                    id: localId(),
                    name: "",
                    model: "",
                    queue: "",
                    connection: "",
                    enabled: false,
                    agent_id: null,
                    mode: "windows",
                    profiles: [],
                    capability_source: "unverified",
                    min_copies: 1,
                    max_copies: 1,
                    min_sheets: 1,
                    max_sheets: 1,
                    priority: 0,
                  },
                ],
              }))
            }
          >
            {es ? "Añadir impresora" : "Add printer"}
          </button>
          <details>
            <summary>
              {es ? "Asociar agente local" : "Pair local agent"}
            </summary>
            <p>
              {es
                ? "La credencial es exclusiva del negocio. Guárdala únicamente en el equipo autorizado. No se selecciona ni acciona ninguna impresora del ordenador."
                : "The credential is business scoped. Save it only on the authorised workstation. No system printer is selected or actuated."}
            </p>
            <button disabled={busy} onClick={() => e.pairAgent("windows")}>
              {es ? "Crear credencial Windows" : "Create Windows credential"}
            </button>
            {e.simulation && (
              <button disabled={busy} onClick={() => e.pairAgent("simulated")}>
                {es
                  ? "Crear credencial de simulación"
                  : "Create simulation credential"}
              </button>
            )}
            {e.pair && (
              <label className="field">
                {es
                  ? "Credencial privada (solo se muestra ahora)"
                  : "Private credential (shown once)"}
                <textarea
                  readOnly
                  rows={5}
                  value={JSON.stringify(
                    { ...e.pair, base_url: location.origin },
                    null,
                    2,
                  )}
                  onFocus={(v) => v.target.select()}
                />
              </label>
            )}
            {e.pair && (
              <a
                className="button"
                download="go-print-agent.json"
                href={
                  "data:application/json;charset=utf-8," +
                  encodeURIComponent(
                    JSON.stringify(
                      {
                        origin: location.origin,
                        business: e.pair.business_id,
                        id: e.pair.id,
                        token: e.pair.token,
                        mode: e.pair.mode,
                        journal_directory: ".go-print-journal",
                      },
                      null,
                      2,
                    ),
                  )
                }
              >
                {es
                  ? "Guardar configuración privada del agente"
                  : "Save private agent configuration"}
              </a>
            )}
          </details>
          <label className="field">
            {es
              ? "Eliminar archivos tras completar, en minutos (vacío: caducidad general)"
              : "Delete files after completion, minutes (blank: general expiry)"}
            <input
              type="number"
              min="0"
              max="43200"
              value={b.retention_minutes ?? ""}
              onChange={(v) =>
                e.edit((book) => ({
                  ...book,
                  retention_minutes: v.target.value
                    ? Number(v.target.value)
                    : null,
                }))
              }
            />
          </label>
        </>
      )}
      {view === "routing" && (
        <>
          <details className="staff-help">
            <summary>{es ? "Orden de asignación" : "Assignment order"}</summary>
            <p>
              {es
                ? "Compatibilidad y volumen; prioridad de regla; preferencia de producto; prioridad de impresora."
                : "Compatibility and volume; rule priority; product preference; printer priority."}
            </p>
          </details>
          {b.rules.map((r) => {
            const patch = (change: Partial<OperationBook["rules"][number]>) =>
              e.edit((book) => ({
                ...book,
                rules: book.rules.map((value) =>
                  value.id === r.id ? { ...value, ...change } : value,
                ),
              }));
            return (
              <article className="configuration-row" key={r.id}>
                <div className="compact-fields">
                  {field(es ? "Nombre de regla" : "Rule name", r.name, (v) =>
                    patch({ name: v }),
                  )}
                  <label className="field">
                    {es ? "Volumen aplicado a" : "Volume applies to"}
                    <select
                      value={r.volume_scope}
                      onChange={(v) =>
                        patch({
                          volume_scope: v.target.value as "document" | "order",
                        })
                      }
                    >
                      <option value="document">
                        {es ? "Este documento" : "This document"}
                      </option>
                      <option value="order">
                        {es ? "Todo el pedido" : "Whole order"}
                      </option>
                    </select>
                  </label>
                  <label className="field">
                    {es ? "Impresora" : "Printer"}
                    <select
                      value={r.printer_id}
                      onChange={(v) => patch({ printer_id: v.target.value })}
                    >
                      {b.printers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {(
                    [
                      "paper_size",
                      "paper_type",
                      "color_mode",
                      "sides",
                      "grammage",
                      "orientation",
                      "finish",
                      "min_sheets",
                      "max_sheets",
                      "priority",
                    ] as const
                  ).map((key) =>
                    key === "color_mode" ||
                    key === "sides" ||
                    key === "orientation" ? (
                      <label className="field" key={key}>
                        {fieldName(key)}
                        <select
                          value={r[key] ?? ""}
                          onChange={(v) =>
                            patch({ [key]: v.target.value || null })
                          }
                        >
                          <option value="">{es ? "Cualquiera" : "Any"}</option>
                          {(key === "color_mode"
                            ? ["black_white", "color"]
                            : key === "orientation"
                              ? ["portrait", "landscape"]
                              : ["single", "double"]
                          ).map((value) => (
                            <option key={value} value={value}>
                              {choiceName(value)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      field(
                        fieldName(key),
                        r[key] ?? "",
                        (v) =>
                          patch({
                            [key]: [
                              "grammage",
                              "min_sheets",
                              "max_sheets",
                              "priority",
                            ].includes(key)
                              ? v
                                ? Number(v)
                                : key === "priority"
                                  ? 0
                                  : null
                              : v || null,
                          }),
                        [
                          "grammage",
                          "min_sheets",
                          "max_sheets",
                          "priority",
                        ].includes(key)
                          ? "number"
                          : "text",
                      )
                    ),
                  )}
                  <label className="field">
                    {es ? "Producto (opcional)" : "Product (optional)"}
                    <select
                      value={r.product_id ?? ""}
                      onChange={(v) =>
                        patch({ product_id: v.target.value || null })
                      }
                    >
                      <option value="">{es ? "Todos" : "All"}</option>
                      {b.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="check-line">
                    <input
                      type="checkbox"
                      checked={r.enabled}
                      onChange={(v) => patch({ enabled: v.target.checked })}
                    />
                    {es ? "Activa" : "Enabled"}
                  </label>
                  <button
                    onClick={() =>
                      e.edit((book) => ({
                        ...book,
                        rules: book.rules.filter((value) => value.id !== r.id),
                      }))
                    }
                  >
                    {es ? "Retirar regla" : "Remove rule"}
                  </button>
                </div>
              </article>
            );
          })}
          <button
            disabled={busy || !b.printers.length}
            onClick={() =>
              e.edit((book) => ({
                ...book,
                rules: [
                  ...book.rules,
                  {
                    id: localId(),
                    name: "",
                    enabled: false,
                    priority: 0,
                    printer_id: book.printers[0].id,
                    product_id: null,
                    paper_size: null,
                    paper_type: null,
                    color_mode: null,
                    sides: null,
                    grammage: null,
                    min_sheets: null,
                    max_sheets: null,
                    volume_scope: "document",
                  },
                ],
              }))
            }
          >
            {es ? "Añadir regla" : "Add rule"}
          </button>
        </>
      )}
      <div className="button-row">
        <button className="primary" disabled={busy} onClick={e.save}>
          {es ? "Guardar configuración" : "Save configuration"}
        </button>
        <button disabled={busy} onClick={() => perform(e.load)}>
          {es
            ? "Recargar configuración guardada"
            : "Reload saved configuration"}
        </button>
      </div>
    </section>
  );
}

type DispatchPlan = {
  order_version: number;
  can_print: boolean;
  fixture_only: boolean;
  price: OperationPrice | null;
  plan: {
    document_id: string;
    printer: { id: string; name: string; mode: string } | null;
    reason: string | null;
    line: OperationLine;
  }[];
  alternatives: {
    document_id: string;
    printers: { id: string; name: string }[];
  }[];
  jobs: {
    id: string;
    document_id: string;
    state: string;
    error_code?: string | null;
  }[];
};
export function DispatchWorkspace({
  detail,
  lang,
  busy,
  send,
  perform,
  onUpdated,
}: {
  detail: Detail;
  lang: Lang;
  busy: boolean;
  send: AuthorisedRequest;
  perform(work: () => Promise<void>): Promise<void>;
  onUpdated(): Promise<void>;
}) {
  const [plan, setPlan] = useState<DispatchPlan | null>(null),
    [overrides, setOverrides] = useState<Record<string, string>>({}),
    [problem, setProblem] = useState(false);
  const es = lang === "es",
    base =
      businessPath(detail.order.business_id) +
      `/orders/${detail.order.id}/dispatch`;
  const payload = (next = overrides) => ({
    business_id: detail.order.business_id,
    order_id: detail.order.id,
    expected_version: detail.order.version,
    overrides: Object.entries(next)
      .filter(([, id]) => id)
      .map(([document_id, printer_id]) => ({ document_id, printer_id })),
  });
  async function load(next = overrides) {
    try {
      setPlan(await send<DispatchPlan>(base + "/plan", json(payload(next))));
      setProblem(false);
    } catch (e) {
      setProblem(true);
      throw e;
    }
  }
  useEffect(() => {
    setPlan(null);
    setOverrides({});
    void load({}).catch(() => {});
  }, [detail.order.id]);
  useEffect(() => {
    if (
      !plan?.jobs.some((job) =>
        ["pending", "enqueued", "processing"].includes(job.state),
      )
    )
      return;
    const timer = setTimeout(() => {
      void load().catch(() => {});
    }, 5000);
    return () => clearTimeout(timer);
  }, [
    detail.order.id,
    plan?.jobs.map((job) => job.id + job.state).join(","),
    plan,
  ]);
  return (
    <section className="workspace-section">
      <h2>{es ? "Imprimir ahora" : "Print now"}</h2>
      {problem && (
        <p className="notice warning">
          {es
            ? "Impresión bloqueada: faltan archivos autorizados, precio aceptado o configuración compatible."
            : "Printing blocked: authorised files, accepted price or compatible configuration are missing."}
        </p>
      )}
      {plan?.fixture_only && (
        <p className="notice warning">
          {es
            ? "Solo simulación con documento ficticio. Ninguna impresora física puede recibir este trabajo."
            : "Fictional document simulation only. No physical printer can receive this job."}
        </p>
      )}
      {plan?.price && (
        <strong>
          {money(plan.price.total_minor, "EUR", lang)} ·{" "}
          {es ? "Importe aceptado" : "Accepted price"}
        </strong>
      )}
      {plan?.price?.lines.map((line) => (
        <ImmediatePriceBreakdown
          key={line.document_id}
          line={line}
          lang={lang}
        />
      ))}
      {plan?.price?.items.map((item) => (
        <p key={item.product_snapshot.id}>
          {item.product_snapshot.name} · {item.quantity} ·{" "}
          {money(item.total_minor, "EUR", lang)}
        </p>
      ))}
      {plan?.plan.map((line) => (
        <article className="configuration-row" key={line.document_id}>
          <strong>
            {
              detail.documents.find((d) => d.id === line.document_id)
                ?.original_name
            }
          </strong>
          <p>
            {line.line.options.paper_size} · {line.line.options.paper_type}
            {line.line.options.grammage
              ? ` · ${line.line.options.grammage} g/m²`
              : ""}{" "}
            ·{" "}
            {line.line.options.color_mode === "color"
              ? es
                ? "Color"
                : "Colour"
              : es
                ? "Blanco y negro"
                : "Black & white"}{" "}
            ·{" "}
            {line.line.options.sides === "double"
              ? es
                ? "Doble cara"
                : "Duplex"
              : es
                ? "Una cara"
                : "Simplex"}{" "}
            · {line.line.copies} {es ? "copias" : "copies"}
          </p>
          <label className="field">
            {es ? "Impresora propuesta" : "Proposed printer"}
            <select
              disabled={busy || Boolean(plan.jobs.length)}
              value={overrides[line.document_id] ?? line.printer?.id ?? ""}
              onChange={(v) => {
                const next = {
                  ...overrides,
                  [line.document_id]: v.target.value,
                };
                setOverrides(next);
                void perform(() => load(next));
              }}
            >
              <option value="">
                {es ? "Sin impresora compatible" : "No compatible printer"}
              </option>
              {plan.jobs.length > 0 && line.printer && (
                <option value={line.printer.id}>{line.printer.name}</option>
              )}
              {plan.alternatives
                .find((a) => a.document_id === line.document_id)
                ?.printers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          {!line.printer && !plan.jobs.length && (
            <p className="sheet-error">
              {es
                ? "Ninguna cola cumple las opciones y los límites del trabajo."
                : "No queue meets this job's settings and limits."}
            </p>
          )}
        </article>
      ))}
      {plan?.jobs.map((job) => (
        <p role="status" key={job.id}>
          {
            detail.documents.find((d) => d.id === job.document_id)
              ?.original_name
          }{" "}
          · {jobStateLabel(job.state, lang)}
        </p>
      ))}
      <div className="button-row">
        <button
          className="primary"
          disabled={busy || !plan?.can_print || Boolean(plan.jobs.length)}
          onClick={() =>
            perform(async () => {
              await send(base + "/print", json(payload()));
              await load();
              await onUpdated();
            })
          }
        >
          {es ? "Imprimir" : "Print"}
        </button>
        <button disabled={busy} onClick={() => perform(() => load())}>
          {es ? "Actualizar cola" : "Refresh queue"}
        </button>
      </div>
      <small>
        {es
          ? "Aceptar en cola no significa impresión física completada. Si el resultado es incierto, no se reenvía automáticamente."
          : "Queue acceptance does not mean physical printing completed. Uncertain jobs are not automatically resent."}
      </small>
    </section>
  );
}
