import {
  assertPrintAccess, canDownloadPrintDocument, printIdSchema, printOrderSchema,
  printDocumentSchema, PrintRuleError, type PrintActor,
} from "@workspace/api-zod/go-print";
import { bearerHeader, supabaseRequest } from "../lib/supabase";

type SupabaseTransport = typeof supabaseRequest;
const ORDER_FIELDS = "id,business_id,customer_id,print_option_id,copies,options_snapshot,language,payment_method,status,status_reason,requested_deadline_at,confirmed_deadline_at,proposed_deadline_at,quote_status,price_minor,currency,customer_approved_at,capacity_slot_id,reserved_units,drawer_id,version,created_at,updated_at";
const DOCUMENT_FIELDS = "id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,status,sha256,page_count,validated_at,expires_at";

// Deliberately not mounted in the global router. Writes will require a scoped,
// transactional command endpoint; there is no production connection at import.
export class PrintReadRepository {
  constructor(private readonly transport: SupabaseTransport = supabaseRequest) {}

  private async rows(path: string, authorization: string) {
    const response = await this.request(path, authorization);
    if (!response.ok) throw new PrintRuleError([401, 403].includes(response.status) ? "PRINT_ACCESS_DENIED" : "PRINT_PERSISTENCE_UNAVAILABLE");
    const result: unknown = await response.json();
    if (!Array.isArray(result)) throw new PrintRuleError("PRINT_PERSISTENCE_UNAVAILABLE");
    return result as Record<string, unknown>[];
  }

  private async request(path: string, authorization: string) {
    try { return await this.transport(path, { headers: bearerHeader(authorization) }); }
    catch { throw new PrintRuleError("PRINT_PERSISTENCE_UNAVAILABLE"); }
  }

  private async actor(authorization: string, businessId: string): Promise<PrintActor> {
    printIdSchema.parse(businessId);
    if (!/^Bearer \S+$/.test(authorization)) throw new PrintRuleError("PRINT_AUTH_REQUIRED");
    const response = await this.request("/auth/v1/user", authorization);
    if (!response.ok) throw new PrintRuleError([401, 403].includes(response.status) ? "PRINT_AUTH_REQUIRED" : "PRINT_PERSISTENCE_UNAVAILABLE");
    const user = await response.json() as { id?: unknown; is_anonymous?: unknown };
    const identity = printIdSchema.safeParse(user?.id);
    if (!identity.success || (user.is_anonymous !== undefined && typeof user.is_anonymous !== "boolean")) throw new PrintRuleError("PRINT_AUTH_REQUIRED");
    const query = new URLSearchParams({ id: `eq.${businessId}`, owner_id: `eq.${identity.data}`, select: "id,owner_id,verified" });
    const businesses = user.is_anonymous === true ? [] : await this.rows(`/rest/v1/businesses?${query}`, authorization);
    const isOwner = businesses.length === 1 && businesses[0]?.id === businessId &&
      businesses[0]?.owner_id === identity.data && businesses[0]?.verified === true;
    return { user_id: identity.data, business_id: businessId, kind: isOwner ? "staff" : "customer" };
  }

  private async readOrder(actor: PrintActor, authorization: string, orderId: string) {
    printIdSchema.parse(orderId);
    const query = new URLSearchParams({ business_id: `eq.${actor.business_id}`, id: `eq.${orderId}`, select: ORDER_FIELDS, limit: "1" });
    if (actor.kind === "customer") query.set("customer_id", `eq.${actor.user_id}`);
    const rows = await this.rows(`/rest/v1/print_orders?${query}`, authorization);
    if (rows.length !== 1) throw new PrintRuleError("PRINT_ORDER_NOT_FOUND");
    const order = printOrderSchema.parse(rows[0]);
    assertPrintAccess(actor, order.business_id, order.customer_id);
    if (order.id !== orderId) throw new PrintRuleError("PRINT_ACCESS_DENIED");
    return order;
  }

  async getOrder(authorization: string, businessId: string, orderId: string) {
    const actor = await this.actor(authorization, businessId);
    return this.readOrder(actor, authorization, orderId);
  }

  async listOrders(authorization: string, businessId: string) {
    const actor = await this.actor(authorization, businessId);
    assertPrintAccess(actor, businessId, undefined, true);
    const query = new URLSearchParams({ business_id: `eq.${businessId}`, select: ORDER_FIELDS, order: "created_at.desc", limit: "100" });
    const rows = await this.rows(`/rest/v1/print_orders?${query}`, authorization);
    return rows.map(row => { const order = printOrderSchema.parse(row); assertPrintAccess(actor, order.business_id, order.customer_id, true); return order; });
  }

  async getValidatedDocument(authorization: string, businessId: string, orderId: string, documentId: string, now: Date) {
    printIdSchema.parse(documentId);
    const actor = await this.actor(authorization, businessId);
    const order = await this.readOrder(actor, authorization, orderId);
    const query = new URLSearchParams({ business_id: `eq.${businessId}`, order_id: `eq.${orderId}`, id: `eq.${documentId}`, select: DOCUMENT_FIELDS, limit: "1" });
    const rows = await this.rows(`/rest/v1/print_documents?${query}`, authorization);
    if (rows.length !== 1) throw new PrintRuleError("PRINT_DOCUMENT_NOT_FOUND");
    const doc = printDocumentSchema.parse(rows[0]);
    if (doc.id !== documentId || doc.order_id !== order.id) throw new PrintRuleError("PRINT_ACCESS_DENIED");
    return canDownloadPrintDocument(actor, doc, order.customer_id, now);
  }
}
