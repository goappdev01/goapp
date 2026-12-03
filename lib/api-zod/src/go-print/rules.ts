import {
  approvePrintQuoteSchema,
  createPrintOrderSchema,
  printCapacitySlotSchema,
  printDocumentSchema,
  printDrawerSchema,
  printInstantSchema,
  printOptionSchema,
  printOrderSchema,
  printQuoteCommandSchema,
  printShopSchema,
  printTrackingSchema,
  printTransitionSchema,
  type PrintCapacitySlot,
  type PrintDocument,
  type PrintOrder,
  type PrintStatus,
} from "./contracts";

export class PrintRuleError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "PrintRuleError";
  }
}
function requireRule(condition: unknown, code: string): asserts condition {
  if (!condition) throw new PrintRuleError(code);
}
function clock(now: Date): number {
  requireRule(Number.isFinite(now.getTime()), "INVALID_CLOCK");
  return now.getTime();
}
export type PrintActor = Readonly<{
  user_id: string;
  business_id: string;
  kind: "customer" | "staff";
}>;
// Actors must be resolved from a live authenticated identity, never a request body.
export function assertPrintAccess(
  actor: PrintActor,
  businessId: string,
  customerId?: string,
  manage = false,
) {
  requireRule(
    Boolean(actor.user_id) && actor.business_id === businessId,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(
    actor.kind === "staff" ||
      (actor.kind === "customer" && !manage && actor.user_id === customerId),
    "PRINT_ACCESS_DENIED",
  );
}
export function validatePrintDeadline(
  deadline: string,
  shopInput: unknown,
  now: Date,
) {
  const shop = printShopSchema.parse(shopInput),
    timestamp = Date.parse(deadline),
    current = clock(now);
  // Parse the explicit timezone as well as the numeric timestamp.
  const parsed = printInstantSchema.safeParse(deadline);
  requireRule(parsed.success && timestamp > current, "DEADLINE_NOT_FUTURE");
  requireRule(
    timestamp >= current + shop.min_lead_minutes * 60000,
    "INSUFFICIENT_LEAD_TIME",
  );
  requireRule(
    timestamp <= current + shop.max_advance_days * 86400000,
    "DEADLINE_TOO_FAR",
  );
}
export function validatePrintOrderRequest(
  input: unknown,
  shopInput: unknown,
  optionInput: unknown,
  now: Date,
) {
  const order = createPrintOrderSchema.parse(input),
    shop = printShopSchema.parse(shopInput),
    option = printOptionSchema.parse(optionInput);
  requireRule(shop.enabled, "PRINT_SHOP_CLOSED");
  requireRule(
    order.business_id === shop.business_id &&
      option.business_id === shop.business_id &&
      order.print_option_id === option.id,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(option.active, "PRINT_OPTION_UNAVAILABLE");
  requireRule(order.copies <= shop.max_copies, "COPY_LIMIT_EXCEEDED");
  requireRule(order.documents.length <= shop.max_files, "FILE_COUNT_EXCEEDED");
  requireRule(
    order.documents.every((doc) => doc.size_bytes <= shop.max_file_bytes),
    "FILE_SIZE_EXCEEDED",
  );
  requireRule(
    order.documents.reduce((sum, doc) => sum + doc.size_bytes, 0) <=
      shop.max_order_bytes,
    "ORDER_SIZE_EXCEEDED",
  );
  if (order.fulfilment_mode !== "immediate") validatePrintDeadline(order.requested_deadline_at!, shop, now);
  return order;
}
export const PRINT_TRANSITIONS: Readonly<
  Record<PrintStatus, readonly PrintStatus[]>
> = Object.freeze({
  recibido: ["pendiente_revision", "rechazado", "cancelado"],
  pendiente_revision: [
    "aceptado",
    "propuesta_alternativa",
    "rechazado",
    "cancelado",
  ],
  propuesta_alternativa: [
    "pendiente_revision",
    "aceptado",
    "rechazado",
    "cancelado",
  ],
  aceptado: ["en_produccion", "cancelado"],
  en_produccion: ["preparado"],
  preparado: ["entregado"],
  entregado: [],
  rechazado: [],
  cancelado: [],
});
export const occupiesPrintCapacity = (status: PrintStatus) =>
  status === "aceptado" || status === "en_produccion";
export function validatePrintCapacitySchedule(inputs: readonly unknown[]) {
  const slots = inputs.map((input) => printCapacitySlotSchema.parse(input));
  const enabled = slots
    .filter((slot) => slot.enabled)
    .sort(
      (a, b) =>
        a.business_id.localeCompare(b.business_id) ||
        Date.parse(a.starts_at) - Date.parse(b.starts_at),
    );
  for (let index = 1; index < enabled.length; index++) {
    const previous = enabled[index - 1],
      current = enabled[index];
    requireRule(
      previous.business_id !== current.business_id ||
        Date.parse(previous.ends_at) <= Date.parse(current.starts_at),
      "OVERLAPPING_CAPACITY_SLOTS",
    );
  }
  return slots;
}
export function proposePrintQuote(
  orderInput: unknown,
  commandInput: unknown,
  shopInput: unknown,
  actor: PrintActor,
  now: Date,
) {
  const order = printOrderSchema.parse(orderInput),
    command = printQuoteCommandSchema.parse(commandInput);
  assertPrintAccess(actor, order.business_id, order.customer_id, true);
  requireRule(order.fulfilment_mode!=="immediate","IMMEDIATE_USE_DISPATCH");
  requireRule(
    command.business_id === order.business_id && command.order_id === order.id,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(
    command.expected_version === order.version,
    "PRINT_VERSION_CONFLICT",
  );
  requireRule(
    ["pendiente_revision", "propuesta_alternativa"].includes(order.status),
    "INVALID_PRINT_TRANSITION",
  );
  const shop = printShopSchema.parse(shopInput);
  requireRule(
    shop.business_id === order.business_id &&
      command.currency === order.currency,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(clock(now) >= Date.parse(order.updated_at), "INVALID_CLOCK");
  validatePrintDeadline(
    command.proposed_deadline_at ?? order.requested_deadline_at!,
    shop,
    now,
  );
  return printOrderSchema.parse({
    ...order,
    price_minor: command.price_minor,
    quote_status: "quoted",
    proposed_deadline_at: command.proposed_deadline_at,
    customer_approved_at: null,
    version: order.version + 1,
    updated_at: now.toISOString(),
  });
}
export function approvePrintQuote(
  orderInput: unknown,
  commandInput: unknown,
  actor: PrintActor,
  now: Date,
) {
  const order = printOrderSchema.parse(orderInput),
    command = approvePrintQuoteSchema.parse(commandInput);
  assertPrintAccess(actor, order.business_id, order.customer_id);
  requireRule(
    actor.user_id === order.customer_id &&
      command.business_id === order.business_id &&
      command.order_id === order.id,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(
    command.expected_version === order.version,
    "PRINT_VERSION_CONFLICT",
  );
  requireRule(
    ["pendiente_revision", "propuesta_alternativa"].includes(order.status) &&
      order.quote_status === "quoted",
    "QUOTE_NOT_AVAILABLE",
  );
  requireRule(
    clock(now) >= Date.parse(order.updated_at) &&
      Date.parse(order.proposed_deadline_at ?? order.requested_deadline_at!) >
        clock(now),
    "QUOTE_EXPIRED",
  );
  return printOrderSchema.parse({
    ...order,
    quote_status: "agreed",
    customer_approved_at: now.toISOString(),
    version: order.version + 1,
    updated_at: now.toISOString(),
  });
}
export function validatedPrintUnits(
  documents: readonly PrintDocument[],
  order: PrintOrder,
  now: Date,
  documentCopies?: Readonly<Record<string, number>>,
) {
  requireRule(
    documents.length > 0 && documents.length <= 5,
    "DOCUMENTS_REQUIRED",
  );
  requireRule(
    new Set(documents.map((doc) => doc.id)).size === documents.length,
    "DUPLICATE_DOCUMENT",
  );
  const current = clock(now);
  for (const raw of documents) {
    const doc = printDocumentSchema.parse(raw);
    requireRule(
      doc.business_id === order.business_id && doc.order_id === order.id,
      "PRINT_ACCESS_DENIED",
    );
    requireRule(
      doc.status === "validated" &&
        doc.validated_at !== null &&
        Date.parse(doc.validated_at) <= current &&
        Date.parse(doc.expires_at) > current,
      "DOCUMENT_NOT_VALIDATED",
    );
  }
  if (documentCopies)
    requireRule(
      documents.every(
        (doc) =>
          Number.isInteger(documentCopies[doc.id]) &&
          documentCopies[doc.id] >= 1 &&
          documentCopies[doc.id] <= 1000,
      ) && Object.keys(documentCopies).length === documents.length,
      "INVALID_DOCUMENT_COPIES",
    );
  const units = documents.reduce(
    (sum, doc) =>
      sum + doc.page_count! * (documentCopies?.[doc.id] ?? order.copies),
    0,
  );
  requireRule(
    Number.isSafeInteger(units) && units > 0 && units <= 10000000,
    "WORKLOAD_LIMIT_EXCEEDED",
  );
  return units;
}
export function declinePrintQuote(
  orderInput: unknown,
  commandInput: unknown,
  actor: PrintActor,
  now: Date,
) {
  // Rejecting this offer cancels this order; a new order can be submitted separately.
  const order = printOrderSchema.parse(orderInput),
    command = approvePrintQuoteSchema.parse(commandInput);
  assertPrintAccess(actor, order.business_id, order.customer_id);
  requireRule(
    actor.user_id === order.customer_id &&
      command.business_id === order.business_id &&
      command.order_id === order.id,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(
    command.expected_version === order.version,
    "PRINT_VERSION_CONFLICT",
  );
  requireRule(
    ["pendiente_revision", "propuesta_alternativa"].includes(order.status) &&
      order.quote_status === "quoted",
    "QUOTE_NOT_AVAILABLE",
  );
  requireRule(clock(now) >= Date.parse(order.updated_at), "INVALID_CLOCK");
  // An expired offer cannot be approved, but the customer can still reject it.
  return printOrderSchema.parse({
    ...order,
    status: "cancelado",
    status_reason: "CUSTOMER_DECLINED_QUOTE",
    customer_approved_at: null,
    version: order.version + 1,
    updated_at: now.toISOString(),
  });
}
export function reservePrintCapacity(
  slotInput: unknown,
  businessId: string,
  units: number,
  deadline: string,
  now: Date,
): PrintCapacitySlot {
  const slot = printCapacitySlotSchema.parse(slotInput),
    current = clock(now);
  printInstantSchema.parse(deadline);
  requireRule(slot.business_id === businessId, "PRINT_ACCESS_DENIED");
  requireRule(
    Number.isSafeInteger(units) && units > 0,
    "INVALID_CAPACITY_UNITS",
  );
  requireRule(
    slot.enabled &&
      Date.parse(slot.starts_at) >= current &&
      Date.parse(slot.ends_at) <= Date.parse(deadline),
    "CAPACITY_SLOT_UNAVAILABLE",
  );
  requireRule(
    slot.reserved_orders + 1 <= slot.max_orders &&
      slot.reserved_units + units <= slot.max_units,
    "PRINT_CAPACITY_EXCEEDED",
  );
  return {
    ...slot,
    reserved_orders: slot.reserved_orders + 1,
    reserved_units: slot.reserved_units + units,
  };
}
export function releasePrintCapacity(
  slotInput: unknown,
  businessId: string,
  units: number,
): PrintCapacitySlot {
  const slot = printCapacitySlotSchema.parse(slotInput);
  requireRule(slot.business_id === businessId, "PRINT_ACCESS_DENIED");
  requireRule(
    Number.isSafeInteger(units) &&
      units > 0 &&
      slot.reserved_orders > 0 &&
      slot.reserved_units >= units,
    "INVALID_CAPACITY_RELEASE",
  );
  return {
    ...slot,
    reserved_orders: slot.reserved_orders - 1,
    reserved_units: slot.reserved_units - units,
  };
}
export type PrintTransitionContext = {
  actor: PrintActor;
  now: Date;
  documents: readonly PrintDocument[];
  document_copies?: Readonly<Record<string, number>>;
  slot?: unknown;
  drawer?: unknown;
  drawer_occupied?: boolean;
};
export function transitionPrintOrder(
  orderInput: unknown,
  commandInput: unknown,
  context: PrintTransitionContext,
) {
  const order = printOrderSchema.parse(orderInput),
    command = printTransitionSchema.parse(commandInput);
  assertPrintAccess(context.actor, order.business_id, order.customer_id, true);
  requireRule(order.fulfilment_mode!=="immediate","IMMEDIATE_USE_DISPATCH");
  requireRule(
    command.business_id === order.business_id && command.order_id === order.id,
    "PRINT_ACCESS_DENIED",
  );
  requireRule(
    command.expected_version === order.version,
    "PRINT_VERSION_CONFLICT",
  );
  requireRule(
    PRINT_TRANSITIONS[order.status].includes(command.status),
    "INVALID_PRINT_TRANSITION",
  );
  const current = clock(context.now);
  requireRule(current >= Date.parse(order.updated_at), "INVALID_CLOCK");
  requireRule(
    command.confirmed_deadline_at === undefined ||
      command.status === "aceptado",
    "UNEXPECTED_TRANSITION_FIELDS",
  );
  requireRule(
    command.capacity_slot_id === undefined || command.status === "aceptado",
    "UNEXPECTED_TRANSITION_FIELDS",
  );
  requireRule(
    command.drawer_id === undefined || command.status === "preparado",
    "UNEXPECTED_TRANSITION_FIELDS",
  );
  if (["rechazado", "propuesta_alternativa"].includes(command.status))
    requireRule(command.reason, "PRINT_REASON_REQUIRED");
  const next: PrintOrder = {
    ...order,
    status: command.status,
    status_reason: command.reason ?? null,
    version: order.version + 1,
    updated_at: context.now.toISOString(),
  };
  let slot: PrintCapacitySlot | undefined;
  if (command.status === "propuesta_alternativa") {
    requireRule(
      order.proposed_deadline_at !== null &&
        order.quote_status === "quoted" &&
        Date.parse(order.proposed_deadline_at) > current,
      "ALTERNATIVE_TERMS_REQUIRED",
    );
  }
  if (command.status === "aceptado") {
    requireRule(
      order.quote_status === "agreed" &&
        order.customer_approved_at !== null &&
        Date.parse(order.customer_approved_at) >=
          Date.parse(order.created_at) &&
        Date.parse(order.customer_approved_at) <= current,
      "CUSTOMER_APPROVAL_REQUIRED",
    );
    const deadline = order.proposed_deadline_at ?? order.requested_deadline_at;
    requireRule(
      command.confirmed_deadline_at === deadline &&
        Date.parse(deadline) > current,
      "UNAGREED_DEADLINE",
    );
    const units = validatedPrintUnits(
      context.documents,
      order,
      context.now,
      context.document_copies,
    );
    slot = reservePrintCapacity(
      context.slot,
      order.business_id,
      units,
      deadline,
      context.now,
    );
    requireRule(
      context.documents.every(
        (doc) => Date.parse(doc.expires_at) >= Date.parse(slot!.ends_at),
      ),
      "DOCUMENT_EXPIRES_BEFORE_PRODUCTION",
    );
    requireRule(
      command.capacity_slot_id === slot.id,
      "CAPACITY_SLOT_UNAVAILABLE",
    );
    next.confirmed_deadline_at = deadline;
    next.capacity_slot_id = slot.id;
    next.reserved_units = units;
  }
  if (command.status === "en_produccion" || command.status === "preparado") {
    const units = validatedPrintUnits(
      context.documents,
      order,
      context.now,
      context.document_copies,
    );
    requireRule(units === order.reserved_units, "WORKLOAD_CHANGED");
  }
  if (command.status === "preparado") {
    const drawer = printDrawerSchema.parse(context.drawer);
    requireRule(
      drawer.business_id === order.business_id,
      "PRINT_ACCESS_DENIED",
    );
    requireRule(
      drawer.enabled &&
        command.drawer_id === drawer.id &&
        context.drawer_occupied === false,
      "DRAWER_UNAVAILABLE",
    );
    next.drawer_id = drawer.id;
  }
  if (
    occupiesPrintCapacity(order.status) &&
    !occupiesPrintCapacity(next.status)
  ) {
    const previousSlot = printCapacitySlotSchema.parse(context.slot);
    requireRule(
      previousSlot.id === order.capacity_slot_id,
      "CAPACITY_SLOT_UNAVAILABLE",
    );
    slot = releasePrintCapacity(
      previousSlot,
      order.business_id,
      order.reserved_units,
    );
  }
  return { order: printOrderSchema.parse(next), slot };
}
export function canDownloadPrintDocument(
  actor: PrintActor,
  docInput: unknown,
  customerId: string,
  now: Date,
) {
  const doc = printDocumentSchema.parse(docInput);
  assertPrintAccess(actor, doc.business_id, customerId);
  requireRule(
    doc.status === "validated" &&
      doc.validated_at !== null &&
      Date.parse(doc.validated_at) <= clock(now) &&
      Date.parse(doc.expires_at) > clock(now),
    "DOCUMENT_NOT_VALIDATED",
  );
  return doc;
}
export function toPrintTracking(orderInput: unknown) {
  const order = printOrderSchema.parse(orderInput);
  return printTrackingSchema.parse({
    id: order.id,
    status: order.status,
    requested_deadline_at: order.requested_deadline_at,
    ...(order.fulfilment_mode ? { fulfilment_mode: order.fulfilment_mode } : {}),
    confirmed_deadline_at: order.confirmed_deadline_at,
    proposed_deadline_at: order.proposed_deadline_at,
    quote_status: order.quote_status,
    price_minor: order.price_minor,
    currency: order.currency,
    payment_method: order.payment_method,
  });
}
