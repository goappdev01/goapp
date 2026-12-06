/** Common candidate contract for #932/#935. No storage, network, payment or calendar engine. */
export const PICKUP_VERSION = 1 as const;
export const FOOD_PICKUP_CATEGORIES = [
  { id: "carniceria", name: "Carnicerías", emoji: "🥩" },
  { id: "pescaderia", name: "Pescaderías", emoji: "🐟" },
  { id: "fruteria", name: "Fruterías y verdulerías", emoji: "🥕" },
  { id: "panaderia", name: "Panaderías", emoji: "🥖" },
  { id: "charcuteria", name: "Charcuterías", emoji: "🧀" },
  { id: "polleria", name: "Pollerías", emoji: "🍗" },
  { id: "alimentacion", name: "Tiendas de alimentación", emoji: "🛍️" },
  { id: "supermercado", name: "Supermercados", emoji: "🛒" },
  { id: "mercado", name: "Mercados municipales", emoji: "🏪" },
  { id: "congelados", name: "Congelados", emoji: "🧊" },
  { id: "lacteos", name: "Queserías y lácteos", emoji: "🥛" },
  { id: "granel", name: "Frutos secos y productos a granel", emoji: "🥜" },
  { id: "pasteleria", name: "Pastelerías y confiterías", emoji: "🧁" },
] as const;
export type FoodPickupCategory = (typeof FOOD_PICKUP_CATEGORIES)[number]["id"];
export const PICKUP_PRICE_NOTICE =
  "El importe final se calculará según los precios vigentes y las cantidades preparadas por el establecimiento";
export const PICKUP_STATUS_LABELS = {
  pending: "Pendiente de confirmación",
  confirmed: "Confirmado",
  preparing: "En preparación",
  ready: "Listo para recoger",
  delivered: "Entregado",
  rejected: "Rechazado",
  cancelled: "Cancelado",
} as const;
export type PickupStatus = keyof typeof PICKUP_STATUS_LABELS;
export type PickupUnit = "unit" | "kg" | "g" | "litre";
export type PickupWindow = { startsAt: string; endsAt: string };
export type PickupLine = {
  selectedAssociationIds?: string[];
  offerMembershipIds?: string[];
  id: string;
  productId?: string;
  title: string;
  quantity: string;
  unit: PickupUnit;
  approximate: boolean;
  preparation: string;
};
export type PickupDraft = {
  version: 1;
  businessId: string;
  branchId: string;
  lines: PickupLine[];
  window: PickupWindow;
  notes: string;
  maxBudgetMinor: number | null;
  currency: "EUR";
};
export type PickupConfig = {
  /** References into the SAME published catalogue. Omission retains existing eligibility. */
  catalogIds?: string[];
  version: 1;
  businessId: string;
  branchId: string;
  revision: number;
  enabled: boolean;
  // Sector catalogue IDs, not grants. Food UI uses FOOD_PICKUP_CATEGORIES; #932 can use restaurante.
  categories: string[];
  timezone: string;
  freeText: boolean;
  minimumLeadMinutes: number;
  windows: { weekday: number; from: string; to: string; capacity: number }[];
};
export type PickupProduct = {
  requiresQuote?: boolean;
  photos?: string[];
  category?: string;
  id: string;
  businessId: string;
  title: string;
  active: boolean;
  unit: PickupUnit;
  priceMinor: number | null;
  description?: string;
};
export type PickupBusiness = {
  id: string;
  branchId: string;
  name: string;
  location: string;
  config: PickupConfig;
  openingHours: { weekday: number; from: string; to: string }[];
  products: PickupProduct[];
};
export type PickupPricedLine = PickupLine & { estimateMinor: number | null; catalogQuote?: Record<string, unknown> };
export type PickupTerms = {
  lines: PickupPricedLine[];
  window: PickupWindow;
  totalMinor: number | null;
};
export type PickupProposal = PickupTerms & {
  id: string;
  message: string;
  createdAt: string;
};
export type PickupOrder = Omit<PickupDraft, "lines"> & {
  /** Read-only, minimised history after an authorised parent erasure. Not a cancellation. */
  erased?: boolean;
  id: string;
  customerId: string;
  revision: number;
  lines: PickupPricedLine[];
  status: PickupStatus;
  totalMinor: number | null;
  payment: "at_pickup";
  proposal: PickupProposal | null;
  approvedOverBudgetMinor: number | null;
  createdAt: string;
  updatedAt: string;
  history: {
    revision: number;
    actorId: string;
    action: string;
    at: string;
    message: string;
    previousTerms?: PickupTerms;
    previousProposal?: PickupProposal;
  }[];
};
export type PickupActor = {
  userId: string;
  /** Verified by server, never read from a request body. */ businessScopes: readonly {
    businessId: string;
    branchId: string;
  }[];
};
export type PickupCommand =
  | { type: "status"; status: PickupStatus; message?: string }
  | {
      type: "propose";
      proposalId: string;
      lines: PickupLine[];
      window: PickupWindow;
      totalMinor: number | null;
      message: string;
    }
  | { type: "accept_proposal"; proposalId: string }
  | { type: "reject_proposal"; proposalId: string }
  | { type: "message"; message: string };
