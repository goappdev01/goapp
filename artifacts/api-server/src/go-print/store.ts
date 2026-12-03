import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  createPrintOrderSchema,
  printShopSchema,
  printOptionSchema,
  printOrderSchema,
  printDocumentSchema,
  printTransitionSchema,
  printQuoteCommandSchema,
  approvePrintQuoteSchema,
  printIdSchema,
  validatePrintOrderRequest,
  proposePrintQuote,
  approvePrintQuote,
  declinePrintQuote,
  transitionPrintOrder,
  PRINT_TRANSITIONS,
  validatedPrintUnits,
  PrintRuleError,
  type PrintActor,
  type PrintOrder,
  type PrintDocument,
} from "@workspace/api-zod/go-print";
import { printDigest, type PrintAnalysis } from "./files";

export type SqlRows = { rows: Record<string, unknown>[] };
export interface PrintSqlClient {
  query(sql: string, values?: unknown[]): Promise<SqlRows>;
  release(): void;
}
export interface PrintSqlPool {
  connect(): Promise<PrintSqlClient>;
}
export type PrintIdentity = { id: string; anonymous: boolean } | null;
export type PrintAccess = {
  identity: PrintIdentity;
  tracking_token?: string;
  upload_token?: string;
};
export type Tx = {
  q: PrintSqlClient["query"];
  now: Date;
  identity: PrintIdentity;
};
function fail(code: string): never {
  throw new PrintRuleError(code);
}
const orderKeys = [
  "id",
  "business_id",
  "customer_id",
  "print_option_id",
  "copies",
  "options_snapshot",
  "language",
  "payment_method",
  "status",
  "status_reason",
  "requested_deadline_at",
  "confirmed_deadline_at",
  "proposed_deadline_at",
  "quote_status",
  "price_minor",
  "currency",
  "customer_approved_at",
  "capacity_slot_id",
  "reserved_units",
  "drawer_id",
  "version",
  "created_at",
  "updated_at",
];
const documentKeys = [
  "id",
  "business_id",
  "order_id",
  "original_name",
  "mime_type",
  "size_bytes",
  "storage_key",
  "status",
  "sha256",
  "page_count",
  "validated_at",
  "expires_at",
];
function normalized(row: Record<string, unknown>, keys: string[]) {
  return Object.fromEntries(
    keys.map((key) => [
      key,
      row[key] instanceof Date
        ? (row[key] as Date).toISOString()
        : key === "price_minor" && typeof row[key] === "string"
          ? Number(row[key])
          : row[key],
    ]),
  );
}
export const orderOf = (row: Record<string, unknown>) =>
  printOrderSchema.parse({ ...normalized(row, orderKeys), ...(row.fulfilment_mode ? { fulfilment_mode: row.fulfilment_mode } : {}) });
export const documentOf = (row: Record<string, unknown>) =>
  printDocumentSchema.parse(normalized(row, documentKeys));
function matches(hash: unknown, token: string | undefined) {
  return (
    typeof hash === "string" &&
    /^[a-f\d]{64}$/.test(hash) &&
    token !== undefined &&
    /^[A-Za-z\d_-]{43}$/.test(token) &&
    timingSafeEqual(
      Buffer.from(hash, "hex"),
      Buffer.from(printDigest(token), "hex"),
    )
  );
}

