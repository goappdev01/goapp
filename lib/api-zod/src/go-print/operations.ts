import { z } from "zod";
import { PRINT_LIMITS, printIdSchema, printOptionsSchema } from "./contracts";
import { normalizedPrintArtifactSchema } from "./security";
import {printLayoutSettingsSchema,selectedPrintPages} from './print-layout';
import {
  orientationSchema,
  bindingSchema,
  formatMappingSchema,
  mediaMappingSchema,
  traySchema,
} from "./devices";
import {
  calculatePrintPrice,
  PrintPricingError,
  type PrintTariffBook,
} from "./pricing";
const text = (max = 100) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/[\u0000-\u001f\u007f]/.test(v));
const count = (max = 10000000) => z.number().int().min(1).max(max);
const money = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const strings = z
  .array(text(40))
  .max(100)
  .refine((v) => new Set(v).size === v.length);
export const productSchema = z
  .object({
    id: printIdSchema,
    name: text(160),
    description: z.string().trim().max(500),
    category: text(),
    pricing_kind: z.enum(["complete", "supplement", "independent"]),
    component: z.enum([
      "printing_material",
      "material_upgrade",
      "finishing",
      "service",
    ]),
    unit_price_minor: money.nullable(),
    billing_unit: z.enum(["printed_side", "physical_sheet", "copy", "item"]),
    sizes: strings,
    paper_type: z.string().trim().max(100),
    grammage: count(2000).nullable(),
    finish: z.string().trim().max(80).optional(),
    color_modes: z.array(z.enum(["black_white", "color"])).max(2),
    sides: z.array(z.enum(["single", "double"])).max(2),
    printer_ids: z.array(printIdSchema).max(100),
    preferred_printer_id: printIdSchema.nullable(),
    active: z.boolean(),
    retired: z.boolean(),
  })
  .strict()
  .superRefine((p, c) => {
    if (p.active && (p.retired || p.unit_price_minor === null))
      c.addIssue({
        code: "custom",
        message: "Configure a price before offering",
      });
    if (
      p.pricing_kind === "complete" &&
      (p.component !== "printing_material" ||
        p.billing_unit === "item" ||
        (p.active &&
          (!p.sizes.length ||
            !p.paper_type ||
            !p.color_modes.length ||
            !p.sides.length)))
    )
      c.addIssue({
        code: "custom",
        message: "Complete modalities include printing and material",
      });
    if (
      p.pricing_kind === "supplement" &&
      (p.component === "printing_material" || p.billing_unit === "item")
    )
      c.addIssue({
        code: "custom",
        message: "Supplements are incremental upgrades",
      });
    if (p.pricing_kind === "independent" && p.billing_unit !== "item")
      c.addIssue({ code: "custom", message: "Independent products use items" });
  });
export const printerProfileSchema = printOptionsSchema
  .extend({
    grammage: count(2000).nullable(),
    orientation: orientationSchema.optional(),
    duplex_binding: bindingSchema.optional(),
    finish: z.string().trim().max(80).optional(),
  })
  .strict();
export const printerSchema = z
  .object({
    id: printIdSchema,
    name: text(160),
    model: z.string().trim().max(160),
    queue: z.string().trim().max(240),
    connection: z.string().trim().max(240),
    enabled: z.boolean(),
    agent_id: printIdSchema.nullable(),
    mode: z.enum(["windows", "simulated"]),
    profiles: z.array(printerProfileSchema).max(500),
    capability_source: z.enum(["unverified", "driver", "simulated"]),
    min_copies: count(PRINT_LIMITS.copies),
    max_copies: count(PRINT_LIMITS.copies),
    min_sheets: count(),
    max_sheets: count(),
    priority: z.number().int().min(-1000).max(1000),
    formats: z.array(formatMappingSchema).max(500).optional(),
    media_mappings: z.array(mediaMappingSchema).max(200).optional(),
    trays: z.array(traySchema).max(200).optional(),
  })
  .strict()
  .superRefine((p, c) => {
    if (p.min_copies > p.max_copies || p.min_sheets > p.max_sheets)
      c.addIssue({ code: "custom", message: "Invalid limits" });
    if (p.mode === "windows" && p.capability_source === "simulated")
      c.addIssue({
        code: "custom",
        message: "Simulated capabilities cannot authorise Windows",
      });
    if (p.enabled && (!p.queue || !p.agent_id))
      c.addIssue({ code: "custom", message: "Associate a queue and agent" });
    for (const entries of [
      p.formats?.map((f) => f.name),
      p.media_mappings?.map((m) => m.paper_type),
      p.trays?.map((t) => t.id),
    ])
      if (entries && new Set(entries).size !== entries.length)
        c.addIssue({ code: "custom", message: "Duplicate device mapping" });
  });
