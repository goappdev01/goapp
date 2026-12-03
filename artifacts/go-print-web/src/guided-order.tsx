import type { FormEvent, ReactNode } from "react";
import { money } from "./i18n";
import {
  PRINT_LIMITS,
  type PrintOption,
  type PrintShop,
} from "@workspace/api-zod/go-print";
import { ApiError } from "./api";
import type { DocumentSettingDraft } from "./client-pricing";
import type { Document, Lang, PrivateAccess } from "./types";
import { OrbitIcon } from "./orbital";

export const guidedManualPath = (hasOrder: boolean) =>
  hasOrder ? ["status"] : ["documents"];
export function canApplyOrderRefresh(
  sequence: number,
  latestSequence: number,
  requested: Pick<PrivateAccess, "business" | "order">,
  current: Pick<PrivateAccess, "business" | "order"> | null,
) {
  return (
    sequence === latestSequence &&
    current?.business === requested.business &&
    current?.order === requested.order
  );
}
export function fileMime(
  file: Pick<File, "type" | "name">,
): "application/pdf" | "image/jpeg" | "image/png" {
  const mime =
    file.type ||
    (/\.pdf$/i.test(file.name)
      ? "application/pdf"
      : /\.jpe?g$/i.test(file.name)
        ? "image/jpeg"
        : /\.png$/i.test(file.name)
          ? "image/png"
          : "");
  if (!["application/pdf", "image/jpeg", "image/png"].includes(mime))
    throw new ApiError("FILE_TYPE_NOT_SUPPORTED", 422);
  return mime as ReturnType<typeof fileMime>;
}
// Metadata checks only; no parsing, object URLs or previews before real analysis.
export function appendDraftFiles<
  T extends Pick<File, "name" | "type" | "size">,
