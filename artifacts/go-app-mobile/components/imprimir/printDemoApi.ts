import { z } from "zod";

const root = "/api/go-print";
const ids = z.string().uuid();
const hex = z.string().regex(/^[a-f0-9]{64}$/);
const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const mime = "application/pdf";

const optionSchema = z.object({
  id: ids, active: z.boolean(),
  options: z.object({ paper_size: z.string(), paper_type: z.string(),
    color_mode: z.enum(["black_white", "color"]), sides: z.enum(["single", "double"]) }),
});
const catalogSchema = z.object({
  shop: z.object({ business_id: ids, slug: z.literal("demo-opciones"), enabled: z.literal(true),
    max_copies: z.number().int().positive() }),
  options: z.array(optionSchema),
});
const inventorySchema = z.object({
  business_id: ids,
  formats: z.array(z.object({ name: z.string() })),
  product_options: z.array(z.object({ option_id: ids, product_id: ids })),
  products: z.array(z.object({ id: ids, name: z.string(), active: z.boolean(), retired: z.boolean(),
    component: z.string(), pricing_kind: z.string(), paper_type: z.string(), sizes: z.array(z.string()),
    color_modes: z.array(z.string()), sides: z.array(z.string()), grammage: z.number().positive().nullable(),
    finish: z.string().nullable().optional() })),
});
const orderSchema = z.object({ id: ids, business_id: ids, version: z.number().int().positive(), status: z.string(),
  price_minor: z.number().int().nonnegative().nullable().optional(), fulfilment_mode: z.string().optional() });
const draftSchema = z.object({ order: orderSchema, documents: z.array(z.object({ id: ids })).min(1).max(3),
  tracking_token: token, upload_token: token });
const resultSchema = z.object({ decision: z.enum(["preview", "skip"]).nullable(), ready: z.boolean(), confirmation_hash: hex,
  documents: z.array(z.object({ document_id: ids, ready: z.boolean(), render_id: ids,
    configuration_hash: hex, preview_path: z.string().nullable(),
    plan: z.object({ warnings: z.array(z.string()) }).nullable() })).min(1).max(3) });
const viewSchema = z.object({ order: orderSchema, state: z.enum(["draft", "submitted", "abandoned"]),
  fixture_only: z.literal(true), can_confirm: z.boolean(), calculation_hash: hex.nullable(),
  price: z.object({ total_minor: z.number().int().nonnegative(), currency: z.literal("EUR"),
    lines: z.array(z.object({ document_id: ids, line_total_minor: z.number().int().nonnegative() })).min(1).max(3) }).nullable(),
  review: z.object({ print_result: resultSchema }) });
const receiptSchema = z.object({ order: orderSchema, documents: z.array(z.object({
  id: ids, original_name: z.string(), uploaded: z.boolean(), status: z.string(),
})) });
const fixtureUploaded = z.object({ document_id: ids, status: z.literal("quarantined") });
const storefrontSchema = z.object({
  slug: z.literal("demo-opciones"), business_id: ids,
  categories: z.array(z.object({ id: ids, name: z.string() })).max(100),
  products: z.array(z.object({ id: ids, has_photo: z.boolean(), fields: z.object({
    name: z.string(), description: z.string(), category_id: ids.nullable(),
    price_minor: z.number().int().nonnegative().nullable(), offer_minor: z.number().int().nonnegative().nullable(),
    available: z.boolean(), featured: z.boolean(), featured_order: z.number().int().optional(), variants: z.array(z.string()),
  }) })).max(100),
});
const activitySchema = z.discriminatedUnion("kind", [
  z.object({ id: ids, version: z.number().int(), kind: z.literal("inquiry"), state: z.literal("submitted") }),
  z.object({ id: ids, version: z.number().int(), kind: z.literal("reservation"),
    state: z.enum(["pending", "confirmed", "rejected", "cancelled"]), can_cancel: z.boolean() }),
]);
const activitySnapshot = z.object({ business_id: ids, product_id: ids, can_inquire: z.boolean(), can_reserve: z.boolean(),
  can_purchase: z.literal(false), activities: z.array(activitySchema).max(100) });
export type PrintDemoStorefront = z.infer<typeof storefrontSchema>;
export type PrintDemoProduct = PrintDemoStorefront["products"][number];
export type PrintDemoActivity = z.infer<typeof activitySnapshot>;
export type PrintDemoCommercialCommand = { action: "inquire" | "reserve"; request_id: string } |
  { action: "cancel"; request_id: string; reservation_id: string; expected_version: number };
