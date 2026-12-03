import { z } from "zod";

// Operational defaults are limits, never an invented catalogue or printer capability.
export const PRINT_LIMITS = Object.freeze({
  files: 5, fileBytes: 20 * 1024 * 1024, orderBytes: 50 * 1024 * 1024,
  copies: 1000, pages: 10000, retentionDays: 30,
});
export const printIdSchema = z.string().uuid();
export const printInstantSchema = z.string().datetime({ offset: true });
const positiveInt = (max: number) => z.number().int().min(1).max(max);
const nonNegativeInt = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
export const printMimeSchema = z.enum(["application/pdf", "image/jpeg", "image/png"]);
export const printStatusSchema = z.enum([
  "recibido", "pendiente_revision", "propuesta_alternativa", "aceptado",
  "en_produccion", "preparado", "entregado", "rechazado", "cancelado",
]);
export const printDocumentStatusSchema = z.enum(["quarantined", "validated", "rejected", "deleted"]);
export const printQuoteStatusSchema = z.enum(["requires_confirmation", "quoted", "agreed"]);
export const printOptionsSchema = z.object({
  paper_size: z.string().trim().min(1).max(40),
  paper_type: z.string().trim().min(1).max(100),
  color_mode: z.enum(["black_white", "color"]),
  sides: z.enum(["single", "double"]),
}).strict();
export const printOptionSchema = z.object({
  id: printIdSchema, business_id: printIdSchema,
  label: z.string().trim().min(1).max(200), options: printOptionsSchema,
  active: z.boolean(), unit_price_minor: nonNegativeInt.nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/),
}).strict();
export const printShopSchema = z.object({
  business_id: printIdSchema, slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80),
  enabled: z.boolean(), timezone: z.string().refine(value => {
    try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; }
  }, "Invalid IANA timezone"),
  min_lead_minutes: z.number().int().min(0).max(10080),
  max_advance_days: positiveInt(90), max_copies: positiveInt(PRINT_LIMITS.copies),
  max_files: positiveInt(PRINT_LIMITS.files), max_file_bytes: positiveInt(PRINT_LIMITS.fileBytes),
  max_order_bytes: positiveInt(PRINT_LIMITS.orderBytes),
  retention_days: positiveInt(PRINT_LIMITS.retentionDays),
}).strict().superRefine((shop, ctx) => {
  if (shop.max_order_bytes < shop.max_file_bytes)
    ctx.addIssue({ code: "custom", path: ["max_order_bytes"], message: "Order limit is below the per-file limit" });
  if (shop.min_lead_minutes >= shop.max_advance_days * 1440)
    ctx.addIssue({ code: "custom", path: ["min_lead_minutes"], message: "Lead time leaves no order window" });
});
const filename = z.string().trim().min(1).max(200).refine(
  value => !/[\\/\u0000-\u001f\u007f]/.test(value) && value !== "." && value !== "..",
  "Invalid original filename",
);
export const printUploadMetadataSchema = z.object({
  original_name: filename, mime_type: printMimeSchema,
  size_bytes: positiveInt(PRINT_LIMITS.fileBytes),
}).strict();
export const createPrintOrderSchema = z.object({
  business_id: printIdSchema, print_option_id: printIdSchema,
  copies: positiveInt(PRINT_LIMITS.copies), requested_deadline_at: printInstantSchema.nullable(),
  fulfilment_mode: z.enum(["collection", "immediate"]).optional(),
  language: z.enum(["es", "en"]), payment_method: z.literal("in_store"),
  documents: z.array(printUploadMetadataSchema).min(1).max(PRINT_LIMITS.files),
}).strict().superRefine((order, ctx) => {
  if ((order.fulfilment_mode === "immediate") !== (order.requested_deadline_at === null))
    ctx.addIssue({code:"custom",path:["requested_deadline_at"],message:"Immediate orders have no collection date; collection orders require it"});
  if (order.documents.reduce((sum, doc) => sum + doc.size_bytes, 0) > PRINT_LIMITS.orderBytes)
    ctx.addIssue({ code: "custom", path: ["documents"], message: "Order upload limit exceeded" });
});
export const printDocumentSchema = printUploadMetadataSchema.extend({
  id: printIdSchema, business_id: printIdSchema, order_id: printIdSchema,
  storage_key: z.string().min(1).max(500),
  status: printDocumentStatusSchema, sha256: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
  page_count: positiveInt(PRINT_LIMITS.pages).nullable(),
  validated_at: printInstantSchema.nullable(), expires_at: printInstantSchema,
}).strict().superRefine((doc, ctx) => {
  if (!doc.storage_key.startsWith(`${doc.business_id}/${doc.order_id}/${doc.id}/`) ||
      /(?:^|\/)\.\.?(?:\/|$)|[\\\u0000-\u001f]/.test(doc.storage_key))
    ctx.addIssue({ code: "custom", path: ["storage_key"], message: "Storage key must belong to this business, order and document" });
  if (doc.status === "validated" && (!doc.sha256 || !doc.page_count || !doc.validated_at))
    ctx.addIssue({ code: "custom", path: ["status"], message: "Validation requires a digest, page count and validation timestamp" });
  if (doc.validated_at && Date.parse(doc.expires_at) <= Date.parse(doc.validated_at))
    ctx.addIssue({ code: "custom", path: ["expires_at"], message: "Expiry must follow validation" });
});
export const printCapacitySlotSchema = z.object({
  id: printIdSchema, business_id: printIdSchema, starts_at: printInstantSchema, ends_at: printInstantSchema,
  enabled: z.boolean(), max_orders: positiveInt(10000), max_units: positiveInt(10000000),
  reserved_orders: nonNegativeInt, reserved_units: nonNegativeInt,
}).strict().superRefine((slot, ctx) => {
  if (Date.parse(slot.ends_at) <= Date.parse(slot.starts_at))
    ctx.addIssue({ code: "custom", path: ["ends_at"], message: "Slot must have positive duration" });
  if (slot.reserved_orders > slot.max_orders || slot.reserved_units > slot.max_units)
    ctx.addIssue({ code: "custom", path: ["reserved_units"], message: "Slot capacity exceeded" });
});
export const printDrawerSchema = z.object({
  id: printIdSchema, business_id: printIdSchema, number: positiveInt(9999), enabled: z.boolean(),
}).strict();
export const printOrderSchema = z.object({
  id: printIdSchema, business_id: printIdSchema, customer_id: printIdSchema,
  print_option_id: printIdSchema, copies: positiveInt(PRINT_LIMITS.copies),
  options_snapshot: printOptionsSchema,
  language: z.enum(["es", "en"]), payment_method: z.literal("in_store"),
  status: printStatusSchema, status_reason: z.string().trim().min(1).max(1000).nullable(), requested_deadline_at: printInstantSchema.nullable(),
  fulfilment_mode: z.enum(["collection", "immediate"]).optional(),
  confirmed_deadline_at: printInstantSchema.nullable(), proposed_deadline_at: printInstantSchema.nullable(),
  quote_status: printQuoteStatusSchema, price_minor: nonNegativeInt.nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/), customer_approved_at: printInstantSchema.nullable(),
  capacity_slot_id: printIdSchema.nullable(), reserved_units: nonNegativeInt,
  drawer_id: printIdSchema.nullable(), version: positiveInt(2147483647),
  created_at: printInstantSchema, updated_at: printInstantSchema,
}).strict().superRefine((order, ctx) => {
  if ((order.quote_status === "requires_confirmation") !== (order.price_minor === null))
    ctx.addIssue({ code: "custom", path: ["price_minor"], message: "Quote and price disagree" });
  if ((order.quote_status === "agreed") !== (order.customer_approved_at !== null))
    ctx.addIssue({ code: "custom", path: ["customer_approved_at"], message: "Customer approval is required" });
  if ((order.fulfilment_mode !== "immediate" && (!order.requested_deadline_at || Date.parse(order.requested_deadline_at) <= Date.parse(order.created_at))) ||
      Date.parse(order.updated_at) < Date.parse(order.created_at))
    ctx.addIssue({ code: "custom", path: ["created_at"], message: "Invalid order chronology" });
  if (["aceptado", "en_produccion", "preparado", "entregado"].includes(order.status) &&
      (!order.confirmed_deadline_at || !order.capacity_slot_id || order.reserved_units < 1 || order.quote_status !== "agreed"))
    ctx.addIssue({ code: "custom", path: ["status"], message: "Accepted orders require agreed terms and reserved capacity" });
  if (["preparado", "entregado"].includes(order.status) && !order.drawer_id)
    ctx.addIssue({ code: "custom", path: ["drawer_id"], message: "Prepared orders require a drawer" });
  if (!["preparado", "entregado"].includes(order.status) && order.drawer_id)
    ctx.addIssue({ code: "custom", path: ["drawer_id"], message: "Drawer assignment is only allowed for prepared orders" });
  if (order.customer_approved_at && (Date.parse(order.customer_approved_at) < Date.parse(order.created_at) ||
      Date.parse(order.customer_approved_at) > Date.parse(order.updated_at)))
    ctx.addIssue({ code: "custom", path: ["customer_approved_at"], message: "Approval must belong to this order revision" });
  if (["rechazado", "propuesta_alternativa"].includes(order.status) && !order.status_reason)
    ctx.addIssue({ code: "custom", path: ["status_reason"], message: "A reason is required" });
  if (order.status === "propuesta_alternativa" && (!order.proposed_deadline_at || order.quote_status === "requires_confirmation"))
    ctx.addIssue({ code: "custom", path: ["proposed_deadline_at"], message: "Alternative terms are required" });
  if (["recibido", "pendiente_revision", "propuesta_alternativa", "rechazado"].includes(order.status) &&
      (order.capacity_slot_id || order.reserved_units !== 0 || order.confirmed_deadline_at))
    ctx.addIssue({ code: "custom", path: ["capacity_slot_id"], message: "Unaccepted orders cannot reserve capacity" });
});
export const printTransitionSchema = z.object({
  business_id: printIdSchema, order_id: printIdSchema, expected_version: positiveInt(2147483647),
  status: printStatusSchema, reason: z.string().trim().min(1).max(1000).optional(),
  confirmed_deadline_at: printInstantSchema.optional(), capacity_slot_id: printIdSchema.optional(),
  drawer_id: printIdSchema.optional(),
}).strict();
export const printQuoteCommandSchema = z.object({
  business_id: printIdSchema, order_id: printIdSchema, expected_version: positiveInt(2147483647),
  price_minor: nonNegativeInt, currency: z.string().regex(/^[A-Z]{3}$/),
  proposed_deadline_at: printInstantSchema.nullable(),
}).strict();
export const approvePrintQuoteSchema = z.object({
  business_id: printIdSchema, order_id: printIdSchema, expected_version: positiveInt(2147483647),
}).strict();
export const printOrderEventSchema = z.object({
  id: printIdSchema, business_id: printIdSchema, order_id: printIdSchema,
  from_status: printStatusSchema.nullable(), to_status: printStatusSchema,
  actor_id: printIdSchema.nullable(), occurred_at: printInstantSchema,
  reason: z.string().trim().max(1000).nullable(),
}).strict();
// Public tracking has no document paths, contact details, customer UUID or drawer.
export const printTrackingSchema = z.object({
  id: printIdSchema, status: printStatusSchema, requested_deadline_at: printInstantSchema.nullable(),
  fulfilment_mode: z.enum(["collection", "immediate"]).optional(),
  confirmed_deadline_at: printInstantSchema.nullable(), proposed_deadline_at: printInstantSchema.nullable(),
  quote_status: printQuoteStatusSchema, price_minor: nonNegativeInt.nullable(),
  currency: z.string().regex(/^[A-Z]{3}$/), payment_method: z.literal("in_store"),
}).strict();
export type PrintShop = z.infer<typeof printShopSchema>;
export type PrintOption = z.infer<typeof printOptionSchema>;
export type CreatePrintOrder = z.infer<typeof createPrintOrderSchema>;
export type PrintOrder = z.infer<typeof printOrderSchema>;
export type PrintDocument = z.infer<typeof printDocumentSchema>;
export type PrintCapacitySlot = z.infer<typeof printCapacitySlotSchema>;
export type PrintDrawer = z.infer<typeof printDrawerSchema>;
export type PrintStatus = z.infer<typeof printStatusSchema>;
export type PrintTransition = z.infer<typeof printTransitionSchema>;