>(
  current: T[],
  added: T[],
  shop?: Pick<PrintShop, "max_files" | "max_file_bytes" | "max_order_bytes">,
): T[] {
  const next = [...current, ...added];
  if (next.length > (shop?.max_files ?? PRINT_LIMITS.files))
    throw new ApiError("FILE_COUNT_EXCEEDED", 422);
  for (const file of next) {
    fileMime(file);
    if (
      !file.size ||
      file.size > (shop?.max_file_bytes ?? PRINT_LIMITS.fileBytes)
    )
      throw new ApiError("FILE_SIZE_EXCEEDED", 413);
  }
  if (
    next.reduce((total, file) => total + file.size, 0) >
    (shop?.max_order_bytes ?? PRINT_LIMITS.orderBytes)
  )
    throw new ApiError("ORDER_SIZE_EXCEEDED", 413);
  return next;
}
export function retainRetryFiles<T>(
  files: Record<string, T>,
  documents: Document[],
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(files).filter(([id]) =>
      documents.some(
        (doc) => doc.id === id && !doc.uploaded && doc.status === "quarantined",
      ),
    ),
  );
}
export function optionDescription(option: PrintOption, lang: Lang) {
  const es = lang === "es";
  return `${option.options.paper_size} · ${option.options.color_mode === "color" ? (es ? "Color" : "Colour") : es ? "Blanco y negro" : "Black & white"} · ${option.options.sides === "double" ? (es ? "Doble cara" : "Double sided") : es ? "Una cara" : "Single sided"} · ${option.options.paper_type}`;
}
// These are UI choices only. The API still receives the existing option id and copies.
export function printingChoices(
  draft: DocumentSettingDraft,
  options: PrintOption[],
) {
  const selected = options.find(
    (option) => option.id === draft.print_option_id,
  );
  return {
    paper_size: draft.paper_size ?? selected?.options.paper_size ?? "",
    color_mode: draft.color_mode ?? selected?.options.color_mode ?? "",
    sides: draft.sides ?? selected?.options.sides ?? "",
    paper_type: draft.paper_type ?? selected?.options.paper_type ?? "",
  };
}
export function changePrintingChoice(
  draft: DocumentSettingDraft,
  patch: Partial<DocumentSettingDraft>,
  options: PrintOption[],
): DocumentSettingDraft {
  const next = {
    ...draft,
    ...printingChoices(draft, options),
    ...patch,
  } as DocumentSettingDraft;
  // Changing an earlier dimension may invalidate later choices; never invent a replacement.
  const matchingSize = options.filter(
    (option) => option.options.paper_size === next.paper_size,
  );
  if (
    !matchingSize.some(
      (option) => option.options.color_mode === next.color_mode,
    )
  )
    next.color_mode = undefined;
  const matchingColour = matchingSize.filter(
    (option) => option.options.color_mode === next.color_mode,
  );
  if (!matchingColour.some((option) => option.options.sides === next.sides))
    next.sides = undefined;
  const matching = matchingColour.filter(
    (option) => option.options.sides === next.sides,
  );
  const papers = [
    ...new Set(matching.map((option) => option.options.paper_type)),
  ];
  if (!papers.includes(next.paper_type ?? ""))
    next.paper_type = papers.length === 1 ? papers[0] : undefined;
  next.print_option_id =
    matching.find((option) => option.options.paper_type === next.paper_type)
      ?.id ?? "";
  return next;
}
export function orderSheetErrors(
  files: Pick<File, "name">[],
  settings: DocumentSettingDraft[],
  options: PrintOption[],
  deadline: string,
  maxCopies: number,
  lang: Lang,
  immediate = false,
) {
  const es = lang === "es";
  const documents = files.map((_file, index) => {
    const draft = settings[index] ?? { print_option_id: "", copies: "" };
    const choice = printingChoices(draft, options);
    if (!choice.paper_size)
      return es
        ? "Selecciona el formato de impresión"
        : "Select the print format";
    if (!choice.color_mode)
      return es
        ? "Selecciona blanco y negro o color"
        : "Select black & white or colour";
    if (!choice.sides)
      return es
        ? "Selecciona una cara o doble cara"
        : "Select single or double sided";
    if (!options.some((option) => option.id === draft.print_option_id))
      return es
        ? "Selecciona una modalidad disponible"
        : "Select an available modality";
    if (
      !Number.isInteger(Number(draft.copies)) ||
      Number(draft.copies) < 1 ||
      Number(draft.copies) > maxCopies
    )
      return es
        ? `Indica entre 1 y ${maxCopies} copias`
        : `Enter between 1 and ${maxCopies} copies`;
    return "";
  });
  const collection =
    !immediate && (!deadline || !Number.isFinite(Date.parse(deadline)))
      ? es
        ? "Indica la fecha y hora de recogida"
        : "Enter a collection date and time"
      : "";
  const filesError = files.length
    ? ""
    : es
      ? "Sube un archivo para imprimir"
      : "Upload a file to print";
  return {
    documents,
    collection,
    files: filesError,
    valid: !filesError && !collection && documents.every((error) => !error),
  };
}
export type GuidedOrderProps = {
  lang: Lang;
  files: File[];
  settings: DocumentSettingDraft[];
  options: PrintOption[];
  shop: PrintShop;
  mode: "automatic" | "special";
  deadline: string;
  busy: boolean;
  attempted?: boolean;
  immediate?: boolean;
  preparing?: boolean;
  linePrices?: number[];
  totalMinor?: number;
  documentOptions?(index: number): PrintOption[];
  documentExtras?(index: number): ReactNode;
  additionalItems?: ReactNode;
  statusNotice?: ReactNode;
  onFixture?(): void;
  submitLabel?: string;
  hideLibrary?: boolean;
  onFiles(files: File[]): void;
  onRemove(file: File): void;
  onSetting(index: number, patch: Partial<DocumentSettingDraft>): void;
  onDeadline(value: string): void;
  onSubmit(event: FormEvent): void;
  onMode(mode: "automatic" | "special"): void;
};
export function GuidedOrder(props: GuidedOrderProps) {
  const {
    lang,
    files,
    settings,
    options,
    shop,
    mode,
    deadline,
    busy,
    attempted,
  } = props;
  const es = lang === "es";
  const errors = orderSheetErrors(
    files,
    settings,
    options,
    deadline,
    shop.max_copies,
    lang,
    Boolean(props.immediate),
  );
  const pending = es
    ? "Precio pendiente de confirmar"
    : "Price awaiting confirmation";
  return (
    <form
      className="guided-order order-sheet"
      noValidate
      onSubmit={(event) => {
        const form = event.currentTarget;
        props.onSubmit(event);
        if (!errors.valid)
          requestAnimationFrame(() =>
            form
              .querySelector(".sheet-error")
              ?.scrollIntoView({ block: "center" }),
          );
      }}
    >
      {props.statusNotice}
      <label className="guided-upload">
        {files.length
          ? es
            ? "Añadir otro archivo"
            : "Add another file"
          : es
            ? "Subir archivo"
            : "Upload file"}
        <input
          aria-label={es ? "Subir archivo" : "Upload file"}
          type="file"
          multiple
          accept="application/pdf,image/jpeg,image/png"
          disabled={busy}
          onChange={(event) => {
            props.onFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
      </label>
      {props.onFixture && (
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={props.onFixture}
        >
          {es
            ? "Usar documento ficticio en blanco"
            : "Use a blank test document"}
        </button>
      )}
      <small className="sheet-limits">
        PDF · JPG · PNG · {shop.max_files} {es ? "archivos" : "files"} ·{" "}
        {shop.max_file_bytes / 1048576} MB/{es ? "archivo" : "file"} ·{" "}
        {shop.max_order_bytes / 1048576} MB {es ? "en total" : "total"}
      </small>
      {attempted && errors.files && (
        <p className="sheet-error" role="alert">
          {errors.files}
        </p>
      )}
      <div className="sheet-documents">
        {files.map((file, index) => {
          const options = props.documentOptions?.(index) ?? props.options;
          const draft = settings[index],
            choice = printingChoices(draft, options);
          const sizes = [
            ...new Set(options.map((option) => option.options.paper_size)),
          ];
          const colours = [
            ...new Set(
              options
                .filter(
                  (option) =>
                    !choice.paper_size ||
                    option.options.paper_size === choice.paper_size,
                )
                .map((option) => option.options.color_mode),
            ),
          ];
          const sides = [
            ...new Set(
              options
                .filter(
                  (option) =>
                    (!choice.paper_size ||
                      option.options.paper_size === choice.paper_size) &&
                    (!choice.color_mode ||
                      option.options.color_mode === choice.color_mode),
                )
                .map((option) => option.options.sides),
            ),
          ];
          const papers = [
            ...new Set(
              options
                .filter(
                  (option) =>
                    option.options.paper_size === choice.paper_size &&
                    option.options.color_mode === choice.color_mode &&
                    option.options.sides === choice.sides,
                )
                .map((option) => option.options.paper_type),
            ),
          ];
          const error = attempted ? errors.documents[index] : "";
          const controls = (
            label: string,
            key: "paper_size" | "color_mode" | "sides" | "paper_type",
            values: string[],
            names: (value: string) => string,
          ) => (
            <fieldset className="sheet-choice" disabled={busy}>
              <legend>{label}</legend>
              <div role="group" aria-label={`${label}: ${file.name}`}>
                {values.map((value) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={choice[key] === value}
                    onClick={() =>
                      props.onSetting(
                        index,
                        changePrintingChoice(draft, { [key]: value }, options),
                      )
                    }
                  >
                    {names(value)}
                  </button>
                ))}
              </div>
            </fieldset>
          );
          return (
            <article
              className={`sheet-document ${error ? "has-error" : ""}`}
              key={index}
              aria-label={file.name}
            >
              <header>
                <strong>{file.name}</strong>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`${es ? "Quitar" : "Remove"}: ${file.name}`}
                  onClick={() => props.onRemove(file)}
                >
                  ×
                </button>
              </header>
              {props.documentExtras?.(index)}
              <div className="sheet-settings">
                {controls(
                  es ? "Formato" : "Format",
                  "paper_size",
                  sizes,
                  (value) => value,
                )}
                {controls(
                  es ? "Color" : "Colour",
                  "color_mode",
                  colours,
                  (value) =>
                    value === "color"
                      ? es
                        ? "Color"
                        : "Colour"
                      : es
                        ? "Blanco y negro"
                        : "Black & white",
                )}
                {controls(es ? "Caras" : "Sides", "sides", sides, (value) =>
                  value === "double"
                    ? es
                      ? "Doble cara"
                      : "Double sided"
                    : es
                      ? "Una cara"
                      : "Single sided",
                )}
                {papers.length > 1 &&
                  controls(
                    es ? "Papel" : "Paper",
                    "paper_type",
                    papers,
                    (value) => value,
                  )}
                <label className="sheet-copies">
                  {es ? "Copias" : "Copies"}
                  <div className="copy-stepper">
                    <button
                      type="button"
                      aria-label={`${es ? "Reducir copias" : "Decrease copies"}: ${file.name}`}
                      disabled={busy || Number(draft.copies) <= 1}
                      onClick={() =>
                        props.onSetting(index, {
                          copies: String(
                            Math.max(1, (Number(draft.copies) || 1) - 1),
                          ),
                        })
                      }
                    >
                      −
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min="1"
                      max={shop.max_copies}
                      step="1"
                      disabled={busy}
                      value={draft.copies}
                      aria-label={`${es ? "Copias" : "Copies"}: ${file.name}`}
                      aria-invalid={Boolean(
                        error && error.includes(es ? "copias" : "copies"),
                      )}
                      onChange={(event) =>
                        props.onSetting(index, { copies: event.target.value })
                      }
                    />
                    <button
                      type="button"
                      aria-label={`${es ? "Aumentar copias" : "Increase copies"}: ${file.name}`}
                      disabled={busy || Number(draft.copies) >= shop.max_copies}
                      onClick={() =>
                        props.onSetting(index, {
                          copies: String(
                            Math.min(
                              shop.max_copies,
                              (Number(draft.copies) || 0) + 1,
                            ),
                          ),
                        })
                      }
                    >
                      +
                    </button>
                  </div>
                </label>
              </div>
              {error && (
                <p className="sheet-error" role="alert">
                  {error}
                </p>
              )}
              <small className="sheet-line-price">
                {props.linePrices?.[index] !== undefined
                  ? money(props.linePrices[index], "EUR", lang)
                  : pending}
              </small>
            </article>
          );
        })}
      </div>
      {!options.length && (
        <p className="notice warning">
          {es
            ? "No hay modalidades disponibles con tarifa. Puedes solicitar un presupuesto especial."
            : "No tariffed modalities available. You can request a special quote."}
        </p>
      )}
      {props.additionalItems}
      {!props.immediate && (
        <label className="field sheet-collection">
          {es ? "Recogida solicitada" : "Requested collection"}
          <input
            type="datetime-local"
            required
            disabled={busy}
            value={deadline}
            aria-invalid={Boolean(attempted && errors.collection)}
            onInput={(event) => props.onDeadline(event.currentTarget.value)}
            onChange={(event) => props.onDeadline(event.target.value)}
          />
        </label>
      )}
      {attempted && errors.collection && (
        <p className="sheet-error" role="alert">
          {errors.collection}
        </p>
      )}
      <div className="sheet-total">
        <span>Total</span>
        <strong>
          {props.totalMinor !== undefined
            ? money(props.totalMinor, "EUR", lang)
            : pending}
        </strong>
      </div>
      <small>
        {props.immediate
          ? es
            ? "Imprimir ahora · Pago en el establecimiento"
            : "Print now · Pay at the shop"
          : es
            ? "Pago en el establecimiento · Recogida pendiente de aceptación."
            : "Pay at the shop · Collection subject to acceptance."}
      </small>
      <button
        className="primary sheet-go"
        type="submit"
        disabled={busy || props.preparing}
      >
        {props.preparing
          ? es
            ? "Calculando…"
            : "Calculating…"
          : busy
            ? es
              ? "Enviando…"
              : "Sending…"
            : (props.submitLabel ?? "GO")}
      </button>
      {props.totalMinor === undefined && (
        <small className="sheet-security">
          {es
            ? "Análisis de seguridad aún no disponible. Tu solicitud queda pendiente de precio y no inicia la impresión."
            : "Security analysis is not available yet. Your request awaits a price and does not start printing."}
        </small>
      )}
      {!props.immediate && (
        <details className="sheet-extra">
          <summary>{es ? "Trabajo especial" : "Special work"}</summary>
          <label className="guided-special">
            <input
              type="checkbox"
              checked={mode === "special"}
              disabled={busy}
              onChange={(event) =>
                props.onMode(event.target.checked ? "special" : "automatic")
              }
            />
            {es ? "Solicitar presupuesto especial" : "Request a special quote"}
          </label>
          {mode === "special" && (
            <small>
              {es
                ? "Las opciones y copias se aplican a todos los archivos de esta solicitud especial."
                : "Shared options and copies apply to all files in this special request."}
            </small>
          )}
        </details>
      )}
      {!props.immediate && !props.hideLibrary && (
        <details className="sheet-extra">
          <summary>{es ? "Biblioteca personal" : "Personal library"}</summary>
          <small>
            {es
              ? "Pendiente de conexión segura. Los archivos de este pedido son temporales; sin vistas previas."
              : "Awaiting a secure connection. This order's files are temporary; no previews."}
          </small>
        </details>
      )}
    </form>
  );
}
export function DocumentLibrary({
  files,
  lang,
  busy,
  onContinue,
  onRemove,
}: {
  files: File[];
  lang: Lang;
  busy: boolean;
  onContinue(): void;
  onRemove(file: File): void;
}) {
  const es = lang === "es";
  return (
    <section className="guided-library">
      <h2>{es ? "Documentos" : "Documents"}</h2>
      <p className="notice">
        {es
          ? "Biblioteca personal pendiente de conexión segura. El acceso con correo y contraseña, los documentos guardados, su reutilización entre imprentas y el borrado de la biblioteca todavía no están disponibles. No se simula una cuenta ni almacenamiento permanente."
          : "Personal library awaits a secure connection. Email/password access, saved documents, reuse across shops and library deletion are not available yet. No account or permanent storage is simulated."}
      </p>
      <button type="button" disabled>
        {es ? "Acceso con cuenta · pendiente" : "Account sign-in · pending"}
      </button>
      <h3>
        {es
          ? "Selección temporal del pedido actual"
          : "Temporary selection for the current order"}
      </h3>
      <ul className="guided-files">
        {files.map((file, index) => (
          <li key={index}>
            <OrbitIcon name="files" />
            <span>
              {file.name}
              <small>
                {es
                  ? "Solo en memoria; sin vista previa"
                  : "In memory only; no preview"}
              </small>
            </span>
            <button
              type="button"
              disabled={busy}
              onClick={() => onRemove(file)}
              aria-label={`${es ? "Quitar" : "Remove"}: ${file.name}`}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="primary"
        disabled={busy}
        onClick={onContinue}
      >
        {files.length
          ? es
            ? "Crear pedido con esta selección"
            : "Create order with this selection"
          : es
            ? "Crear pedido"
            : "Create order"}
      </button>
    </section>
  );
}