export type PickupCapabilities = {
  version: 1;
  available: boolean;
  reason?: string;
};
export class PickupError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}
function fail(code: string, message: string): never {
  throw new PickupError(code, message);
}
const idOk = (id: unknown): id is string =>
  typeof id === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
const textOk = (
  value: unknown,
  max: number,
  required = false,
): value is string =>
  typeof value === "string" &&
  value.length <= max &&
  (!required || !!value.trim());
export function assertPickupId(id: unknown): asserts id is string {
  if (!idOk(id)) fail("INVALID_ID", "La referencia del encargo no es válida.");
}
export function pickupMoney(value: unknown): number | null {
  if (value === null) return null;
  if (
    !Number.isSafeInteger(value) ||
    Number(value) < 0 ||
    Number(value) > 100000000
  )
    fail("INVALID_MONEY", "Revisa el importe.");
  return value as number;
}
export function pickupDecimal(value: string): number {
  if (typeof value !== "string" || !/^\d{1,5}(?:[.,]\d{1,3})?$/.test(value))
    fail(
      "INVALID_QUANTITY",
      "Indica una cantidad positiva, con un máximo de tres decimales.",
    );
  const [whole, fraction = ""] = value.replace(",", ".").split(".");
  const milli = Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
  if (!milli) fail("INVALID_QUANTITY", "La cantidad debe ser mayor que cero.");
  return milli;
}
export function pickupWindow(value: PickupWindow): PickupWindow {
  const date = (v: unknown) =>
    typeof v === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v) &&
    Number.isFinite(Date.parse(v)) &&
    new Date(v).toISOString().replace(".000Z", "Z") === v.replace(".000Z", "Z");
  if (
    !value ||
    !date(value.startsAt) ||
    !date(value.endsAt) ||
    Date.parse(value.startsAt) >= Date.parse(value.endsAt) ||
    Date.parse(value.endsAt) - Date.parse(value.startsAt) > 86400000
  )
    fail("INVALID_WINDOW", "Selecciona una franja de recogida válida.");
  return value;
}
export function validatePickupConfig(value: PickupConfig): PickupConfig {
  if(value?.catalogIds!==undefined&&(!Array.isArray(value.catalogIds)||value.catalogIds.length>2000
    ||new Set(value.catalogIds).size!==value.catalogIds.length||value.catalogIds.some(id=>!idOk(id))))fail('INVALID_CONFIG','Revisa los productos habilitados para recoger.');
  if (
    !value ||
    value.version !== 1 ||
    !idOk(value.businessId) ||
    !idOk(value.branchId) ||
    !Number.isSafeInteger(value.revision) ||
    value.revision < 0 ||
    typeof value.enabled !== "boolean" ||
    typeof value.freeText !== "boolean" ||
    !Array.isArray(value.categories) ||
    !value.categories.length ||
    value.categories.length > 64 ||
    new Set(value.categories).size !== value.categories.length ||
    value.categories.some((id) => !idOk(id)) ||
    !Number.isInteger(value.minimumLeadMinutes) ||
    value.minimumLeadMinutes < 0 ||
    value.minimumLeadMinutes > 10080 ||
    typeof value.timezone !== "string" ||
    value.timezone.length > 100 ||
    !Array.isArray(value.windows) ||
    value.windows.length > 100
  )
    fail("INVALID_CONFIG", "Revisa la configuración de recogida.");
  try {
    new Intl.DateTimeFormat("en", { timeZone: value.timezone });
  } catch {
    fail("INVALID_TIMEZONE", "Revisa la zona horaria del establecimiento.");
  }
  const clock = (v: unknown): v is string =>
    typeof v === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v);
  for (const w of value.windows) {
    if (
      !w ||
      !Number.isInteger(w.weekday) ||
      w.weekday < 0 ||
      w.weekday > 6 ||
      !clock(w.from) ||
      !clock(w.to) ||
      w.from >= w.to ||
      !Number.isSafeInteger(w.capacity) ||
      w.capacity < 1 ||
      w.capacity > 10000
    )
      fail("INVALID_CONFIG", "Revisa las franjas y su capacidad.");
  }
  for (let i = 0; i < value.windows.length; i++)
    for (let j = i + 1; j < value.windows.length; j++) {
      const a = value.windows[i],
        b = value.windows[j];
      if (a.weekday === b.weekday && a.from < b.to && b.from < a.to)
        fail(
          "OVERLAPPING_WINDOWS",
          "Las franjas de recogida no deben solaparse.",
        );
    }
  if (value.enabled && !value.windows.length)
    fail("INVALID_CONFIG", "Añade una franja antes de activar la recogida.");
  return value;
}
export function validatePickupDraft(d: PickupDraft): PickupDraft {
  if (
    !d ||
    d.version !== 1 ||
    !idOk(d.businessId) ||
    !idOk(d.branchId) ||
    d.currency !== "EUR" ||
    !Array.isArray(d.lines) ||
    !d.lines.length ||
    d.lines.length > 100 ||
    !textOk(d.notes, 2000) ||
    new Set(d.lines.map((l) => l?.id)).size !== d.lines.length
  )
    fail("INVALID_DRAFT", "Revisa el comercio y los productos del encargo.");
  for (const line of d.lines) validatePickupLine(line);
  pickupWindow(d.window);
  pickupMoney(d.maxBudgetMinor);
  return d;
}
/** Shared read/write line validation; previews never invent a date to validate a line. */
export function validatePickupLine(line:PickupLine):PickupLine {
    for(const key of ['selectedAssociationIds','offerMembershipIds'] as const){
      const selected=line?.[key];
      if(selected!==undefined&&(!Array.isArray(selected)||selected.length>64||new Set(selected).size!==selected.length
        ||selected.some(id=>typeof id!=='string'||!id.trim()||id.length>1024||/[\u0000-\u001f]/.test(id))
        ||selected.length>0&&!line.productId))fail('INVALID_LINE','Revisa las variantes y complementos seleccionados.');
    }
    if (
      !line ||
      !idOk(line.id) ||
      (line.productId !== undefined && !idOk(line.productId)) ||
      !textOk(line.title, 200, true) ||
      !["unit", "kg", "g", "litre"].includes(line.unit) ||
      typeof line.approximate !== "boolean" ||
      !textOk(line.preparation, 500)
    )
      fail("INVALID_LINE", "Revisa cada producto y su preparación.");
    pickupDecimal(line.quantity);
    if (line.unit === "unit" && pickupDecimal(line.quantity) % 1000)
      fail("INVALID_QUANTITY", "Indica unidades enteras para este producto.");
  return line;
}
/** Local wall-clock conversion: reject non-existent/ambiguous DST times instead of silently shifting. */
export function pickupLocalWindow(
  day: string,
  from: string,
  to: string,
  timezone: string,
): PickupWindow {
  const local = (clock: string) => {
    if (
      !/^\d{4}-\d\d-\d\d$/.test(day) ||
      !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(clock)
    )
      fail("INVALID_WINDOW", "Indica fecha y hora válidas.");
    const expected = day + "T" + clock,
      center = Date.parse(expected + ":00Z");
    const fmt = new Intl.DateTimeFormat("sv-SE", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    let candidate = center;
    for (let i = 0; i < 3; i++) {
      const wall = fmt.format(new Date(candidate)).replace(" ", "T");
      candidate += center - Date.parse(wall + ":00Z");
    }
    if (fmt.format(new Date(candidate)).replace(" ", "T") !== expected)
      fail("INVALID_WINDOW", "La hora no existe en la zona del comercio.");
    for (const delta of [-7200000, -3600000, 3600000, 7200000])
      if (
        fmt.format(new Date(candidate + delta)).replace(" ", "T") === expected
      )
        fail(
          "AMBIGUOUS_TIME",
          "Esta hora coincide con el cambio horario. Selecciona otra franja.",
        );
    return new Date(candidate).toISOString();
  };
  return pickupWindow({ startsAt: local(from), endsAt: local(to) });
}
export function assertPickupSlot(
  config: PickupConfig,
  window: PickupWindow,
  now: string,
  occupied: PickupOrder[] = [],
  excludeId?: string,
): void {
  validatePickupConfig(config);
  pickupWindow(window);
  if (!config.enabled)
    fail("PICKUP_DISABLED", "El comercio no acepta encargos de recogida.");
  if (
    !Number.isFinite(Date.parse(now)) ||
    Date.parse(window.startsAt) <
      Date.parse(now) + config.minimumLeadMinutes * 60000
  )
    fail("LEAD_TIME", "La franja no cumple la antelación mínima.");
  const parts = (date: string) =>
    Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", {
        timeZone: config.timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })
        .formatToParts(new Date(date))
        .map((p) => [p.type, p.value]),
    );
  const start = parts(window.startsAt),
    end = parts(window.endsAt),
    weekday = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(
      start.weekday,
    );
  const slot = config.windows.find(
    (w) =>
      w.weekday === weekday &&
      w.from <= start.hour + ":" + start.minute &&
      w.to >= end.hour + ":" + end.minute,
  );
  if (
    !slot ||
    start.year + start.month + start.day !== end.year + end.month + end.day
  )
    fail("OUTSIDE_WINDOW", "Elige una franja habilitada por el comercio.");
  // Capacity counts all active orders in the configured preparation slot, not just overlapping requests.
  const count = occupied
    .filter(
      (o) =>
        o.id !== excludeId &&
        o.businessId === config.businessId &&
        o.branchId === config.branchId &&
        !["rejected", "cancelled", "delivered"].includes(o.status),
    )
    .filter((o) => {
      const p = parts(o.window.startsAt);
      return (
        p.year + p.month + p.day === start.year + start.month + start.day &&
        p.hour + ":" + p.minute >= slot.from &&
        p.hour + ":" + p.minute < slot.to
      );
    }).length;
  if (count >= slot.capacity)
    fail("CAPACITY_FULL", "Esta franja ya está completa. Selecciona otra.");
}
/** Catalogue identity, title and indicative price come from authorized server data. Free text remains unpriced. */
export function pricePickupLines(
  lines: PickupLine[],
  config: PickupConfig,
  products: PickupProduct[],
): PickupPricedLine[] {
  return lines.map((line) => {
    if (!line.productId) {
      if (!config.freeText)
        fail(
          "CATALOG_REQUIRED",
          "Este comercio solo admite productos de su catálogo.",
        );
      return { ...line, estimateMinor: null };
    }
    const product = products.find(
      (p) =>
        p.id === line.productId &&
        p.businessId === config.businessId &&
        (config.catalogIds===undefined||config.catalogIds.includes(p.id)) &&
        p.active,
    );
    if (!product)
      fail(
        "PRODUCT_UNAVAILABLE",
        "Un producto ya no está disponible. Revisa el encargo.",
      );
    if (product.unit !== line.unit)
      fail(
        "UNIT_CHANGED",
        "La unidad del producto ha cambiado. Revisa la cantidad.",
      );
    pickupMoney(product.priceMinor);
    return {
      ...line,
      title: product.title,
      estimateMinor:
        product.priceMinor === null
          ? null
          : Math.round(
              (product.priceMinor * pickupDecimal(line.quantity)) / 1000,
            ),
    };
  });
}
export function pickupCanManage(
  actor: PickupActor,
  businessId: string,
  branchId: string,
): boolean {
  return actor.businessScopes.some(
    (scope) => scope.businessId === businessId && scope.branchId === branchId,
  );
}
export function pickupCanRead(order: PickupOrder, actor: PickupActor): boolean {
  return (
    order.customerId === actor.userId ||
    pickupCanManage(actor, order.businessId, order.branchId)
  );
}
export function repeatPickupOrder(order: PickupOrder): PickupDraft {
  if(order.erased)fail("PICKUP_DATA_ERASED","Este encargo pertenece al historial anonimizado.");
  return {
    version: 1,
    businessId: order.businessId,
    branchId: order.branchId,
    lines: order.lines.map(({ estimateMinor, ...line }) => ({ ...line })),
    window: { startsAt: "", endsAt: "" },
    notes: order.notes,
    maxBudgetMinor: order.maxBudgetMinor,
    currency: order.currency,
  };
}
export function pickupOrderProjection(order: PickupOrder) {
  return {
    source: "pickup" as const,
    sourceId: order.id,
    businessId: order.businessId,
    customerId: order.customerId,
    status: order.status,
    startsAt: order.window.startsAt,
    endsAt: order.window.endsAt,
    visible: !order.erased && !["cancelled", "rejected"].includes(order.status),
    completed: order.status === "delivered",
  };
}
export function applyPickupCommand(
  original: PickupOrder,
  command: PickupCommand,
  actor: PickupActor,
  now: string,
): PickupOrder {
  if(original.erased)fail("PICKUP_DATA_ERASED","Este encargo pertenece al historial anonimizado.");
  if (!command || typeof command !== "object")
    fail("INVALID_COMMAND", "Acción de encargo no válida.");
  if (!pickupCanRead(original, actor))
    fail("FORBIDDEN", "No tienes acceso a este encargo.");
  const customer = original.customerId === actor.userId,
    merchant = pickupCanManage(actor, original.businessId, original.branchId);
  const o: PickupOrder = JSON.parse(JSON.stringify(original));
  if (["rejected", "cancelled", "delivered"].includes(o.status))
    fail("TERMINAL_ORDER", "El encargo ya está cerrado.");
  const transitions: Partial<Record<PickupStatus, PickupStatus[]>> = {
    pending: ["confirmed", "rejected", "cancelled"],
    confirmed: ["preparing", "cancelled"],
    preparing: ["ready", "cancelled"],
    ready: ["delivered"],
  };
  if (command.type === "status") {
    if (
      !transitions[o.status]?.includes(command.status) ||
      (!merchant &&
        !(
          customer &&
          command.status === "cancelled" &&
          ["pending", "confirmed"].includes(o.status)
        ))
    )
      fail("INVALID_TRANSITION", "No se puede realizar este cambio de estado.");
    if (o.proposal && !["cancelled", "rejected"].includes(command.status))
      fail(
        "ACCEPTANCE_REQUIRED",
        "El cliente debe responder a la propuesta antes de continuar.",
      );
    if (command.status === "delivered" && o.totalMinor === null)
      fail(
        "FINAL_PRICE_REQUIRED",
        "Indica el importe final y solicita aceptación si es necesario.",
      );
    if (
      command.status === "delivered" &&
      o.maxBudgetMinor !== null &&
      o.totalMinor! > o.maxBudgetMinor &&
      o.approvedOverBudgetMinor !== o.totalMinor
    )
      fail(
        "BUDGET_EXCEEDED",
        "El cliente debe autorizar el importe que supera su presupuesto.",
      );
    o.status = command.status;
    if (["cancelled", "rejected"].includes(o.status)) o.proposal = null;
  } else if (command.type === "propose") {
    if (
      !merchant ||
      !idOk(command.proposalId) ||
      !textOk(command.message, 2000, true)
    )
      fail("FORBIDDEN", "Solo el comercio puede proponer cambios al encargo.");
    if (
      o.status === "ready" &&
      (JSON.stringify(command.lines) !==
        JSON.stringify(o.lines.map(({ estimateMinor, ...line }) => line)) ||
        JSON.stringify(command.window) !== JSON.stringify(o.window))
    )
      fail(
        "INVALID_TRANSITION",
        "El encargo listo solo permite proponer el importe final.",
      );
    validatePickupDraft({ ...o, lines: command.lines, window: command.window });
    pickupMoney(command.totalMinor);
    // Keep agreed terms untouched until the exact proposal has been accepted.
    o.proposal = {
      id: command.proposalId,
      lines: command.lines.map((l) => ({ ...l, estimateMinor: null })),
      window: { ...command.window },
      totalMinor: command.totalMinor,
      message: command.message,
      createdAt: now,
    };
  } else if (
    command.type === "accept_proposal" ||
    command.type === "reject_proposal"
  ) {
    if (!customer || !o.proposal || o.proposal.id !== command.proposalId)
      fail(
        "PROPOSAL_CHANGED",
        "La propuesta ha cambiado. Revisa sus condiciones.",
      );
    if (command.type === "accept_proposal") {
      o.lines = o.proposal.lines;
      o.window = o.proposal.window;
      o.totalMinor = o.proposal.totalMinor;
      o.approvedOverBudgetMinor =
        o.maxBudgetMinor !== null &&
        o.totalMinor !== null &&
        o.totalMinor > o.maxBudgetMinor
          ? o.totalMinor
          : null;
    }
    o.proposal = null;
  } else if (command.type === "message") {
    if (!textOk(command.message, 2000, true))
      fail("INVALID_MESSAGE", "Escribe el mensaje para el encargo.");
  } else fail("INVALID_COMMAND", "Acción de encargo no válida.");
  const message = "message" in command ? (command.message ?? "") : "";
  if (!textOk(message, 2000))
    fail("INVALID_MESSAGE", "El mensaje es demasiado largo.");
  o.revision++;
  o.updatedAt = now;
  o.history.push({
    revision: o.revision,
    actorId: actor.userId,
    action: command.type,
    at: now,
    message,
    ...(["propose", "accept_proposal", "reject_proposal"].includes(command.type)
      ? {
          previousTerms: {
            lines: original.lines.map((line) => ({ ...line })),
            window: { ...original.window },
            totalMinor: original.totalMinor,
          },
          ...(original.proposal
            ? {
                previousProposal: JSON.parse(
                  JSON.stringify(original.proposal),
                ) as PickupProposal,
              }
            : {}),
        }
      : {}),
  });
  return o;
}

/** Existing business opening hours are authoritative; pickup cannot widen them. */
export function assertPickupOpeningHours(
  config: PickupConfig,
  opening: PickupBusiness["openingHours"],
): void {
  validatePickupConfig(config);
  if (!Array.isArray(opening))
    fail(
      "OPENING_HOURS_REQUIRED",
      "No se pudieron comprobar los horarios de apertura del comercio.",
    );
  for (const window of config.windows)
    if (
      !opening.some(
        (o) =>
          o.weekday === window.weekday &&
          /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(o.from) &&
          /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(o.to) &&
          o.from <= window.from &&
          o.to >= window.to,
      )
    )
      fail(
        "OUTSIDE_OPENING_HOURS",
        "La franja de recogida debe estar dentro del horario de apertura del establecimiento.",
      );
}