export class PrintStore {
  constructor(private readonly pool: PrintSqlPool) {}
  protected documentExpiry(now:Date,retentionDays:number,_identity:PrintIdentity,_requestedDeadline:string|null=null){return new Date(now.getTime()+retentionDays*86400000);}
  protected async assertDocumentReady(_tx:Tx,_business:string,_order:string,_document:{id:string;sha256:unknown;storage_key:unknown}):Promise<void>{}
  async accountHistory(identity: PrintIdentity, offset = 0) {
    if (!identity || identity.anonymous) fail("PRINT_AUTH_REQUIRED");
    return this.tx(null, identity, async tx => {
      const result = await tx.q("select go_print_private.personal_history($1) as data", [offset]);
      return result.rows[0].data;
    });
  }
  async enrollShop(identity: PrintIdentity, business: string, slug: string) {
    if (!identity || identity.anonymous) fail("PRINT_AUTH_REQUIRED");
    return this.tx(business, identity, async tx => {
      await this.staff(tx, business);
      const result = await tx.q("select go_print_private.enroll_shop($1,$2) as data", [business, slug]);
      return result.rows[0].data;
    });
  }
  protected async tx<T>(
    businessId: string | null,
    identity: PrintIdentity,
    work: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    if (businessId !== null) printIdSchema.parse(businessId);
    if (identity) printIdSchema.parse(identity.id);
    const client = await this.pool.connect();
    try {
      await client.query("begin");
      await client.query("set local role go_print_backend");
      await client.query("set local statement_timeout='10s'");
      await client.query(
        "select set_config('go_print.business_id',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('request.jwt.claims',$3,true)",
        [
          businessId ?? "",
          identity?.id ?? "",
          JSON.stringify({ is_anonymous: identity?.anonymous ?? false }),
        ],
      );
      const q = client.query.bind(client),
        nowRow = (await q("select now() as now")).rows[0];
      const result = await work({
        q,
        now: new Date(nowRow.now as string | Date),
        identity,
      });
      await q("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => undefined);
      const code = (error as { code?: string }).code;
      if (code === "23505") fail("PRINT_CONFLICT");
      if (["23514", "23503", "40P01", "40001"].includes(code ?? ""))
        fail("PRINT_STATE_CONFLICT");
      throw error;
    } finally {
      client.release();
    }
  }
  protected async staff(tx: Tx, businessId: string): Promise<PrintActor> {
    if (!tx.identity || tx.identity.anonymous) fail("PRINT_ACCESS_DENIED");
    const result = await tx.q(
      "select go_print_private.can_manage($1) as allowed",
      [businessId],
    );
    if (result.rows[0]?.allowed !== true) fail("PRINT_ACCESS_DENIED");
    return { user_id: tx.identity.id, business_id: businessId, kind: "staff" };
  }
  protected async row(
    tx: Tx,
    businessId: string,
    orderId: string,
    lock = false,
  ) {
    printIdSchema.parse(orderId);
    const result = await tx.q(
      `select * from public.print_orders where business_id=$1 and id=$2${lock ? " for update" : ""}`,
      [businessId, orderId],
    );
    if (result.rows.length !== 1) fail("PRINT_ORDER_NOT_FOUND");
    return { raw: result.rows[0], order: orderOf(result.rows[0]) };
  }
  protected async authorize(
    tx: Tx,
    raw: Record<string, unknown>,
    access: PrintAccess,
    permission: "read" | "control",
  ): Promise<PrintActor> {
    const businessId = raw.business_id as string,
      customerId = raw.customer_id as string;
    if (
      tx.identity &&
      raw.customer_kind === "authenticated" &&
      customerId === tx.identity.id
    )
      return { user_id: customerId, business_id: businessId, kind: "customer" };
    const secrets = (
      await tx.q(
        "select * from go_print_private.order_secrets where business_id=$1 and order_id=$2",
        [businessId, raw.id],
      )
    ).rows[0];
    if (
      secrets &&
      !secrets.access_revoked_at &&
      new Date((secrets.access_expires_at as string | Date | undefined) ?? new Date(raw.created_at as string | Date).getTime()+30*86400000).getTime() > tx.now.getTime() &&
      (matches(secrets.upload_token_hash, access.upload_token) ||
        (permission === "read" &&
          matches(secrets.tracking_token_hash, access.tracking_token)))
    )
      return { user_id: customerId, business_id: businessId, kind: "customer" };
    if (permission === "read" && tx.identity) {
      const owner = (
        await tx.q("select go_print_private.can_manage($1) as allowed", [
          businessId,
        ])
      ).rows[0];
      if (owner?.allowed === true)
        return {
          user_id: tx.identity.id,
          business_id: businessId,
          kind: "staff",
        };
    }
    fail("PRINT_ORDER_NOT_FOUND");
  }
  async orderQr(businessId: string, orderId: string, access: PrintAccess, professional = false, expectedSlug?: string) {
    return this.tx(businessId,access.identity,async tx=>{
      if (professional) await this.staff(tx,businessId);
      else if (!access.identity && !access.tracking_token && !access.upload_token) fail("PRINT_AUTH_REQUIRED");
      const {raw}=await this.row(tx,businessId,orderId);
      if (!professional) await this.authorize(tx,raw,access,"read");
      const secret=(await tx.q("select * from go_print_private.order_secrets where business_id=$1 and order_id=$2",[businessId,orderId])).rows[0];
      if (!secret?.access_expires_at) fail("PRINT_QR_NOT_CONFIGURED");
      if (secret.access_revoked_at) fail("PRINT_QR_REVOKED");
      if (new Date(secret.access_expires_at as string|Date).getTime()<=tx.now.getTime()) fail("PRINT_QR_EXPIRED");
      if (raw.fulfilment_mode==="immediate") {
        const submitted=(await tx.q("select state from go_print_private.immediate_orders where business_id=$1 and order_id=$2",[businessId,orderId])).rows[0];
        if (submitted?.state!=="submitted") fail("PRINT_QR_NOT_CONFIRMED");
      }
      const shop=(await tx.q("select slug from public.print_shops where business_id=$1",[businessId])).rows[0];
      if (!shop || (expectedSlug && shop.slug!==expectedSlug)) fail("PRINT_ORDER_NOT_FOUND");
      return {kind:"order" as const,business:businessId,order:orderId,slug:String(shop.slug),expires_at:new Date(secret.access_expires_at as string|Date).toISOString()};
    });
  }
  async revokeOrderQr(businessId: string, orderId: string, access: PrintAccess) {
    return this.tx(businessId,access.identity,async tx=>{
      const {raw}=await this.row(tx,businessId,orderId,true);
      const actor=await this.authorize(tx,raw,access,"read");
      if (actor.kind!=="staff") await this.authorize(tx,raw,access,"control");
      const changed=await tx.q("update go_print_private.order_secrets set access_revoked_at=now() where business_id=$1 and order_id=$2 and access_revoked_at is null returning order_id",[businessId,orderId]);
      if (changed.rows.length) await this.audit(tx,businessId,orderId,"private_access_revoked","OK",null,actor.kind==="staff"?"staff":access.identity?"customer":"guest");
      return {revoked:true};
    });
  }
  protected async audit(
    tx: Tx,
    businessId: string,
    orderId: string,
    operation: string,
    result = "OK",
    documentId: string | null = null,
    kind?: string,
  ) {
    await tx.q(
      `insert into go_print_private.operations(business_id,order_id,document_id,actor_id,actor_kind,operation,result)
      values($1,$2,$3,$4,$5,$6,$7)`,
      [
        businessId,
        orderId,
        documentId,
        tx.identity?.id ?? null,
        kind ?? (tx.identity ? "customer" : "guest"),
        operation,
        result,
      ],
    );
  }
  async catalog(slug: string) {
    if (!/^[a-z\d]+(?:-[a-z\d]+)*$/.test(slug) || slug.length > 80)
      fail("PRINT_SHOP_NOT_FOUND");
    return this.tx(null, null, async (tx) => {
      const businessId = (
        await tx.q("select go_print_private.catalog_business($1) as id", [slug])
      ).rows[0]?.id as string;
      if (!businessId) fail("PRINT_SHOP_NOT_FOUND");
      await tx.q("select set_config('go_print.business_id',$1,true)", [
        businessId,
      ]);
      const shop = printShopSchema.parse(
        (
          await tx.q("select * from public.print_shops where business_id=$1", [
            businessId,
          ])
        ).rows[0],
      );
      const options = (
        await tx.q(
          "select * from public.print_options where business_id=$1 and active order by label,id",
          [businessId],
        )
      ).rows.map((row) =>
        printOptionSchema.parse({
          ...row,
          unit_price_minor:
            row.unit_price_minor === null ? null : Number(row.unit_price_minor),
        }),
      );
      return { shop, options };
    });
  }
  async create(
    businessId: string,
    input: unknown,
    identity: PrintIdentity,
    prepare?: (
      tx: Tx,
      order: PrintOrder,
      documents: { id: string }[],
    ) => Promise<void>,
  ) {
    const request = createPrintOrderSchema.parse(input);
    if (request.fulfilment_mode === "immediate" && !prepare) fail("IMMEDIATE_USE_DISPATCH");
    if (request.business_id !== businessId) fail("PRINT_ACCESS_DENIED");
    return this.tx(businessId, identity, async (tx) => {
      // Serializes the pending-order quota across processes, not just this API instance.
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,2))", [
        businessId,
      ]);
      const count = (
        await tx.q(
          "select count(*)::int as count from public.print_orders where business_id=$1 and created_at>now()-interval '24 hours'",
          [businessId],
        )
      ).rows[0];
      if (Number(count?.count) >= 200) fail("PRINT_SHOP_DAILY_LIMIT");
      const shop = printShopSchema.parse(
        (
          await tx.q("select * from public.print_shops where business_id=$1", [
            businessId,
          ])
        ).rows[0],
      );
      const option = (
        await tx.q(
          "select * from public.print_options where business_id=$1 and id=$2",
          [businessId, request.print_option_id],
        )
      ).rows[0];
      if (!option) fail("PRINT_OPTION_UNAVAILABLE");
      validatePrintOrderRequest(
        request,
        shop,
        {
          ...option,
          unit_price_minor:
            option.unit_price_minor === null
              ? null
              : Number(option.unit_price_minor),
        },
        tx.now,
      );
      const orderId = randomUUID(),
        customerId = identity?.id ?? randomUUID();
      const trackingToken = randomBytes(32).toString("base64url"),
        uploadToken = randomBytes(32).toString("base64url");
      const pickupCode = randomBytes(8).toString("hex").toUpperCase();
      const row = (
        await tx.q(
          `insert into public.print_orders(id,business_id,customer_id,customer_kind,print_option_id,copies,language,currency,requested_deadline_at${request.fulfilment_mode === "immediate" ? ",fulfilment_mode" : ""})
        values($1,$2,$3,$4,$5,$6,$7,$8,$9${request.fulfilment_mode === "immediate" ? ",'immediate'" : ""}) returning *`,
          [
            orderId,
            businessId,
            customerId,
            identity ? "authenticated" : "guest",
            request.print_option_id,
            request.copies,
            request.language,
            option.currency,
            request.requested_deadline_at,
          ],
        )
      ).rows[0];
      await tx.q(
        `insert into go_print_private.order_secrets(business_id,order_id,tracking_token_hash,pickup_code_hash,upload_token_hash)
        values($1,$2,$3,$4,$5)`,
        [
          businessId,
          orderId,
          printDigest(trackingToken),
          printDigest(pickupCode),
          printDigest(uploadToken),
        ],
      );
      const documents = [];
      for (const metadata of request.documents) {
        documents.push(await this.insertDocument(tx,businessId,orderId,metadata,this.documentExpiry(tx.now,shop.retention_days,identity,request.requested_deadline_at)));
      }
      if (prepare) await prepare(tx, orderOf(row), documents);
      await this.audit(tx, businessId, orderId, "order_created");
      return {
        order: prepare
          ? (await this.row(tx, businessId, orderId)).order
          : orderOf(row),
        documents,
        tracking_token: trackingToken,
        upload_token: uploadToken,
        pickup_code: pickupCode,
      };
    });
  }
  protected async insertDocument(tx:Tx,business:string,order:string,metadata:{original_name:string;mime_type:string;size_bytes:number},expires:Date){
    const id=randomUUID(),key=`${business}/${order}/${id}/${randomUUID()}.bin`;
    const doc=(await tx.q("insert into public.print_documents(id,business_id,order_id,original_name,mime_type,size_bytes,storage_key,expires_at) values($1,$2,$3,$4,$5,$6,$7,$8) returning *",[id,business,order,metadata.original_name,metadata.mime_type,metadata.size_bytes,key,expires])).rows[0];
    await tx.q("insert into go_print_private.document_receipts(business_id,order_id,document_id) values($1,$2,$3)",[business,order,id]);
    return {id,original_name:doc.original_name,mime_type:doc.mime_type,size_bytes:doc.size_bytes,status:"quarantined",uploaded:false};
  }
  async get(businessId: string, orderId: string, access: PrintAccess) {
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId);
      await this.authorize(tx, raw, access, "read");
      const documents = (
        await tx.q(
          `select d.id,d.original_name,d.mime_type,d.size_bytes,d.status,d.expires_at,
        r.uploaded_at,r.analysis_reason from public.print_documents d join go_print_private.document_receipts r on r.document_id=d.id and r.business_id=d.business_id
        where d.business_id=$1 and d.order_id=$2 order by d.id`,
          [businessId, orderId],
        )
      ).rows.map((row) => ({
        ...row,
        expires_at: (row.expires_at as Date).toISOString(),
        uploaded: row.uploaded_at !== null,
        uploaded_at: undefined,
      }));
      return { order, documents };
    });
  }
  async queue(businessId: string, identity: PrintIdentity) {
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      const rows = (
        await tx.q(
          "select * from public.print_orders where business_id=$1 order by created_at desc limit 100",
          [businessId],
        )
      ).rows;
      return rows.map(orderOf);
    });
  }
  async staffDetail(
    businessId: string,
    orderId: string,
    identity: PrintIdentity,
  ) {
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      const { raw, order } = await this.row(tx, businessId, orderId);
      const documents = (
        await tx.q(
          "select * from public.print_documents where business_id=$1 and order_id=$2",
          [businessId, orderId],
        )
      ).rows.map(documentOf);
      let documentBlock: string | null = null;
      try {
        for(const doc of documents)await this.assertDocumentReady(tx,businessId,orderId,doc);
        validatedPrintUnits(
          documents,
          order,
          tx.now,
          await this.documentCopies(tx, raw),
        );
      } catch (error) {
        documentBlock =
          error instanceof PrintRuleError
            ? error.code
            : "DOCUMENT_NOT_VALIDATED";
      }
      const { customer_id: _customer, ...safeOrder } = order;
      return {
        order: safeOrder,
        actions: {
          can_quote:
            order.fulfilment_mode!=="immediate" &&
            raw.pricing_mode !== "automatic" &&
            ["pendiente_revision", "propuesta_alternativa"].includes(
              order.status,
            ),
          transitions: (order.fulfilment_mode==="immediate"?[]:PRINT_TRANSITIONS[order.status]).map((status) => ({
            status,
            blocked_reason: ["aceptado", "en_produccion", "preparado"].includes(
              status,
            )
              ? (documentBlock ??
                (status === "aceptado" && order.quote_status !== "agreed"
                  ? "CUSTOMER_APPROVAL_REQUIRED"
                  : null))
              : null,
          })),
        },
      };
    });
  }
  protected async documentCopies(
    _tx: Tx,
    _raw: Record<string, unknown>,
  ): Promise<Record<string, number> | undefined> {
    return undefined;
  }
  async configuration(businessId: string, identity: PrintIdentity) {
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      return {
        slots: (
          await tx.q(
            "select s.*,case when enabled and starts_at>=now() then max_orders-reserved_orders else 0 end as available_orders,case when enabled and starts_at>=now() then max_units-reserved_units else 0 end as available_units from public.print_capacity_slots s where business_id=$1 order by starts_at",
            [businessId],
          )
        ).rows,
        drawers: (
          await tx.q(
            "select d.*,exists(select 1 from public.print_orders o where o.business_id=d.business_id and o.drawer_id=d.id and o.status='preparado') as occupied from public.print_drawers d where d.business_id=$1 order by d.number",
            [businessId],
          )
        ).rows,
      };
    });
  }
  private async save(tx: Tx, next: PrintOrder, previous: PrintOrder) {
    const result = await tx.q(
      `update public.print_orders set status=$3,status_reason=$4,quote_status=$5,price_minor=$6,
      proposed_deadline_at=$7,customer_approved_at=$8,confirmed_deadline_at=$9,capacity_slot_id=$10,reserved_units=$11,drawer_id=$12
      where business_id=$1 and id=$2 and version=$13 returning *`,
      [
        next.business_id,
        next.id,
        next.status,
        next.status_reason,
        next.quote_status,
        next.price_minor,
        next.proposed_deadline_at,
        next.customer_approved_at,
        next.confirmed_deadline_at,
        next.capacity_slot_id,
        next.reserved_units,
        next.drawer_id,
        previous.version,
      ],
    );
    if (result.rows.length !== 1) fail("PRINT_VERSION_CONFLICT");
    return orderOf(result.rows[0]);
  }
  async quote(
    businessId: string,
    orderId: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = printQuoteCommandSchema.parse(input);
    return this.tx(businessId, identity, async (tx) => {
      const actor = await this.staff(tx, businessId),
        { raw, order } = await this.row(tx, businessId, orderId, true);
      if (raw.pricing_mode === "automatic") fail("AUTOMATIC_PRICE_REQUIRED");
      if (command.order_id !== orderId || command.business_id !== businessId)
        fail("PRINT_ACCESS_DENIED");
      const shop = (
        await tx.q("select * from public.print_shops where business_id=$1", [
          businessId,
        ])
      ).rows[0];
      const next = proposePrintQuote(order, command, shop, actor, tx.now),
        result = await this.save(tx, next, order);
      await this.audit(
        tx,
        businessId,
        orderId,
        "quote_offered",
        "OK",
        null,
        "staff",
      );
      return result;
    });
  }
  async approve(
    businessId: string,
    orderId: string,
    input: unknown,
    access: PrintAccess,
  ) {
    const command = approvePrintQuoteSchema.parse(input);
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId, true),
        actor = await this.authorize(tx, raw, access, "control");
      if (raw.pricing_mode === "automatic") fail("AUTOMATIC_PRICE_REQUIRED");
      if (command.order_id !== orderId || command.business_id !== businessId)
        fail("PRINT_ACCESS_DENIED");
      const next = approvePrintQuote(order, command, actor, tx.now),
        result = await this.save(tx, next, order);
      await this.audit(tx, businessId, orderId, "quote_approved");
      return result;
    });
  }
  async decline(
    businessId: string,
    orderId: string,
    input: unknown,
    access: PrintAccess,
  ) {
    const command = approvePrintQuoteSchema.parse(input);
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId, true),
        actor = await this.authorize(tx, raw, access, "control");
      if (command.order_id !== orderId || command.business_id !== businessId)
        fail("PRINT_ACCESS_DENIED");
      const result = await this.save(
        tx,
        declinePrintQuote(order, command, actor, tx.now),
        order,
      );
      await this.audit(tx, businessId, orderId, "quote_declined");
      return result;
    });
  }
  async transition(
    businessId: string,
    orderId: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = printTransitionSchema.parse(input);
    return this.tx(businessId, identity, async (tx) => {
      const actor = await this.staff(tx, businessId),
        { raw, order } = await this.row(tx, businessId, orderId, true);
      if (command.order_id !== orderId || command.business_id !== businessId)
        fail("PRINT_ACCESS_DENIED");
      const documents = (
        await tx.q(
          "select * from public.print_documents where business_id=$1 and order_id=$2 order by id",
          [businessId, orderId],
        )
      ).rows.map(documentOf);
      if(["aceptado","en_produccion","preparado"].includes(command.status))for(const doc of documents)await this.assertDocumentReady(tx,businessId,orderId,doc);
      const slotId =
        command.status === "aceptado"
          ? command.capacity_slot_id
          : order.capacity_slot_id;
      const slot = slotId
        ? (
            await tx.q(
              "select * from public.print_capacity_slots where business_id=$1 and id=$2 for update",
              [businessId, slotId],
            )
          ).rows[0]
        : undefined;
      const drawer = command.drawer_id
        ? (
            await tx.q(
              "select * from public.print_drawers where business_id=$1 and id=$2 for update",
              [businessId, command.drawer_id],
            )
          ).rows[0]
        : undefined;
      const occupied = command.drawer_id
        ? (
            await tx.q(
              "select id from public.print_orders where business_id=$1 and drawer_id=$2 and status='preparado'",
              [businessId, command.drawer_id],
            )
          ).rows.length > 0
        : false;
      const normalizeDates = (row: Record<string, unknown> | undefined) =>
        row &&
        Object.fromEntries(
          Object.entries(row).map(([key, value]) => [
            key,
            value instanceof Date ? value.toISOString() : value,
          ]),
        );
      if (
        raw.pricing_mode === "automatic" &&
        command.status === "aceptado" &&
        !raw.auto_price_confirmed
      )
        fail("CUSTOMER_APPROVAL_REQUIRED");
      const next = transitionPrintOrder(order, command, {
        actor,
        now: tx.now,
        documents,
        document_copies: await this.documentCopies(tx, raw),
        slot: normalizeDates(slot),
        drawer,
        drawer_occupied: occupied,
      }).order;
      const result = await this.save(tx, next, order);
      await this.audit(
        tx,
        businessId,
        orderId,
        "state_changed",
        "OK",
        null,
        "staff",
      );
      return result;
    });
  }
  async pickup(businessId: string, code: string, identity: PrintIdentity) {
    const normalizedCode = code.replace(/[\s-]/g, "").toUpperCase();
    if (!/^[A-F\d]{16}$/.test(normalizedCode)) fail("INVALID_PICKUP_CODE");
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      const secret = (
        await tx.q(
          "select order_id from go_print_private.order_secrets where business_id=$1 and pickup_code_hash=$2",
          [businessId, printDigest(normalizedCode)],
        )
      ).rows[0];
      if (!secret) fail("PRINT_ORDER_NOT_FOUND");
      const { order } = await this.row(
        tx,
        businessId,
        secret.order_id as string,
      );
      const drawer = order.drawer_id
        ? (
            await tx.q(
              "select number from public.print_drawers where business_id=$1 and id=$2",
              [businessId, order.drawer_id],
            )
          ).rows[0]?.number
        : null;
      await this.audit(
        tx,
        businessId,
        order.id,
        "pickup_lookup",
        "OK",
        null,
        "staff",
      );
      return {
        order_id: order.id,
        status: order.status,
        drawer_number: drawer,
      };
    });
  }
  async beginUpload(
    businessId: string,
    orderId: string,
    documentId: string,
    access: PrintAccess,
  ) {
    printIdSchema.parse(documentId);
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId, true);
      await this.authorize(tx, raw, access, "control");
      if (
        !["recibido", "pendiente_revision", "propuesta_alternativa"].includes(
          order.status,
        )
      )
        fail("UPLOAD_CLOSED");
      const row = (
        await tx.q(
          "select d.*,r.lease_id,r.lease_until,r.uploaded_at from public.print_documents d join go_print_private.document_receipts r on r.document_id=d.id and r.business_id=d.business_id where d.business_id=$1 and d.order_id=$2 and d.id=$3 for update of d,r",
          [businessId, orderId, documentId],
        )
      ).rows[0];
      if (!row) fail("PRINT_DOCUMENT_NOT_FOUND");
      const doc = documentOf(row);
      if (doc.status !== "quarantined" || row.uploaded_at)
        fail("UPLOAD_ALREADY_COMPLETED");
      if (Date.parse(doc.expires_at) <= tx.now.getTime())
        fail("DOCUMENT_EXPIRED");
      if (
        row.lease_until &&
        (row.lease_until as Date).getTime() > tx.now.getTime()
      )
        fail("UPLOAD_IN_PROGRESS");
      const attempts = (
        await tx.q(
          "select count(*)::int as count from go_print_private.file_objects where business_id=$1 and document_id=$2",
          [businessId, documentId],
        )
      ).rows[0];
      if (Number(attempts?.count) >= 3) fail("UPLOAD_RETRY_LIMIT");
      const leaseId = randomUUID(),
        key = `${businessId}/${orderId}/${documentId}/${leaseId}.bin`;
      await tx.q(
        "update public.print_documents set storage_key=$4 where business_id=$1 and order_id=$2 and id=$3",
        [businessId, orderId, documentId, key],
      );
      await tx.q(
        "update go_print_private.document_receipts set lease_id=$3,lease_until=now()+interval '120 seconds' where business_id=$1 and document_id=$2",
        [businessId, documentId, leaseId],
      );
      await tx.q(
        "insert into go_print_private.file_objects(business_id,order_id,document_id,storage_key,lease_id,expires_at) values($1,$2,$3,$4,$5,now()+interval '5 minutes')",
        [businessId, orderId, documentId, key, leaseId],
      );
      await this.audit(
        tx,
        businessId,
        orderId,
        "upload_started",
        "OK",
        documentId,
      );
      return { document: { ...doc, storage_key: key }, lease_id: leaseId };
    });
  }
  async finishUpload(
    businessId: string,
    orderId: string,
    doc: PrintDocument,
    leaseId: string,
    digest: string | null,
    analysis: PrintAnalysis,
    stored: boolean,
    identity: PrintIdentity,
  ) {
    return this.tx(businessId, identity, async (tx) => {
      await this.row(tx, businessId, orderId, true);
      const receipt = (
        await tx.q(
          "select * from go_print_private.document_receipts where business_id=$1 and order_id=$2 and document_id=$3 for update",
          [businessId, orderId, doc.id],
        )
      ).rows[0];
      if (
        !receipt ||
        receipt.lease_id !== leaseId ||
        (receipt.lease_until as Date).getTime() <= tx.now.getTime()
      )
        fail("UPLOAD_LEASE_EXPIRED");
      const status =
        analysis.verdict === "validated"
          ? "validated"
          : analysis.verdict === "rejected"
            ? "rejected"
            : "quarantined";
      const reason =
        analysis.verdict === "validated"
          ? "ANALYSIS_VALIDATED"
          : analysis.reason;
      if (!/^[A-Z_]{1,100}$/.test(reason)) fail("INVALID_ANALYZER_RESULT");
      await tx.q(
        "update public.print_documents set status=$4,sha256=$5,page_count=$6,validated_at=$7 where business_id=$1 and order_id=$2 and id=$3",
        [
          businessId,
          orderId,
          doc.id,
          status,
          digest,
          analysis.verdict === "validated" ? analysis.page_count : null,
          analysis.verdict === "validated" ? tx.now : null,
        ],
      );
      await tx.q(
        "update go_print_private.document_receipts set lease_id=null,lease_until=null,uploaded_at=$3,analysis_reason=$4 where business_id=$1 and document_id=$2",
        [businessId, doc.id, stored ? tx.now : null, reason],
      );
      await tx.q(
        "update go_print_private.file_objects set status=$4,expires_at=$5 where business_id=$1 and document_id=$2 and lease_id=$3",
        [
          businessId,
          doc.id,
          leaseId,
          stored && status !== "rejected" ? "stored" : "delete_pending",
          stored && status !== "rejected" ? doc.expires_at : tx.now,
        ],
      );
      await this.audit(
        tx,
        businessId,
        orderId,
        "upload_finished",
        reason,
        doc.id,
      );
      return { document_id: doc.id, status, analysis_reason: reason };
    });
  }
  async abandonUpload(
    businessId: string,
    orderId: string,
    documentId: string,
    leaseId: string,
    identity: PrintIdentity,
  ) {
    return this.tx(businessId, identity, async (tx) => {
      await this.row(tx, businessId, orderId, true);
      await tx.q(
        "update go_print_private.document_receipts set lease_id=null,lease_until=null,analysis_reason='UPLOAD_INTERRUPTED' where business_id=$1 and document_id=$2 and lease_id=$3",
        [businessId, documentId, leaseId],
      );
      await tx.q(
        "update go_print_private.file_objects set status='delete_pending' where business_id=$1 and document_id=$2 and lease_id=$3",
        [businessId, documentId, leaseId],
      );
      await this.audit(
        tx,
        businessId,
        orderId,
        "upload_interrupted",
        "UPLOAD_INTERRUPTED",
        documentId,
      );
    });
  }
  async download(
    businessId: string,
    orderId: string,
    documentId: string,
    access: PrintAccess,
  ) {
    printIdSchema.parse(documentId);
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw } = await this.row(tx, businessId, orderId);
      await this.authorize(tx, raw, access, "read");
      const row = (
        await tx.q(
          "select * from public.print_documents where business_id=$1 and order_id=$2 and id=$3",
          [businessId, orderId, documentId],
        )
      ).rows[0];
      if (!row) fail("PRINT_DOCUMENT_NOT_FOUND");
      const doc = documentOf(row);
      if (
        doc.status !== "validated" ||
        Date.parse(doc.expires_at) <= tx.now.getTime()
      )
        fail("DOCUMENT_NOT_VALIDATED");
      await this.audit(
        tx,
        businessId,
        orderId,
        "download_authorized",
        "OK",
        documentId,
      );
      return doc;
    });
  }
  async remove(
    businessId: string,
    orderId: string,
    documentId: string,
    access: PrintAccess,
  ) {
    printIdSchema.parse(documentId);
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId, true);
      await this.authorize(tx, raw, access, "control");
      if (
        ![
          "recibido",
          "pendiente_revision",
          "propuesta_alternativa",
          "entregado",
          "rechazado",
          "cancelado",
        ].includes(order.status)
      )
        fail("DOCUMENT_IN_PRODUCTION");
      const updated = await tx.q(
        "update public.print_documents set status='deleted' where business_id=$1 and order_id=$2 and id=$3 returning id",
        [businessId, orderId, documentId],
      );
      if (!updated.rows.length) fail("PRINT_DOCUMENT_NOT_FOUND");
      await tx.q(
        "update go_print_private.file_objects set status='delete_pending' where business_id=$1 and document_id=$2 and status<>'deleted'",
        [businessId, documentId],
      );
      await this.audit(
        tx,
        businessId,
        orderId,
        "deletion_requested",
        "OK",
        documentId,
      );
    });
  }
  protected cleanupPredicate(): string { return ""; }
  async claimCleanup(businessId: string) {
    return this.tx(businessId, null, async (tx) => {
      // All paths acquire order -> file-object locks in the same order as upload.
      const row = (
        await tx.q(
          `select o.id from public.print_orders o where o.business_id=$1 and exists(select 1 from go_print_private.file_objects f
        where f.business_id=$1 and f.order_id=o.id and f.status<>'deleted' and (f.status='delete_pending' or f.expires_at<=now())
        and not exists(select 1 from go_print_private.document_receipts r where r.business_id=$1 and r.document_id=f.document_id and r.lease_id=f.lease_id and r.lease_until>now())
        and (f.cleanup_until is null or f.cleanup_until<=now()) ${this.cleanupPredicate()}) order by o.id for update skip locked limit 1`,
          [businessId],
        )
      ).rows[0];
      if (!row) return null;
      const object = (
        await tx.q(
          `select f.* from go_print_private.file_objects f where f.business_id=$1 and f.order_id=$2 and f.status<>'deleted'
        and (f.status='delete_pending' or f.expires_at<=now()) and (f.cleanup_until is null or f.cleanup_until<=now()) ${this.cleanupPredicate()}
        and not exists(select 1 from go_print_private.document_receipts r where r.business_id=$1 and r.document_id=f.document_id and r.lease_id=f.lease_id and r.lease_until>now())
        order by f.storage_key for update of f skip locked limit 1`,
          [businessId, row.id],
        )
      ).rows[0];
      if (!object) return null;
      const lease = randomUUID();
      await tx.q(
        "update go_print_private.file_objects set cleanup_lease=$3,cleanup_until=now()+interval '60 seconds',attempts=attempts+1 where business_id=$1 and storage_key=$2",
        [businessId, object.storage_key, lease],
      );
      await tx.q(
        "update public.print_documents set status='deleted' where business_id=$1 and id=$2 and storage_key=$3 and (expires_at<=now() or status='deleted')",
        [businessId, object.document_id, object.storage_key],
      );
      await this.audit(
        tx,
        businessId,
        object.order_id as string,
        "cleanup_claimed",
        "OK",
        object.document_id as string,
        "worker",
      );
      return {
        key: object.storage_key as string,
        lease,
        order_id: object.order_id as string,
        document_id: object.document_id as string,
      };
    });
  }
  async finishCleanup(
    businessId: string,
    object: {
      key: string;
      lease: string;
      order_id: string;
      document_id: string;
    },
    success: boolean,
  ) {
    return this.tx(businessId, null, async (tx) => {
      const row = await tx.q(
        `update go_print_private.file_objects set status=$4,cleanup_lease=null,
        cleanup_until=case when $5 then null else now()+interval '5 minutes' end where business_id=$1 and storage_key=$2 and cleanup_lease=$3 returning storage_key`,
        [
          businessId,
          object.key,
          object.lease,
          success ? "deleted" : "delete_pending",
          success,
        ],
      );
      if (row.rows.length)
        await this.audit(
          tx,
          businessId,
          object.order_id,
          "cleanup_finished",
          success ? "DELETED" : "DELETE_RETRY",
          object.document_id,
          "worker",
        );
    });
  }
}
