import { useState } from "react";
import {
  printerSchema,
  type DetectedPrintDevice,
  type PrintPrinter,
} from "@workspace/api-zod/go-print";
import { localId, type OperationsEditor } from "./operations-workspace";
import type { Lang } from "./types";

export const gregorioEquipmentNotes = [
  ["HP M1212", "Blanco y negro · red"],
  ["DNP RX1", "Fotografía 10 × 15 cm · brillante · USB"],
  ["DNP DS80", "Fotografía 15 × 20 y 20 × 30 cm · brillante · USB"],
  [
    "Develop 258",
    "Blanco y negro/color · doble cara · A3 · vertical/horizontal · gramajes y tres bandejas declaradas, pendientes de verificar",
  ],
  [
    "HP M110",
    "Etiquetas de medio folio (dimensiones pendientes) · vertical/horizontal · USB",
  ],
] as const;
export function printerFromDevice(
  device: DetectedPrintDevice,
  agent: { id: string; mode: "windows" | "simulated" },
) {
  return printerSchema.parse({
    id: localId(),
    name: device.name,
    model: device.model,
    queue: device.queue,
    connection: device.connection,
    enabled: false,
    agent_id: agent.id,
    mode: agent.mode,
    profiles: [],
    capability_source: "unverified",
    min_copies: 1,
    max_copies: Math.min(10000, device.max_copies ?? 1),
    min_sheets: 1,
    max_sheets: 1,
    priority: 0,
    formats: device.formats
      .filter((f) => f.width_mm && f.height_mm)
      .map((f, i) => ({
        name:
          f.driver_id === "ISOA4"
            ? "A4"
            : f.driver_id === "ISOA3"
              ? "A3"
              : `Formato ${i + 1}`,
        driver_id: f.driver_id,
        width_mm: f.width_mm!,
        height_mm: f.height_mm!,
      })),
    media_mappings: [],
    trays: [],
  });
}
export function DeviceInventory({
  editor: e,
  lang,
  busy,
}: {
  editor: OperationsEditor;
  lang: Lang;
  busy: boolean;
}) {
  const es = lang === "es";
  return (
    <section className="device-inventory">
      <h3>{es ? "Añadir impresora detectada" : "Add a detected printer"}</h3>
      <div className="compact-fields">
        <button disabled={busy} onClick={e.refreshDevices}>
          {es ? "Detectar impresoras" : "Detect printers"}
        </button>
        <button disabled={busy} onClick={e.readDevices}>
          {es ? "Actualizar lista" : "Refresh list"}
        </button>
      </div>
      <p>
        {es
          ? "Conexión mediante el agente del ordenador de la imprenta."
          : "Connected through the agent on the shop workstation."}
      </p>
      {!e.agents.some((a) => a.inventory?.length) && (
        <p className="notice">
          {es
            ? "Esperando impresoras del agente Windows."
            : "Waiting for printers from the Windows agent."}
        </p>
      )}
      {e.agents.map((a) => (
        <div key={a.id}>
          <strong>
            {a.name} ·{" "}
            {a.mode === "simulated"
              ? es
                ? "SIMULACIÓN"
                : "SIMULATION"
              : "Windows"}
          </strong>
          {a.inventory_at && (
            <small> · {new Date(a.inventory_at).toLocaleString(lang)}</small>
          )}
          {a.inventory?.map((d) => (
            <article className="configuration-row" key={d.queue}>
              <strong>{d.name}</strong>
              <p>
                {d.model} · {d.connection_kind} · {d.connection}
              </p>
              <small>
                {d.status ||
                  (es ? "Estado no disponible" : "Status unavailable")}{" "}
                ·{" "}
                {d.online === false
                  ? es
                    ? "Sin conexión"
                    : "Offline"
                  : es
                    ? "Conexión física sin verificar"
                    : "Physical connection unverified"}
              </small>
              <details>
                <summary>
                  {es ? "Capacidades comunicadas" : "Reported capabilities"}
                </summary>
                <p>
                  {d.formats
                    .map(
                      (f) =>
                        `${f.driver_id} (${f.width_mm ?? "?"} × ${f.height_mm ?? "?"} mm)`,
                    )
                    .join(", ")}
                </p>
                <p>
                  {[
                    ...d.colors,
                    ...d.sides,
                    ...d.orientations,
                    ...d.media,
                  ].join(" · ")}
                </p>
                <p>
                  {es ? "Bandejas: " : "Bins: "}
                  {d.bins.map((b) => b.name).join(", ") || "—"}
                </p>
                {d.error && (
                  <p role="alert">
                    {es
                      ? "No se han podido leer todas las capacidades del controlador."
                      : "Driver capabilities could not be fully read."}
                  </p>
                )}
              </details>
              {e.book?.printers.some(
                (p) => p.agent_id === a.id && p.queue === d.queue,
              ) ? (
                <span className="status">{es ? "Asociada" : "Associated"}</span>
              ) : (
                <button
                  disabled={
                    busy ||
                    Boolean(d.error) ||
                    e.book?.printers.some(
                      (p) => p.agent_id === a.id && p.queue === d.queue,
                    )
                  }
                  onClick={() =>
                    e.edit((b) => ({
                      ...b,
                      printers: [...b.printers, printerFromDevice(d, a)],
                    }))
                  }
                >
                  {es
                    ? "Asociar al establecimiento"
                    : "Associate with business"}
                </button>
              )}
            </article>
          ))}
        </div>
      ))}
      {e.simulation && (
        <details>
          <summary>
            {es
              ? "Equipos comunicados por Gregorio · sin verificar"
              : "Gregorio equipment notes · unverified"}
          </summary>
          <p>
            {es
              ? "Estas fichas no habilitan equipos ni sustituyen la detección. Los nombres exactos de cola, bandejas y capacidades deben venir de Windows."
              : "These notes do not enable devices or replace discovery. Exact queues, bins and capabilities must come from Windows."}
          </p>
          {gregorioEquipmentNotes.map(([name, note]) => (
            <p key={name}>
              <strong>{name}</strong> · {note}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
export function PrinterDeviceEditor({
  printer: p,
  editor: e,
  lang,
  busy,
}: {
  printer: PrintPrinter;
  editor: OperationsEditor;
  lang: Lang;
  busy: boolean;
}) {
  const es = lang === "es",
    device = e.agents
      .find((a) => a.id === p.agent_id)
      ?.inventory?.find((d) => d.queue === p.queue);
  const [profileIndex, setProfileIndex] = useState(0),
    [copies, setCopies] = useState(1),
    [physical, setPhysical] = useState(false);
  const patch = (value: Partial<PrintPrinter>) => e.printer(p.id, value);
  const check = e.checks.find((c) => c.printer_id === p.id);
  const field = (
    label: string,
    value: string | number,
    change: (v: string) => void,
    type = "text",
  ) => (
    <label className="field" key={label}>
      {label}
      <input
        disabled={busy}
        type={type}
        value={value}
        onChange={(v) => change(v.target.value)}
      />
    </label>
  );
  return (
    <details className="device-editor">
      <summary>
        {es
          ? "Formatos, materiales, bandejas y prueba"
          : "Sizes, materials, bins and test"}
      </summary>
      <p className="notice">
        {es
          ? "El controlador valida la compatibilidad. Confirma el papel cargado en cada bandeja."
          : "The driver checks compatibility. Confirm the paper loaded in each bin."}
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>
                {es ? "Nombre comercial del formato" : "Commercial size name"}
              </th>
              <th>mm</th>
              <th>{es ? "Controlador" : "Driver"}</th>
            </tr>
          </thead>
          <tbody>
            {p.formats?.map((f, i) => (
              <tr key={i}>
                <td>
                  <input
                    aria-label={es ? "Nombre del formato" : "Size name"}
                    disabled={busy}
                    value={f.name}
                    onChange={(v) =>
                      patch({
                        formats: p.formats!.map((a, j) =>
                          j === i ? { ...a, name: v.target.value } : a,
                        ),
                      })
                    }
                  />
                </td>
                <td>
                  {f.width_mm} × {f.height_mm}
                </td>
                <td>{f.driver_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!p.formats?.length && (
        <p>
          {es
            ? "Asocia una cola detectada para obtener sus formatos y dimensiones; medio folio no se presupone A5."
            : "Associate a detected queue for exact sizes and dimensions; half-sheet is not assumed to mean A5."}
        </p>
      )}
      <h4>
        {es
          ? "Papel del negocio → material del controlador"
          : "Business paper → driver media"}
      </h4>
      {p.media_mappings?.map((m, i) => (
        <div className="compact-fields" key={i}>
          {field(es ? "Nombre del papel" : "Paper name", m.paper_type, (v) =>
            patch({
              media_mappings: p.media_mappings!.map((a, j) =>
                j === i ? { ...a, paper_type: v } : a,
              ),
            }),
          )}
          <label className="field">
            {es ? "Material comunicado" : "Reported media"}
            <select
              value={m.driver_id}
              disabled={busy}
              onChange={(v) =>
                patch({
                  media_mappings: p.media_mappings!.map((a, j) =>
                    j === i ? { ...a, driver_id: v.target.value } : a,
                  ),
                })
              }
            >
              <option value="">—</option>
              {device?.media.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <button
            disabled={busy}
            onClick={() =>
              patch({
                media_mappings: p.media_mappings?.filter((_, j) => j !== i),
              })
            }
          >
            {es ? "Quitar" : "Remove"}
          </button>
        </div>
      ))}
      <button
        disabled={busy || !device?.media.length}
        onClick={() =>
          patch({
            media_mappings: [
              ...(p.media_mappings ?? []),
              { paper_type: "", driver_id: device!.media[0] },
            ],
          })
        }
      >
        {es ? "Añadir material" : "Add media"}
      </button>
      <h4>
        {es
          ? "Orientación, volteo y acabado por combinación"
          : "Orientation, binding and finish per profile"}
      </h4>
      <details>
        <summary>{es ? "Servicios asignados" : "Assigned services"}</summary>
        {e.book?.products
          .filter((v) => !v.retired)
          .map((v) => (
            <label className="check-line" key={v.id}>
              <input
                type="checkbox"
                disabled={busy}
                checked={v.printer_ids.includes(p.id)}
                onChange={(event) =>
                  e.product(v.id, {
                    printer_ids: event.target.checked
                      ? [...v.printer_ids, p.id]
                      : v.printer_ids.filter((id) => id !== p.id),
                  })
                }
              />
              {v.name} ·{" "}
              {v.active
                ? es
                  ? "Ofertado"
                  : "Offered"
                : es
                  ? "No ofertado"
                  : "Not offered"}
            </label>
          ))}
        <p>
          {es
            ? "Sin impresoras restringidas, el producto admite cualquier equipo técnicamente compatible."
            : "Without a printer restriction, a product allows any technically compatible device."}
        </p>
      </details>
      {p.profiles.map((v, i) => (
        <div className="compact-fields" key={i}>
          <strong>
            {v.paper_size} · {v.paper_type} · {i + 1}
          </strong>
          <select
            aria-label={es ? "Orientación" : "Orientation"}
            value={v.orientation ?? "portrait"}
            disabled={busy}
            onChange={(event) =>
              patch({
                profiles: p.profiles.map((a, j) =>
                  j === i
                    ? {
                        ...a,
                        orientation: event.target.value as
                          "portrait" | "landscape",
                      }
                    : a,
                ),
              })
            }
          >
            <option value="portrait">{es ? "Vertical" : "Portrait"}</option>
            <option value="landscape">{es ? "Horizontal" : "Landscape"}</option>
          </select>
          {v.sides === "double" && (
            <select
              aria-label={es ? "Volteo" : "Duplex binding"}
              disabled={busy}
              value={v.duplex_binding ?? "long_edge"}
              onChange={(event) =>
                patch({
                  profiles: p.profiles.map((a, j) =>
                    j === i
                      ? {
                          ...a,
                          duplex_binding: event.target.value as
                            "long_edge" | "short_edge",
                        }
                      : a,
                  ),
                })
              }
            >
              <option value="long_edge">
                {es ? "Borde largo" : "Long edge"}
              </option>
              <option value="short_edge">
                {es ? "Borde corto" : "Short edge"}
              </option>
            </select>
          )}
          {field(es ? "Acabado" : "Finish", v.finish ?? "", (value) =>
            patch({
              profiles: p.profiles.map((a, j) =>
                j === i ? { ...a, finish: value } : a,
              ),
            }),
          )}
        </div>
      ))}
      <h4>{es ? "Papel cargado por bandeja" : "Loaded stock per bin"}</h4>
      {p.trays?.map((t, i) => (
        <div className="configuration-row" key={t.id}>
          <div className="compact-fields">
            {field(es ? "Nombre" : "Name", t.name, (v) =>
              patch({
                trays: p.trays!.map((a, j) =>
                  j === i ? { ...a, name: v } : a,
                ),
              }),
            )}
            <label className="field">
              {es ? "Bandeja detectada" : "Detected bin"}
              <select
                value={t.driver_id ?? ""}
                disabled={busy}
                onChange={(v) =>
                  patch({
                    trays: p.trays!.map((a, j) =>
                      j === i ? { ...a, driver_id: v.target.value || null } : a,
                    ),
                  })
                }
              >
                <option value="">
                  {es
                    ? "Selección automática no disponible"
                    : "Automatic selection unavailable"}
                </option>
                {device?.bins.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            {(["paper_size", "paper_type", "grammage", "finish"] as const).map(
              (k) =>
                field(
                  {
                    paper_size: es ? "Formato" : "Size",
                    paper_type: es ? "Papel" : "Paper",
                    grammage: "g/m²",
                    finish: es ? "Acabado" : "Finish",
                  }[k],
                  t[k] ?? "",
                  (value) =>
                    patch({
                      trays: p.trays!.map((a, j) =>
                        j === i
                          ? {
                              ...a,
                              [k]:
                                k === "grammage"
                                  ? value
                                    ? Number(value)
                                    : null
                                  : value,
                            }
                          : a,
                      ),
                    }),
                  k === "grammage" ? "number" : "text",
                ),
            )}
            <label className="check-line">
              <input
                type="checkbox"
                disabled={busy}
                checked={t.enabled}
                onChange={(v) =>
                  patch({
                    trays: p.trays!.map((a, j) =>
                      j === i ? { ...a, enabled: v.target.checked } : a,
                    ),
                  })
                }
              />
              {es ? "Habilitada" : "Enabled"}
            </label>
            <label className="check-line">
              <input
                type="checkbox"
                disabled={busy}
                checked={t.operator_confirmed}
                onChange={(v) =>
                  patch({
                    trays: p.trays!.map((a, j) =>
                      j === i
                        ? { ...a, operator_confirmed: v.target.checked }
                        : a,
                    ),
                  })
                }
              />
              {es
                ? "He comprobado el papel cargado"
                : "I checked the loaded stock"}
            </label>
            <button
              disabled={busy}
              onClick={() =>
                patch({ trays: p.trays?.filter((_, j) => j !== i) })
              }
            >
              {es ? "Quitar" : "Remove"}
            </button>
          </div>
        </div>
      ))}
      <button
        disabled={busy}
        onClick={() =>
          patch({
            trays: [
              ...(p.trays ?? []),
              {
                id: localId(),
                name: "",
                driver_id: null,
                enabled: false,
                paper_size: "",
                paper_type: "",
                grammage: null,
                finish: "",
                operator_confirmed: false,
              },
            ],
          })
        }
      >
        {es
          ? "Añadir bandeja / declaración de papel"
          : "Add bin / stock declaration"}
      </button>
      {!device?.bins.length && (
        <p className="notice">
          {es
            ? "El controlador no ha comunicado bandejas seleccionables. No se habilita selección automática."
            : "The driver has not reported selectable bins. Automatic selection remains unavailable."}
        </p>
      )}
      <h4>{es ? "Probar impresora" : "Test printer"}</h4>
      <div className="compact-fields">
        <label className="field">
          {es ? "Combinación" : "Profile"}
          <select
            value={profileIndex}
            onChange={(v) => setProfileIndex(Number(v.target.value))}
          >
            {p.profiles.map((v, i) => (
              <option key={i} value={i}>
                {i + 1}: {v.paper_size} · {v.paper_type} ·{" "}
                {v.orientation === "landscape"
                  ? es
                    ? "Horizontal"
                    : "Landscape"
                  : es
                    ? "Vertical"
                    : "Portrait"}
              </option>
            ))}
          </select>
        </label>
        {field(
          es ? "Copias de prueba" : "Test copies",
          copies,
          (v) => setCopies(Number(v)),
          "number",
        )}
        <button
          disabled={busy || !p.profiles.length}
          onClick={() => e.checkPrinter(p.id, profileIndex, copies)}
        >
          {es
            ? "Comprobar agente y parámetros (sin imprimir)"
            : "Check agent and parameters (no printing)"}
        </button>
      </div>
      <label className="check-line">
        <input
          type="checkbox"
          checked={physical}
          onChange={(v) => setPhysical(v.target.checked)}
        />
        {es
          ? "Autorizo una prueba física con un documento ficticio autorizado"
          : "I authorise a physical test with an authorised fictional document"}
      </label>
      <button
        disabled={busy || !physical || !p.profiles.length}
        onClick={() => e.checkPrinter(p.id, profileIndex, copies, true)}
      >
        {es ? "Solicitar prueba física" : "Request physical test"}
      </button>
      <p className="notice">
        {es
          ? "La prueba física permanece bloqueada hasta disponer del renderizador seguro y un documento autorizado. Comprobar parámetros no envía papel a la impresora."
          : "Physical tests remain blocked until a trusted renderer and authorised document are available. Parameter checks do not send paper to a printer."}
      </p>
      {check && (
        <p role="status">
          {{
            pending: es ? "Pendiente del agente" : "Awaiting agent",
            passed: es ? "Parámetros comprobados" : "Parameters checked",
            blocked: es ? "Prueba bloqueada" : "Test blocked",
            error: es ? "Revisar error" : "Review error",
          }[check.state as "pending" | "passed" | "blocked" | "error"] ??
            check.state}{" "}
          · {check.settings.queue} · {check.settings.options.paper_size} ·{" "}
          {check.settings.options.orientation === "landscape"
            ? es
              ? "Horizontal"
              : "Landscape"
            : es
              ? "Vertical"
              : "Portrait"}{" "}
          · {check.settings.copies} {es ? "copias" : "copies"} ·{" "}
          {p.trays?.find((t) => t.driver_id === check.settings.tray_id)?.name ??
            (es ? "Sin bandeja asignada" : "No assigned bin")}
          <br />
          {check.result?.code}
          <br />
          {es
            ? "No se ha enviado impresión física."
            : "No physical print was sent."}
        </p>
      )}
    </details>
  );
}
