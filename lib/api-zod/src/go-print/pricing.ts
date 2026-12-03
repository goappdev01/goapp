import { z } from "zod";
import { PRINT_LIMITS, printIdSchema, printOptionsSchema } from "./contracts";

const minorUnits = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const version = z.number().int().min(1).max(2147483647);
const positiveCount = (maximum: number) => z.number().int().min(1).max(maximum);

/** EUR prices include the complete amount payable in store; no implicit tax/fee. */
export const printTariffItemSchema = z
  .object({
    id: printIdSchema,
    paper_size: z.enum(["A4", "A3"]),
    paper_type: z.string().trim().min(1).max(100),
    color_mode: z.enum(["black_white", "color"]),
    sides: z.enum(["single", "double"]),
    billing_unit: z.enum(["printed_side", "physical_sheet"]),
    unit_price_minor: minorUnits,
    active: z.boolean(),
  })
  .strict();

function combination(item: z.infer<typeof printTariffItemSchema>): string {
  return JSON.stringify([
    item.paper_size,
    item.paper_type,
    item.color_mode,
    item.sides,
  ]);
}

const tariffItems = z
  .array(printTariffItemSchema)
  .max(500)
  .superRefine((items, ctx) => {
    const ids = new Set<string>(),
      combinations = new Set<string>();
    items.forEach((item, index) => {
      if (ids.has(item.id))
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: "Duplicate tariff id",
        });
      if (combinations.has(combination(item)))
        ctx.addIssue({
          code: "custom",
          path: [index],
          message: "Duplicate tariff combination",
        });
      ids.add(item.id);
      combinations.add(combination(item));
    });
  });

export const printTariffBookSchema = z
  .object({
    business_id: printIdSchema,
    version: z.number().int().min(0).max(2147483647),
    currency: z.literal("EUR"),
    items: tariffItems,
  })
  .strict()
  .superRefine((book, ctx) => {
    if (book.version === 0 && book.items.length > 0)
      ctx.addIssue({
        code: "custom",
        path: ["items"],
        message: "An unconfigured tariff book must be empty",
      });
  });

/** expected_version=0 creates a business's first book; the server performs CAS. */
export const setPrintTariffsSchema = z
  .object({
    business_id: printIdSchema,
    expected_version: z.number().int().min(0).max(2147483647),
    currency: z.literal("EUR"),
    items: tariffItems,
  })
  .strict();

/**
 * Server-only input: page_count/options must come from authorized persisted
 * documents and catalogue entries, after real analysis, never browser metadata.
 * This pure calculator does not open files or establish their safety.
 */
export const printPriceLineInputSchema = z
  .object({
    document_id: printIdSchema,
    print_option_id: printIdSchema,
    options: printOptionsSchema,
    page_count: positiveCount(PRINT_LIMITS.pages),
    copies: positiveCount(PRINT_LIMITS.copies),
  })
  .strict();

export const calculatePrintPriceSchema = z
  .object({
    business_id: printIdSchema,
    tariff_book: printTariffBookSchema,
    lines: z.array(printPriceLineInputSchema).min(1).max(PRINT_LIMITS.files),
  })
  .strict();

const calculatedLineSchema = z
  .object({
    document_id: printIdSchema,
    print_option_id: printIdSchema,
    options_snapshot: printOptionsSchema,
    page_count: positiveCount(PRINT_LIMITS.pages),
    copies: positiveCount(PRINT_LIMITS.copies),
    printed_sides: positiveCount(Number.MAX_SAFE_INTEGER),
    physical_sheets: positiveCount(Number.MAX_SAFE_INTEGER),
    billable_units: positiveCount(Number.MAX_SAFE_INTEGER),
    tariff_snapshot: printTariffItemSchema,
    line_total_minor: minorUnits,
  })
  .strict();

export const printPriceSnapshotSchema = z
  .object({
    schema_version: z.literal(1),
    business_id: printIdSchema,
    tariff_version: version,
    currency: z.literal("EUR"),
    lines: z.array(calculatedLineSchema).min(1).max(PRINT_LIMITS.files),
    total_printed_sides: positiveCount(Number.MAX_SAFE_INTEGER),
    total_physical_sheets: positiveCount(Number.MAX_SAFE_INTEGER),
    total_minor: minorUnits,
  })
  .strict()
  .superRefine((snapshot, ctx) => {
    let sides = 0n,
      sheets = 0n,
      total = 0n;
    const documents = new Set<string>();
    snapshot.lines.forEach((line, index) => {
      const count = calculateCounts(
        line.page_count,
        line.copies,
        line.options_snapshot.sides,
      );
      const units =
        line.tariff_snapshot.billing_unit === "printed_side"
          ? count.printedSides
          : count.physicalSheets;
      const expectedTotal =
        units * BigInt(line.tariff_snapshot.unit_price_minor);
      if (
        documents.has(line.document_id) ||
        !line.tariff_snapshot.active ||
        combination(line.tariff_snapshot) !==
          JSON.stringify([
            line.options_snapshot.paper_size,
            line.options_snapshot.paper_type,
            line.options_snapshot.color_mode,
            line.options_snapshot.sides,
          ]) ||
        count.printedSides !== BigInt(line.printed_sides) ||
        count.physicalSheets !== BigInt(line.physical_sheets) ||
        units !== BigInt(line.billable_units) ||
        expectedTotal !== BigInt(line.line_total_minor)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["lines", index],
          message:
            "Price snapshot arithmetic or tariff does not match its line",
        });
      }
      documents.add(line.document_id);
      sides += count.printedSides;
      sheets += count.physicalSheets;
      total += expectedTotal;
    });
    if (
      sides !== BigInt(snapshot.total_printed_sides) ||
      sheets !== BigInt(snapshot.total_physical_sheets) ||
      total !== BigInt(snapshot.total_minor)
    )
      ctx.addIssue({
        code: "custom",
        path: ["total_minor"],
        message: "Price snapshot totals do not match its lines",
      });
  });