const demoLoginEmail = "profesional@example.invalid";
const demoLoginPassword = "prueba-ficticia-24";
const statusSchema = z.object({ state: z.literal("validated"), ready: z.literal(true), page_count: z.literal(1),
  configuration_hash: hex, artifact_revision: ids });
const loginSchema = z.object({ access_token: z.string().min(1).max(2048), user: z.object({ id: ids }) });

export type PrintDemoCatalog = z.infer<typeof catalogSchema> & { inventory: z.infer<typeof inventorySchema> };
export type PrintDemoDraft = z.infer<typeof draftSchema>;
export type PrintDemoView = z.infer<typeof viewSchema>;
export type PrintDemoOrder = z.infer<typeof orderSchema>;
export type PrintDemoReceipt = z.infer<typeof receiptSchema>;
export type PrintDemoOption = z.infer<typeof optionSchema>;
export type PrintDemoSettings = {
  print_option_id: string;
  orientation: "portrait" | "landscape";
  copies: number;
  product_ids: string[];
  duplex_binding?: "long_edge" | "short_edge";
  layout: { mode: "fit" | "scale"; scale_percent: number; page_range?: { from: number; to: number } };
};
type TransportResponse = Pick<Response, "url" | "ok" | "status" | "headers" | "body" | "text" | "json">;
type Transport = (url: string, init?: RequestInit) => Promise<TransportResponse>;

export function getPrintDemoOrigin(value: string | undefined, development: boolean): string | null {
  if (!development) return null;
  return /^(https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(?::8443)?)\/?$/.exec(value?.trim() ?? "")?.[1] ?? null;
}

export function printShopQr(value: string, origin: string): boolean {
  return value === origin + "/imprimir/demo-opciones" || value === origin + "/imprimir/demo-opciones/";
}

async function boundedBytes(response: TransportResponse, max: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.body || Number(response.headers.get("content-length")) > max) throw Error("Tamaño no admitido.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const current = await reader.read();
      if (current.done) break;
      size += current.value.byteLength;
      if (size > max) { await reader.cancel(); throw Error("Tamaño no admitido."); }
      chunks.push(current.value);
    }
  } finally { reader.releaseLock(); }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