export const routingRuleSchema = z
  .object({
    id: printIdSchema,
    name: text(160),
    enabled: z.boolean(),
    priority: z.number().int().min(-1000).max(1000),
    printer_id: printIdSchema,
    product_id: printIdSchema.nullable(),
    paper_size: z.string().trim().max(40).nullable(),
    paper_type: z.string().trim().max(100).nullable(),
    color_mode: z.enum(["black_white", "color"]).nullable(),
    sides: z.enum(["single", "double"]).nullable(),
    grammage: count(2000).nullable(),
    min_sheets: count().nullable(),
    max_sheets: count().nullable(),
    volume_scope: z.enum(["document", "order"]).default("document"),
    orientation: orientationSchema.nullable().optional(),
    finish: z.string().trim().max(80).nullable().optional(),
  })
  .strict()
  .superRefine((r, c) => {
    if (r.min_sheets && r.max_sheets && r.min_sheets > r.max_sheets)
      c.addIssue({ code: "custom", message: "Invalid range" });
  });
const operationBookObject = z
  .object({
    business_id: printIdSchema,
    version: z.number().int().min(0).max(2147483647),
    retention_minutes: z
      .number()
      .int()
      .min(0)
      .max(43200)
      .nullable()
      .default(null),
    products: z.array(productSchema).max(200),
    printers: z.array(printerSchema).max(100),
    rules: z.array(routingRuleSchema).max(300),
  })
  .strict();
export const operationBookSchema = operationBookObject.superRefine((b, c) => {
  for (const key of ["products", "printers", "rules"] as const)
    if (new Set(b[key].map((v) => v.id)).size !== b[key].length)
      c.addIssue({ code: "custom", path: [key], message: "Duplicate id" });
  for (const p of b.products)
    if (
      [
        ...p.printer_ids,
        ...(p.preferred_printer_id ? [p.preferred_printer_id] : []),
      ].some((id) => !b.printers.some((v) => v.id === id))
    )
      c.addIssue({ code: "custom", message: "Unknown printer" });
  for (const r of b.rules)
    if (
      !b.printers.some((v) => v.id === r.printer_id) ||
      (r.product_id && !b.products.some((v) => v.id === r.product_id))
    )
      c.addIssue({ code: "custom", message: "Unknown rule reference" });
});
export const setOperationBookSchema = operationBookObject
  .omit({ version: true })
  .extend({ expected_version: z.number().int().min(0).max(2147483646) })
  .strict();