export type PrintTariffItem = z.infer<typeof printTariffItemSchema>;
export type PrintTariffBook = z.infer<typeof printTariffBookSchema>;
export type SetPrintTariffs = z.infer<typeof setPrintTariffsSchema>;
export type PrintPriceLineInput = z.infer<typeof printPriceLineInputSchema>;
export type CalculatePrintPrice = z.infer<typeof calculatePrintPriceSchema>;
export type PrintPriceSnapshot = z.infer<typeof printPriceSnapshotSchema>;

export class PrintPricingError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "PrintPricingError";
  }
}

function safeNumber(amount: bigint): number {
  if (amount < 0n || amount > BigInt(Number.MAX_SAFE_INTEGER))
    throw new PrintPricingError("PRINT_PRICE_OVERFLOW");
  return Number(amount);
}

function calculateCounts(
  pages: number,
  copies: number,
  sides: "single" | "double",
) {
  const documentPages = BigInt(pages),
    copyCount = BigInt(copies);
  return {
    printedSides: documentPages * copyCount,
    // Each copy starts on its own sheet. Odd pages never share a final sheet
    // with another copy or document; its unused reverse is not a printed side.
    physicalSheets:
      (sides === "double" ? (documentPages + 1n) / 2n : documentPages) *
      copyCount,
  };
}

function freezeSnapshot(snapshot: PrintPriceSnapshot): PrintPriceSnapshot {
  for (const line of snapshot.lines) {
    Object.freeze(line.options_snapshot);
    Object.freeze(line.tariff_snapshot);
    Object.freeze(line);
  }
  Object.freeze(snapshot.lines);
  return Object.freeze(snapshot);
}

export function calculatePrintPrice(input: unknown): PrintPriceSnapshot {
  const parsed = calculatePrintPriceSchema.parse(input);
  if (parsed.tariff_book.business_id !== parsed.business_id)
    throw new PrintPricingError("PRINT_ACCESS_DENIED");
  if (parsed.tariff_book.version === 0)
    throw new PrintPricingError("PRINT_TARIFF_MISSING");
  const documents = new Set<string>();
  let sidesTotal = 0n,
    sheetsTotal = 0n,
    amountTotal = 0n;
  const lines = parsed.lines.map((line) => {
    if (documents.has(line.document_id))
      throw new PrintPricingError("DUPLICATE_DOCUMENT");
    documents.add(line.document_id);
    const key = JSON.stringify([
      line.options.paper_size,
      line.options.paper_type,
      line.options.color_mode,
      line.options.sides,
    ]);
    const tariff = parsed.tariff_book.items.find(
      (item) => combination(item) === key,
    );
    if (!tariff) throw new PrintPricingError("PRINT_TARIFF_MISSING");
    if (!tariff.active) throw new PrintPricingError("PRINT_TARIFF_UNAVAILABLE");
    const count = calculateCounts(
      line.page_count,
      line.copies,
      line.options.sides,
    );
    const units =
      tariff.billing_unit === "printed_side"
        ? count.printedSides
        : count.physicalSheets;
    const amount = units * BigInt(tariff.unit_price_minor);
    sidesTotal += count.printedSides;
    sheetsTotal += count.physicalSheets;
    amountTotal += amount;
    return {
      document_id: line.document_id,
      print_option_id: line.print_option_id,
      options_snapshot: { ...line.options },
      page_count: line.page_count,
      copies: line.copies,
      printed_sides: safeNumber(count.printedSides),
      physical_sheets: safeNumber(count.physicalSheets),
      billable_units: safeNumber(units),
      tariff_snapshot: { ...tariff },
      line_total_minor: safeNumber(amount),
    };
  });
  return freezeSnapshot(
    printPriceSnapshotSchema.parse({
      schema_version: 1,
      business_id: parsed.business_id,
      tariff_version: parsed.tariff_book.version,
      currency: parsed.tariff_book.currency,
      lines,
      total_printed_sides: safeNumber(sidesTotal),
      total_physical_sheets: safeNumber(sheetsTotal),
      total_minor: safeNumber(amountTotal),
    }),
  );
}

/** No floating-point rounding. Extra precision is rejected, never truncated. */
export function decimalToPrintMinor(input: string): number {
  if (typeof input !== "string" || input.length > 100)
    throw new PrintPricingError("PRINT_INVALID_MONEY");
  const match = /^(0|[1-9]\d*)(?:[.,](\d{1,2}))?$/.exec(input.trim());
  if (!match) throw new PrintPricingError("PRINT_INVALID_MONEY");
  return safeNumber(
    BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0")),
  );
}
