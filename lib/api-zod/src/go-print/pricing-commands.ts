import { z } from "zod";
import {
  createPrintOrderSchema,
  printIdSchema,
  PRINT_LIMITS,
} from "./contracts";

const copies = z.number().int().min(1).max(PRINT_LIMITS.copies);
const revision = z.number().int().min(1).max(2147483647);
export const printDocumentSelectionSchema = z
  .object({
    document_id: printIdSchema,
    print_option_id: printIdSchema,
    copies,
  })
  .strict();
export const createPricedPrintOrderSchema = z
  .object({
    order: createPrintOrderSchema,
    mode: z.enum(["automatic", "special"]),
    document_settings: z
      .array(z.object({ print_option_id: printIdSchema, copies }).strict())
      .min(1)
      .max(PRINT_LIMITS.files),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (input.document_settings.length !== input.order.documents.length)
      ctx.addIssue({
        code: "custom",
        path: ["document_settings"],
        message: "One setting per document is required",
      });
    if (
      input.document_settings[0]?.print_option_id !==
        input.order.print_option_id ||
      input.document_settings[0]?.copies !== input.order.copies
    )
      ctx.addIssue({
        code: "custom",
        path: ["order"],
        message: "Order defaults must match the first document",
      });
    if (
      input.mode === "special" &&
      input.document_settings.some(
        (line) =>
          line.copies !== input.order.copies ||
          line.print_option_id !== input.order.print_option_id,
      )
    )
      ctx.addIssue({
        code: "custom",
        path: ["document_settings"],
        message: "Special quotes retain the existing common order options",
      });
  });
export const changePrintSelectionSchema = z
  .object({
    business_id: printIdSchema,
    order_id: printIdSchema,
    expected_version: revision,
    expected_revision: revision,
    lines: z.array(printDocumentSelectionSchema).min(1).max(PRINT_LIMITS.files),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (
      new Set(input.lines.map((line) => line.document_id)).size !==
      input.lines.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["lines"],
        message: "Duplicate document",
      });
  });
export const confirmPrintPriceSchema = z
  .object({
    business_id: printIdSchema,
    order_id: printIdSchema,
    expected_version: revision,
    expected_revision: revision,
    expected_tariff_version: revision,
    expected_total_minor: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
    calculation_hash: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type PrintDocumentSelection = z.infer<
  typeof printDocumentSelectionSchema
>;