export const immediateDraftSchema = z
  .object({
    business_id: printIdSchema,
    language: z.enum(["es", "en"]),
    documents: z
      .array(
        z
          .object({
            original_name: text(200).refine((v) => !/[\\/]/.test(v)),
            mime_type: z.enum(["application/pdf", "image/jpeg", "image/png"]),
            size_bytes: count(PRINT_LIMITS.fileBytes),
            print_option_id: printIdSchema,
            copies: count(PRINT_LIMITS.copies),
            product_ids: z.array(printIdSchema).max(5),
            orientation: orientationSchema.optional(),
            duplex_binding: bindingSchema.optional(),
            layout:printLayoutSettingsSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(PRINT_LIMITS.files),
    items: z
      .array(
        z
          .object({ product_id: printIdSchema, quantity: count(10000) })
          .strict(),
      )
      .max(50),
  })
  .strict();
export const dispatchCommandSchema = z
  .object({
    business_id: printIdSchema,
    order_id: printIdSchema,
    expected_version: count(2147483647),
    overrides: z
      .array(
        z
          .object({ document_id: printIdSchema, printer_id: printIdSchema })
          .strict(),
      )
      .max(PRINT_LIMITS.files),
  })
  .strict()
  .superRefine((v, c) => {
    if (
      new Set(v.overrides.map((v) => v.document_id)).size !== v.overrides.length
    )
      c.addIssue({ code: "custom", message: "Duplicate override" });
  });
export const jobStatusSchema = z.enum([
  "pending",
  "enqueued",
  "processing",
  "completed",
  "error",
  "uncertain",
]);
export const reportJobSchema = z
  .object({
    job_id: printIdSchema,
    lease_token: z.string().min(40).max(100),
    state: jobStatusSchema,
    spool_id: z.string().max(100).nullable(),
    code: z
      .string()
      .regex(/^[A-Z0-9_]{1,80}$/)
      .nullable(),
  })
  .strict();
export const submitImmediateSchema = z
  .object({
    expected_version: count(2147483647),
    calculation_hash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .nullable()
      .optional(),
    expected_total_minor: money.nullable().optional(),
    review_confirmation_hash:z.string().regex(/^[a-f0-9]{64}$/).optional(),
    accept_crop:z.boolean().optional(),
    preview_receipts:z.array(z.object({document_id:printIdSchema,tokens:z.array(z.string().regex(/^[A-Za-z0-9_-]{43}$/)).max(100)}).strict()).max(5).optional(),
  })
  .strict();
export const immediateSelectionSchema = z
  .object({
    expected_version: count(2147483647),
    lines: z
      .array(
        z
          .object({
            document_id: printIdSchema,
            print_option_id: printIdSchema,
            copies: count(PRINT_LIMITS.copies),
            product_ids: z.array(printIdSchema).max(5),
            orientation: orientationSchema.optional(),
            duplex_binding: bindingSchema.optional(),
            layout:printLayoutSettingsSchema.optional(),
          })
          .strict(),
      )
      .min(1)
      .max(PRINT_LIMITS.files),
    items: immediateDraftSchema.shape.items,
  })
  .strict();
export type PrintProduct = z.infer<typeof productSchema>;
export type PrintPrinter = z.infer<typeof printerSchema>;
export type OperationBook = z.infer<typeof operationBookSchema>;
export type PrinterProfile = z.infer<typeof printerProfileSchema>;
export type ImmediateDraft = z.infer<typeof immediateDraftSchema>;
export type JobStatus = z.infer<typeof jobStatusSchema>;
export type OperationLine = {
  document_id: string;
  print_option_id: string;
  options: PrinterProfile;
  page_count: number;
  source_page_count?:number;
  layout?:import('./print-layout').PrintLayoutSettings;
  copies: number;
  product_ids: string[];
};
function fail(code: string): never {
  throw new PrintPricingError(code);
}
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function safe(v: bigint) {
  if (v < 0n || v > BigInt(Number.MAX_SAFE_INTEGER))
    fail("PRINT_PRICE_OVERFLOW");
  return Number(v);
}
export function printCounts(
  pages: number,
  copies: number,
  sides: "single" | "double",
) {
  count(PRINT_LIMITS.pages).parse(pages);
  count(PRINT_LIMITS.copies).parse(copies);
  return {
    printed_sides: pages * copies,
    physical_sheets: Math.ceil(pages / (sides === "double" ? 2 : 1)) * copies,
  };
}
export function productCompatible(p: PrintProduct, l: OperationLine) {
  return (
    (!p.sizes.length || p.sizes.includes(l.options.paper_size)) &&
    (!p.color_modes.length || p.color_modes.includes(l.options.color_mode)) &&
    (!p.sides.length || p.sides.includes(l.options.sides)) &&
    (!p.paper_type || p.paper_type === l.options.paper_type) &&
    (p.grammage === null || p.grammage === l.options.grammage) &&
    (!p.finish || p.finish === l.options.finish)
  );
}
export function calculateOperationPrice(
  book: OperationBook,
  tariffs: PrintTariffBook,
  lines: OperationLine[],
  items: ImmediateDraft["items"],
) {
  operationBookSchema.parse(book);
  if (book.business_id !== tariffs.business_id) fail("PRINT_ACCESS_DENIED");
  if (
    !lines.length ||
    new Set(lines.map((v) => v.document_id)).size !== lines.length
  )
    fail("INVALID_DOCUMENT_SELECTION");
  const result = lines.map((l) => {
    printerProfileSchema.parse(l.options);
    if(l.layout?.page_range&&(l.source_page_count===undefined||selectedPrintPages(l.source_page_count,l.layout.page_range).count!==l.page_count))fail('INVALID_PRINT_PAGE_RANGE');
    if (new Set(l.product_ids).size !== l.product_ids.length)
      fail("PRODUCT_DOUBLE_CHARGE");
    const products = l.product_ids.map(
      (id) =>
        book.products.find((p) => p.id === id) ?? fail("PRODUCT_UNAVAILABLE"),
    );
    if (
      products.some(
        (p) =>
          !p.active ||
          p.retired ||
          p.unit_price_minor === null ||
          p.pricing_kind === "independent" ||
          !productCompatible(p, l),
      )
    )
      fail("PRODUCT_UNAVAILABLE");
    const complete = products.filter((p) => p.pricing_kind === "complete"),
      supplements = products.filter((p) => p.pricing_kind === "supplement");
    if (
      complete.length > 1 ||
      (complete.length &&
        supplements.some((p) => p.component === "material_upgrade")) ||
      new Set(supplements.map((p) => p.component)).size !== supplements.length
    )
      fail("PRODUCT_DOUBLE_CHARGE");
    const counts = printCounts(l.page_count, l.copies, l.options.sides);
    const { paper_size, paper_type, color_mode, sides } = l.options;
    const options = { paper_size, paper_type, color_mode, sides };
    const base = complete.length
      ? null
      : calculatePrintPrice({
          business_id: book.business_id,
          tariff_book: tariffs,
          lines: [
            {
              document_id: l.document_id,
              print_option_id: l.print_option_id,
              options,
              page_count: l.page_count,
              copies: l.copies,
            },
          ],
        }).lines[0];
    const charges = products.map((p) => {
      const quantity =
        p.billing_unit === "printed_side"
          ? counts.printed_sides
          : p.billing_unit === "physical_sheet"
            ? counts.physical_sheets
            : l.copies;
      return {
        product_snapshot: clone(p),
        quantity,
        total_minor: safe(BigInt(quantity) * BigInt(p.unit_price_minor!)),
      };
    });
    return {
      ...l,
      options_snapshot: clone(l.options),
      ...counts,
      base_snapshot: base,
      charges,
      line_total_minor: safe(
        charges.reduce(
          (sum, c) => sum + BigInt(c.total_minor),
          BigInt(base?.line_total_minor ?? 0),
        ),
      ),
    };
  });
  if (new Set(items.map((v) => v.product_id)).size !== items.length)
    fail("PRODUCT_DOUBLE_CHARGE");
  const extras = items.map((item) => {
    const p = book.products.find((p) => p.id === item.product_id);
    if (
      !p ||
      !p.active ||
      p.retired ||
      p.pricing_kind !== "independent" ||
      p.unit_price_minor === null
    )
      fail("PRODUCT_UNAVAILABLE");
    count(10000).parse(item.quantity);
    return {
      product_snapshot: clone(p),
      quantity: item.quantity,
      total_minor: safe(BigInt(item.quantity) * BigInt(p!.unit_price_minor!)),
    };
  });
  return {
    schema_version: 1 as const,
    business_id: book.business_id,
    operation_version: book.version,
    tariff_version: tariffs.version,
    currency: "EUR" as const,
    lines: result,
    items: extras,
    total_minor: safe(
      [...result, ...extras].reduce(
        (sum, l) =>
          sum +
          BigInt("line_total_minor" in l ? l.line_total_minor : l.total_minor),
        0n,
      ),
    ),
  };
}
export type OperationPrice = ReturnType<typeof calculateOperationPrice>;
export function printerCompatible(
  p: PrintPrinter,
  l: OperationLine,
  consumedSheets = 0,
) {
  const sheets = printCounts(
    l.page_count,
    l.copies,
    l.options.sides,
  ).physical_sheets;
  return (
    p.enabled &&
    Boolean(p.agent_id && p.queue) &&
    (p.mode === "simulated"
      ? p.capability_source === "simulated"
      : p.capability_source === "driver") &&
    l.copies >= p.min_copies &&
    l.copies <= p.max_copies &&
    sheets >= p.min_sheets &&
    sheets + consumedSheets <= p.max_sheets &&
    p.profiles.some((profile) => samePrintProfile(profile, l.options)) &&
    (!p.trays?.length || Boolean(selectPrintTray(p, l.options)))
  );
}
export function samePrintProfile(a: PrinterProfile, b: PrinterProfile) {
  const normal = (v: PrinterProfile) => ({
    ...v,
    orientation: v.orientation ?? "portrait",
    duplex_binding:
      v.sides === "double" ? (v.duplex_binding ?? "long_edge") : null,
    finish: v.finish ?? "",
  });
  const x = normal(a),
    y = normal(b);
  return Object.keys(x).every(
    (k) => x[k as keyof typeof x] === y[k as keyof typeof y],
  );
}
export function printDeviceSettingsJSON(p: PrintPrinter) {
  return canonicalPrintJSON({
    id: p.id,
    agent_id: p.agent_id,
    mode: p.mode,
    queue: p.queue,
    enabled: p.enabled,
    profiles: p.profiles,
    formats: p.formats,
    media_mappings: p.media_mappings,
    trays: p.trays,
    min_copies: p.min_copies,
    max_copies: p.max_copies,
    min_sheets: p.min_sheets,
    max_sheets: p.max_sheets,
  });
}
export function selectPrintTray(p: PrintPrinter, profile: PrinterProfile) {
  return (
    p.trays
      ?.filter(
        (t) =>
          t.enabled &&
          t.operator_confirmed &&
          t.driver_id &&
          t.paper_size === profile.paper_size &&
          t.paper_type === profile.paper_type &&
          t.grammage === profile.grammage &&
          t.finish === (profile.finish ?? ""),
      )
      .sort((a, b) => a.id.localeCompare(b.id))[0] ?? null
  );
}
export function planPrintDispatch(
  book: OperationBook,
  lines: OperationLine[],
  overrides: { document_id: string; printer_id: string }[] = [],
) {
  operationBookSchema.parse(book);
  if (
    overrides.some(
      (o) => !lines.some((l) => l.document_id === o.document_id),
    ) ||
    new Set(overrides.map((v) => v.document_id)).size !== overrides.length
  )
    fail("INVALID_PRINTER_OVERRIDE");
  const used = new Map<string, number>();
  const orderSheets = lines.reduce(
    (sum, line) =>
      sum +
      printCounts(line.page_count, line.copies, line.options.sides)
        .physical_sheets,
    0,
  );
  return [...lines]
    .sort((a, b) => a.document_id.localeCompare(b.document_id))
    .map((l) => {
      const products = l.product_ids.map(
        (id) =>
          book.products.find((p) => p.id === id) ?? fail("PRODUCT_UNAVAILABLE"),
      );
      const compatible = book.printers.filter(
        (p) =>
          printerCompatible(p, l, used.get(p.id) ?? 0) &&
          products.every(
            (v) => !v.printer_ids.length || v.printer_ids.includes(p.id),
          ),
      );
      const sheets = printCounts(
        l.page_count,
        l.copies,
        l.options.sides,
      ).physical_sheets;
      const rules = book.rules.filter(
        (r) =>
          r.enabled &&
          (!r.product_id || l.product_ids.includes(r.product_id)) &&
          (!r.paper_size || r.paper_size === l.options.paper_size) &&
          (!r.paper_type || r.paper_type === l.options.paper_type) &&
          (!r.color_mode || r.color_mode === l.options.color_mode) &&
          (!r.sides || r.sides === l.options.sides) &&
          (!r.orientation ||
            r.orientation === (l.options.orientation ?? "portrait")) &&
          (!r.finish || r.finish === (l.options.finish ?? "")) &&
          (r.grammage === null || r.grammage === l.options.grammage) &&
          (r.min_sheets === null ||
            (r.volume_scope === "order" ? orderSheets : sheets) >=
              r.min_sheets) &&
          (r.max_sheets === null ||
            (r.volume_scope === "order" ? orderSheets : sheets) <=
              r.max_sheets),
      );
      const rank = (p: PrintPrinter) =>
        Math.max(
          -1001,
          ...rules.filter((r) => r.printer_id === p.id).map((r) => r.priority),
        );
      compatible.sort(
        (a, b) =>
          rank(b) - rank(a) ||
          Number(products.some((p) => p.preferred_printer_id === b.id)) -
            Number(products.some((p) => p.preferred_printer_id === a.id)) ||
          b.priority - a.priority ||
          a.id.localeCompare(b.id),
      );
      const manual = overrides.find((o) => o.document_id === l.document_id),
        printer = manual
          ? compatible.find((p) => p.id === manual.printer_id)
          : compatible[0];
      if (!printer)
        return {
          document_id: l.document_id,
          printer: null,
          reason: manual
            ? "PRINTER_OVERRIDE_INCOMPATIBLE"
            : "NO_COMPATIBLE_PRINTER",
          line: l,
        };
      used.set(printer.id, (used.get(printer.id) ?? 0) + sheets);
      return { document_id: l.document_id, printer, reason: null, line: l };
    });
}
export function validJobTransition(before: JobStatus, after: JobStatus) {
  return (
    before === after ||
    (
      {
        pending: ["enqueued", "error", "uncertain"],
        enqueued: ["processing", "completed", "error", "uncertain"],
        processing: ["completed", "error", "uncertain"],
        completed: [],
        error: [],
        uncertain: [],
      } as Record<JobStatus, JobStatus[]>
    )[before].includes(after)
  );
}

export const printJobManifestSchema = z
  .object({
    schema_version: z.literal(1),
    business_id: printIdSchema,
    order_id: printIdSchema,
    job_id: printIdSchema,
    document_id: printIdSchema,
    printer_id: printIdSchema,
    agent_id: printIdSchema,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    size_bytes: count(PRINT_LIMITS.fileBytes),
    mime_type: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    queue: text(240),
    mode: z.enum(["windows", "simulated"]),
    authorization: z.enum(["validated", "simulation_fixture"]),
    artifact: normalizedPrintArtifactSchema.optional(),
    paper_result:z.object({plan_hash:z.string().regex(/^[a-f0-9]{64}$/),render_id:printIdSchema,width_mm:z.number().positive(),height_mm:z.number().positive(),imageable:z.object({x:z.number().min(0),y:z.number().min(0),width:z.number().positive(),height:z.number().positive()}).strict(),scale_percent:z.literal(100),pages_per_sheet:z.literal(1)}).strict().optional(),
    tray_id: text(240).optional(),
    device_configuration_hash: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
    options: printerProfileSchema,
    copies: count(PRINT_LIMITS.copies),
    page_count: count(PRINT_LIMITS.pages),
    printed_sides: count(),
    physical_sheets: count(),
    expires_at: z.string().datetime({ offset: true }),
  })
  .strict()
  .superRefine((job, ctx) => {
    if(job.mode==="windows"&&job.authorization==="validated"&&(!job.artifact||job.mime_type!=="application/pdf"))
      ctx.addIssue({code:"custom",path:["artifact"],message:"Physical printing requires a normalized artifact"});
    const counts = printCounts(job.page_count, job.copies, job.options.sides);
    if (
      counts.printed_sides !== job.printed_sides ||
      counts.physical_sheets !== job.physical_sheets
    )
      ctx.addIssue({ code: "custom", message: "Job counts mismatch" });
    if (job.authorization === "simulation_fixture" && job.mode !== "simulated")
      ctx.addIssue({
        code: "custom",
        message: "Fixtures cannot reach physical printers",
      });
  });
export type PrintJobManifest = z.infer<typeof printJobManifestSchema>;
export function canonicalPrintJSON(value: unknown): string {
  const normalise = (item: unknown): unknown =>
    Array.isArray(item)
      ? item.map(normalise)
      : item && typeof item === "object"
        ? Object.fromEntries(
            Object.keys(item)
              .sort()
              .map((key) => [
                key,
                normalise((item as Record<string, unknown>)[key]),
              ]),
          )
        : item;
  return JSON.stringify(normalise(value));
}