export function createPrintDemoApi(origin: string, fetcher: Transport, signal: AbortSignal) {
  async function send(path: string, init?: RequestInit) {
    const target = origin + path;
    const response = await fetcher(target, {
      ...init, signal, redirect: "error", cache: "no-store", credentials: "omit",
    });
    if (response.url !== target) throw Error("Respuesta de un origen distinto al de GO Imprimir.");
    if (!response.ok) throw Error(`GO Imprimir no pudo completar la operación (HTTP ${response.status}).`);
    return response;
  }
  async function data<T>(path: string, schema: z.ZodType<T>, init?: RequestInit) {
    return schema.parse(await (await send(path, init)).json());
  }
  const post = (body: unknown, headers: Record<string, string> = {}) => ({
    method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body),
  });
  const scope = (business: string) => root + "/businesses/" + ids.parse(business);
  const draftPath = (draft: PrintDemoDraft) => scope(draft.order.business_id) + "/immediate/" + draft.order.id;
  const orderPath = (draft: PrintDemoDraft) => scope(draft.order.business_id) + "/orders/" + draft.order.id;
  const access = (draft: PrintDemoDraft) => ({ "X-GO-Print-Token": draft.tracking_token, "X-GO-Print-Upload-Token": draft.upload_token });
  const bearer = (credential: string) => ({ Authorization: "Bearer " + credential });
  const storefront = root + "/shops/demo-opciones/storefront";
  const productPath = (product: string) => storefront + "/products/" + ids.parse(product);
  function checkedProductActivity(result: PrintDemoActivity, product: string, business: string) {
    if (result.business_id !== business || result.product_id !== product) throw Error("Respuesta de otro producto o establecimiento.");
    return result;
  }
  const readView = (draft: PrintDemoDraft) => data(draftPath(draft), viewSchema, { headers: access(draft) });

  return {
    async checkHost() {
      const reply = await send("/demo/salud");
      if (await reply.text() !== "GO Imprimir V2 · Orden 24 · demostracion sintetica")
        throw Error("El anfitrión no corresponde a la demo aislada.");
    },
    async loadCatalog(): Promise<PrintDemoCatalog> {
      const [catalog, inventory] = await Promise.all([
        data(root + "/shops/demo-opciones", catalogSchema),
        data(root + "/shops/demo-opciones/products", inventorySchema),
      ]);
      if (catalog.shop.business_id !== inventory.business_id) throw Error("El catálogo no corresponde al establecimiento.");
      return { ...catalog, inventory };
    },
    async resolveStoreQr(value: string) {
      if (!printShopQr(value, origin)) throw Error("Este QR no corresponde al establecimiento de ensayo.");
      return data(root + "/qr/resolve", z.object({ kind: z.literal("shop"), slug: z.literal("demo-opciones"), business: ids }),
        post({ reference: { kind: "shop", slug: "demo-opciones" }, audience: "client" }));
    },
    async sample() {
      const file = await send("/__demo/blank.pdf");
      if (file.headers.get("content-type") !== mime) throw Error("Documento ficticio no disponible.");
      const bytes = await boundedBytes(file, 1024 * 1024);
      if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") throw Error("Documento ficticio no válido.");
      return bytes;
    },
    async create(catalog: PrintDemoCatalog, settings: readonly PrintDemoSettings[], bytes: Uint8Array, key: string, language: "es" | "en") {
      const result = await data(scope(catalog.shop.business_id) + "/immediate/drafts", draftSchema, post({
        business_id: catalog.shop.business_id, language,
        documents: settings.map(config => ({ ...config, original_name: "GO-Imprimir-ensayo.pdf", mime_type: mime, size_bytes: bytes.byteLength })),
        items: [],
      }, { "Idempotency-Key": token.parse(key) }));
      if (result.order.business_id !== catalog.shop.business_id || result.documents.length !== settings.length)
        throw Error("El pedido no corresponde a la selección.");
      return result;
    },
    read: readView,
    async upload(draft: PrintDemoDraft, bytes: Uint8Array<ArrayBuffer>, index: number) {
      const id = draft.documents[index].id;
      const result = await data(orderPath(draft) + "/documents/" + id, fixtureUploaded,
        { method: "PUT", headers: { ...access(draft), "Content-Type": mime }, body: bytes });
      if (result.document_id !== id) throw Error("La recepción no corresponde al documento seleccionado.");
    },
    async prepare(draft: PrintDemoDraft, settings: readonly PrintDemoSettings[]) {
      const previous = await readView(draft);
      if (previous.state !== "draft" || previous.order.id !== draft.order.id) throw Error("El borrador ya no admite cambios.");
      await data(draftPath(draft) + "/selection", z.object({ order: orderSchema }), post({
        expected_version: previous.order.version,
        lines: draft.documents.map((document, index) => ({ ...settings[index], document_id: document.id })), items: [],
      }, access(draft)));
      // Opening the preview displays a verified derivative. Confirmation uses the
      // server's explicit summary decision until the native receipt flow is ported.
      await data(orderPath(draft) + "/results/decision", z.object({ saved: z.literal(true) }), post({ decision: "skip" }, access(draft)));
      return readView(draft);
    },
    async preview(draft: PrintDemoDraft, view: PrintDemoView, index: number) {
      const document = draft.documents[index].id;
      const render = view.review.print_result.documents.find(item => item.document_id === document);
      if (!render) throw Error("La vista no corresponde al documento seleccionado.");
      const path = orderPath(draft) + "/documents/" + document + "/results/" + render.render_id;
      if (!view.review.print_result.ready || !render.ready || render.document_id !== document || render.preview_path !== path)
        throw Error("La vista segura no está disponible.");
      const validated = await data(path + "/security", statusSchema, { headers: access(draft) });
      const reply = await send(path + "/preview/1", { headers: access(draft) });
      if (validated.configuration_hash !== render.configuration_hash || validated.artifact_revision !== render.render_id ||
          reply.headers.get("content-type") !== "image/png" || reply.headers.get("x-go-preview-configuration") !== render.configuration_hash ||
          reply.headers.get("x-go-preview-artifact") !== render.render_id) throw Error("La vista no corresponde a esta configuración.");
      const bytes = await boundedBytes(reply, 2 * 1024 * 1024);
      if (bytes[0] !== 137 || String.fromCharCode(...bytes.slice(1, 4)) !== "PNG") throw Error("La vista segura no es válida.");
      return bytes;
    },
    async submit(draft: PrintDemoDraft, view: PrintDemoView, acceptCrop = false) {
      if (view.order.id !== draft.order.id || view.order.business_id !== draft.order.business_id ||
          !view.can_confirm || !view.price || !view.calculation_hash || view.review.print_result.decision !== "skip")
        throw Error("Revisa el presupuesto antes de confirmar.");
      if (view.review.print_result.documents.some(document => document.plan?.warnings.includes("POSSIBLE_CROP")) && !acceptCrop)
        throw Error("Confirma el posible recorte antes de enviar.");
      const current = await readView(draft);
      if (current.state === "submitted") return current;
      if (current.order.version !== view.order.version || current.calculation_hash !== view.calculation_hash ||
          current.review.print_result.confirmation_hash !== view.review.print_result.confirmation_hash)
        throw Error("El pedido cambió. Vuelve a revisar el presupuesto.");
      await data(draftPath(draft) + "/submit", orderSchema, post({
        expected_version: view.order.version, calculation_hash: view.calculation_hash,
        expected_total_minor: view.price.total_minor, review_confirmation_hash: view.review.print_result.confirmation_hash,
        accept_crop: acceptCrop, preview_receipts: [],
      }, access(draft)));
      const completed = await readView(draft);
      if (completed.state !== "submitted" || completed.order.id !== draft.order.id) throw Error("El envío aún no se ha confirmado.");
      return completed;
    },
    abandon: (draft: PrintDemoDraft) => data(draftPath(draft) + "/abandon", z.object({ abandoned: z.literal(true) }), post({}, access(draft))),
    tracking: (draft: PrintDemoDraft) => data(orderPath(draft), receiptSchema, { headers: access(draft) }),
    async storefront(catalog: PrintDemoCatalog) {
      const result = await data(storefront, storefrontSchema);
      if (result.business_id !== catalog.shop.business_id) throw Error("El escaparate no corresponde al establecimiento.");
      return result;
    },
    async photo(product: PrintDemoProduct) {
      if (!product.has_photo) return null;
      const response = await send(productPath(product.id) + "/photo");
      const content = response.headers.get("content-type");
      if (content !== "image/png" && content !== "image/jpeg") throw Error("La foto no es válida.");
      return { bytes: await boundedBytes(response, 1024 * 1024), content };
    },
    async demoCustomer() {
      const result = await data(root + "/accounts/login", loginSchema,
        post({ email: "cliente@example.invalid", password: demoLoginPassword }));
      return result.access_token;
    },
    async productActivity(catalog: PrintDemoCatalog, product: PrintDemoProduct, credential: string) {
      const snapshot = await data(productPath(product.id) + "/actions", activitySnapshot, { headers: bearer(credential) });
      return checkedProductActivity(snapshot, product.id, catalog.shop.business_id);
    },
    async sendProductAction(catalog: PrintDemoCatalog, product: PrintDemoProduct, credential: string, command: PrintDemoCommercialCommand) {
      const result = await data(productPath(product.id) + "/actions", z.object({
        snapshot: activitySnapshot, receipt: z.object({ request_id: ids }),
      }), post(command, bearer(credential)));
      if (result.receipt.request_id !== command.request_id) throw Error("La operación comercial no está confirmada.");
      return checkedProductActivity(result.snapshot, product.id, catalog.shop.business_id);
    },
    async professionalLogin(email: string, password: string) {
      if (email !== demoLoginEmail || password !== demoLoginPassword) throw Error("Usa únicamente la cuenta ficticia indicada.");
      const result = await data(root + "/accounts/login", loginSchema, post({ email, password }));
      return result.access_token;
    },
    logout: (credential: string) => send(root + "/accounts/logout", post({}, bearer(credential))),
    async queue(catalog: PrintDemoCatalog, credential: string) {
      const result = await data(scope(catalog.shop.business_id) + "/queue", z.array(orderSchema), { headers: bearer(credential) });
      if (result.some(order => order.business_id !== catalog.shop.business_id)) throw Error("La cola contiene un pedido de otro establecimiento.");
      return result;
    },
    async staffOrder(catalog: PrintDemoCatalog, order: PrintDemoOrder, credential: string) {
      const result = await data(scope(catalog.shop.business_id) + "/orders/" + ids.parse(order.id) + "/management",
        receiptSchema, { headers: bearer(credential) });
      if (result.order.id !== order.id || result.order.business_id !== catalog.shop.business_id)
        throw Error("El detalle no pertenece al pedido seleccionado.");
      return result;
    },
  };
}
