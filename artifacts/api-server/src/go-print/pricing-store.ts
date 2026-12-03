import {
  calculatePrintPrice,
  printPriceSnapshotSchema,
  printTariffBookSchema,
  setPrintTariffsSchema,
  createPricedPrintOrderSchema,
  changePrintSelectionSchema,
  confirmPrintPriceSchema,
  validatePrintOrderRequest,
  validatedPrintUnits,
  PrintRuleError,
  PrintPricingError,
  type PrintTariffBook,
  type PrintOrder,
  type PrintDocumentSelection,
  type PrintOption,
} from "@workspace/api-zod/go-print";
import {
  PrintStore,
  documentOf,
  orderOf,
  type Tx,
  type PrintIdentity,
  type PrintAccess,
} from "./store";
import { printDigest } from "./files";

const fail = (code: string): never => {
  throw new PrintRuleError(code);
};
type PrintOptions = PrintOption["options"];
type Selection = PrintDocumentSelection & { options_snapshot: PrintOptions };
type PricingRow = {
  mode: "automatic" | "special";
  revision: number;
  lines: Selection[];
  accepted_snapshot: unknown | null;
  accepted_hash: string | null;
  accepted_at: Date | null;
};
export class PrintPricingStore extends PrintStore {
  override async queue(businessId: string, identity: PrintIdentity) {
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      return (
        await tx.q(
          "select * from public.print_orders where business_id=$1 order by created_at desc limit 100",
          [businessId],
        )
      ).rows.map((row) => ({
        ...orderOf(row),
        pricing_mode: row.pricing_mode as "automatic" | "special",
      }));
    });
  }
  private async book(tx: Tx, businessId: string): Promise<PrintTariffBook> {
    const row = (
      await tx.q(
        "select * from public.print_tariff_books where business_id=$1",
        [businessId],
      )
    ).rows[0];
    return printTariffBookSchema.parse(
      row
        ? {
            business_id: businessId,
            version: row.version,
            currency: row.currency,
            items: row.items,
          }
        : { business_id: businessId, version: 0, currency: "EUR", items: [] },
    );
  }
  async publicTariffs(slug: string) {
    const { shop } = await this.catalog(slug);
    return this.tx(shop.business_id, null, async (tx) => {
      const book = await this.book(tx, shop.business_id);
      return { ...book, items: book.items.filter((item) => item.active) };
    });
  }
  async tariffs(businessId: string, identity: PrintIdentity) {
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      return this.book(tx, businessId);
    });
  }
  async setTariffs(
    businessId: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = setPrintTariffsSchema.parse(input);
    if (command.business_id !== businessId) fail("PRINT_ACCESS_DENIED");
    return this.tx(businessId, identity, async (tx) => {
      await this.staff(tx, businessId);
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,3))", [
        businessId,
      ]);
      const previous = await this.book(tx, businessId);
      if (previous.version !== command.expected_version)
        fail("PRINT_TARIFF_CHANGED");
      if (previous.version >= 2147483647) fail("PRINT_VERSION_CONFLICT");
      // A tariff may configure new A4/A3/color/sides combinations, but only a
      // paper type already explicitly configured by this business can be used.
      const paperTypes = new Set(
        (
          await tx.q(
            "select distinct options->>'paper_type' as paper_type from public.print_options where business_id=$1",
            [businessId],
          )
        ).rows.map((row) => row.paper_type),
      );
      previous.items.forEach((item) => paperTypes.add(item.paper_type));
      if (command.items.some((item) => !paperTypes.has(item.paper_type)))
        fail("PRINT_PAPER_TYPE_NOT_CONFIGURED");
      const next = {
        business_id: businessId,
        version: previous.version + 1,
        currency: command.currency,
        items: command.items,
      };
      if (previous.version === 0)
        await tx.q(
          "insert into public.print_tariff_books(business_id,version,currency,items) values($1,$2,$3,$4)",
          [businessId, next.version, next.currency, JSON.stringify(next.items)],
        );
      else {
        const saved = await tx.q(
          "update public.print_tariff_books set version=$2,currency=$3,items=$4,updated_at=now() where business_id=$1 and version=$5 returning business_id",
          [
            businessId,
            next.version,
            next.currency,
            JSON.stringify(next.items),
            previous.version,
          ],
        );
        if (saved.rows.length !== 1) fail("PRINT_TARIFF_CHANGED");
      }
      for (const item of command.items.filter((value) => value.active)) {
        const options = {
          paper_size: item.paper_size,
          paper_type: item.paper_type,
          color_mode: item.color_mode,
          sides: item.sides,
        };
        const existing = (
          await tx.q(
            "select id from public.print_options where business_id=$1 and options=$2::jsonb and currency='EUR' order by id limit 1",
            [businessId, JSON.stringify(options)],
          )
        ).rows[0];
        if (existing)
          await tx.q(
            "update public.print_options set active=true where business_id=$1 and id=$2",
            [businessId, existing.id],
          );
        else
          await tx.q(
            "insert into public.print_options(business_id,label,options,active,currency) values($1,$2,$3,true,'EUR')",
            [
              businessId,
              `${item.paper_size} · ${item.color_mode === "color" ? "Color" : "Blanco y negro"} · ${item.sides === "double" ? "Doble cara" : "Una cara"} · ${item.paper_type}`,
              JSON.stringify(options),
            ],
          );
      }
      return printTariffBookSchema.parse(next);
    });
  }
  private async choices(
    tx: Tx,
    businessId: string,
    order: PrintOrder,
    lines: PrintDocumentSelection[],
    automatic: boolean,
  ) {
    const shop = (
      await tx.q("select * from public.print_shops where business_id=$1", [
        businessId,
      ])
    ).rows[0];
    const docs = (
      await tx.q(
        "select id from public.print_documents where business_id=$1 and order_id=$2",
        [businessId, order.id],
      )
    ).rows;
    if (
      docs.length !== lines.length ||
      new Set(lines.map((line) => line.document_id)).size !== docs.length ||
      docs.some((doc) => !lines.some((line) => line.document_id === doc.id))
    )
      fail("INVALID_DOCUMENT_SELECTION");
    const book = automatic ? await this.book(tx, businessId) : null;
    const result: Selection[] = [];
    for (const line of lines) {
      const option = (
        await tx.q(
          "select * from public.print_options where business_id=$1 and id=$2 and active",
          [businessId, line.print_option_id],
        )
      ).rows[0];
      if (!option || (automatic && option.currency !== "EUR"))
        fail("PRINT_OPTION_UNAVAILABLE");
      if (line.copies > Number(shop.max_copies)) fail("COPIES_LIMIT_EXCEEDED");
      if (
        automatic &&
        !book!.items.some(
          (item) =>
            item.active &&
            item.paper_size === (option.options as PrintOptions).paper_size &&
            item.paper_type === (option.options as PrintOptions).paper_type &&
            item.color_mode === (option.options as PrintOptions).color_mode &&
            item.sides === (option.options as PrintOptions).sides,
        )
      )
        fail("PRINT_TARIFF_MISSING");
      result.push({
        ...line,
        options_snapshot: option.options as PrintOptions,
      });
    }
    return result;
  }
  async createPriced(
    businessId: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = createPricedPrintOrderSchema.parse(input);
    return this.create(
      businessId,
      command.order,
      identity,
      async (tx, order, documents) => {
        const lines = await this.choices(
          tx,
          businessId,
          order,
          documents.map((doc, index) => ({
            document_id: doc.id,
            ...command.document_settings[index],
          })),
          command.mode === "automatic",
        );
        if (command.mode === "automatic")
          await tx.q(
            "update public.print_orders set pricing_mode='automatic' where business_id=$1 and id=$2",
            [businessId, order.id],
          );
        await tx.q(
          "insert into go_print_private.order_pricing(business_id,order_id,mode,lines) values($1,$2,$3,$4)",
          [businessId, order.id, command.mode, JSON.stringify(lines)],
        );
        await this.audit(
          tx,
          businessId,
          order.id,
          command.mode === "automatic"
            ? "automatic_draft_created"
            : "special_request_created",
        );
      },
    );
  }
  private async pricingRow(
    tx: Tx,
    businessId: string,
    orderId: string,
  ): Promise<PricingRow> {
    const row = (
      await tx.q(
        "select * from go_print_private.order_pricing where business_id=$1 and order_id=$2",
        [businessId, orderId],
      )
    ).rows[0];
    if (!row) fail("PRINT_PRICING_NOT_FOUND");
    return row as unknown as PricingRow;
  }
  protected override async documentCopies(
    tx: Tx,
    raw: Record<string, unknown>,
  ) {
    if (raw.pricing_mode !== "automatic") return undefined;
    const pricing = await this.pricingRow(
      tx,
      raw.business_id as string,
      raw.id as string,
    );
    return Object.fromEntries(
      pricing.lines.map((line) => [line.document_id, line.copies]),
    );
  }
  private async calculate(
    tx: Tx,
    businessId: string,
    order: PrintOrder,
    pricing: PricingRow,
    book: PrintTariffBook,
  ) {
    const rows = (
      await tx.q(
        `select d.*,r.uploaded_at,r.analysis_reason from public.print_documents d
      join go_print_private.document_receipts r on r.business_id=d.business_id and r.document_id=d.id
      where d.business_id=$1 and d.order_id=$2 order by d.id`,
        [businessId, order.id],
      )
    ).rows;
    const documents = rows.map(documentOf);
    for(const doc of documents)await this.assertDocumentReady(tx,businessId,order.id,doc);
    const copies = Object.fromEntries(
      pricing.lines.map((line) => [line.document_id, line.copies]),
    );
    validatedPrintUnits(documents, order, tx.now, copies);
    if (
      rows.length !== pricing.lines.length ||
      rows.some(
        (row) =>
          !row.uploaded_at ||
          row.analysis_reason !== "ANALYSIS_VALIDATED" ||
          !row.sha256,
      )
    )
      fail("DOCUMENT_NOT_VALIDATED");
    const snapshot = calculatePrintPrice({
      business_id: businessId,
      tariff_book: book,
      lines: pricing.lines.map((line) => {
        const doc = documents.find((doc) => doc.id === line.document_id);
        if (!doc) throw new PrintRuleError("DOCUMENT_NOT_VALIDATED");
        return {
          document_id: line.document_id,
          print_option_id: line.print_option_id,
          options: line.options_snapshot,
          copies: line.copies,
          page_count: doc.page_count!,
        };
      }),
    });
    const calculation_hash = printDigest(
      JSON.stringify({
        order_id: order.id,
        revision: pricing.revision,
        snapshot,
        evidence: rows.map((row) => ({
          id: row.id,
          sha256: row.sha256,
          validated_at: row.validated_at,
        })),
      }),
    );
    return { snapshot, calculation_hash };
  }
  private async view(
    tx: Tx,
    businessId: string,
    order: PrintOrder,
    pricing: PricingRow,
  ) {
    const common = {
      mode: pricing.mode,
      can_confirm: false,
      revision: pricing.revision,
      lines: pricing.lines,
      accepted_at: pricing.accepted_at?.toISOString() ?? null,
    };
    if (pricing.accepted_snapshot)
      return {
        ...common,
        state: "confirmed",
        snapshot: printPriceSnapshotSchema.parse(pricing.accepted_snapshot),
        calculation_hash: pricing.accepted_hash,
      };
    if (pricing.mode === "special")
      return { ...common, state: "special", snapshot: null };
    try {
      return {
        ...common,
        state: "ready",
        can_confirm:
          ["recibido", "pendiente_revision"].includes(order.status) &&
          (order.fulfilment_mode === "immediate" || Date.parse(order.requested_deadline_at!) > tx.now.getTime()),
        ...(await this.calculate(
          tx,
          businessId,
          order,
          pricing,
          await this.book(tx, businessId),
        )),
      };
    } catch (error) {
      const code =
        error instanceof PrintRuleError || error instanceof PrintPricingError
          ? error.code
          : null;
      if (
        code &&
        [
          "DOCUMENT_NOT_VALIDATED",
          "DOCUMENTS_REQUIRED",
          "INVALID_DOCUMENT_COPIES",
          "PRINT_TARIFF_MISSING",
          "PRINT_TARIFF_UNAVAILABLE",
        ].includes(code)
      )
        return {
          ...common,
          state: code.startsWith("PRINT_TARIFF")
            ? "pending_tariff"
            : "pending_security",
          reason: code,
          snapshot: null,
        };
      throw error;
    }
  }
  async pricing(businessId: string, orderId: string, access: PrintAccess) {
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId);
      await this.authorize(tx, raw, access, "read");
      if (raw.pricing_mode !== "automatic")
        return {
          mode: "special",
          can_confirm: false,
          state: "special",
          revision: 0,
          lines: [],
          snapshot: null,
          accepted_at: null,
        };
      return this.view(
        tx,
        businessId,
        order,
        await this.pricingRow(tx, businessId, orderId),
      );
    });
  }
  async changeSelection(
    businessId: string,
    orderId: string,
    input: unknown,
    access: PrintAccess,
  ) {
    const command = changePrintSelectionSchema.parse(input);
    if (command.business_id !== businessId || command.order_id !== orderId)
      fail("PRINT_ACCESS_DENIED");
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId, true);
      await this.authorize(tx, raw, access, "control");
      if (
        raw.pricing_mode !== "automatic" ||
        !["recibido", "pendiente_revision"].includes(order.status)
      )
        fail("PRINT_SELECTION_CLOSED");
      const pricing = await this.pricingRow(tx, businessId, orderId);
      if (pricing.accepted_snapshot) fail("PRINT_PRICE_ALREADY_CONFIRMED");
      if (
        order.version !== command.expected_version ||
        pricing.revision !== command.expected_revision
      )
        fail("PRINT_VERSION_CONFLICT");
      const lines = await this.choices(
        tx,
        businessId,
        order,
        command.lines,
        true,
      );
      await tx.q(
        "update go_print_private.order_pricing set lines=$3,revision=revision+1 where business_id=$1 and order_id=$2",
        [businessId, orderId, JSON.stringify(lines)],
      );
      await tx.q(
        "update public.print_orders set status=status where business_id=$1 and id=$2",
        [businessId, orderId],
      );
      await this.audit(tx, businessId, orderId, "automatic_selection_changed");
      return this.view(
        tx,
        businessId,
        order,
        await this.pricingRow(tx, businessId, orderId),
      );
    });
  }
  async confirmPrice(
    businessId: string,
    orderId: string,
    input: unknown,
    access: PrintAccess,
  ) {
    const command = confirmPrintPriceSchema.parse(input);
    if (command.business_id !== businessId || command.order_id !== orderId)
      fail("PRINT_ACCESS_DENIED");
    return this.tx(businessId, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, businessId, orderId, true);
      await this.authorize(tx, raw, access, "control");
      if (raw.pricing_mode !== "automatic") fail("AUTOMATIC_PRICE_REQUIRED");
      const pricing = await this.pricingRow(tx, businessId, orderId);
      if (pricing.accepted_snapshot) {
        if (
          pricing.accepted_hash !== command.calculation_hash ||
          printPriceSnapshotSchema.parse(pricing.accepted_snapshot)
            .total_minor !== command.expected_total_minor
        )
          fail("PRINT_PRICE_ALREADY_CONFIRMED");
        return this.view(tx, businessId, order, pricing);
      }
      if (!["recibido", "pendiente_revision"].includes(order.status))
        fail("PRINT_SELECTION_CLOSED");
      if (order.fulfilment_mode !== "immediate" && Date.parse(order.requested_deadline_at!) <= tx.now.getTime())
        fail("QUOTE_EXPIRED");
      if (
        order.version !== command.expected_version ||
        pricing.revision !== command.expected_revision
      )
        fail("PRINT_VERSION_CONFLICT");
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,3))", [
        businessId,
      ]);
      const book = await this.book(tx, businessId);
      if (book.version !== command.expected_tariff_version)
        fail("PRINT_TARIFF_CHANGED");
      const calculated = await this.calculate(
        tx,
        businessId,
        order,
        pricing,
        book,
      );
      if (
        calculated.snapshot.total_minor !== command.expected_total_minor ||
        calculated.calculation_hash !== command.calculation_hash
      )
        fail("PRINT_PRICE_CHANGED");
      await tx.q(
        "update go_print_private.order_pricing set accepted_snapshot=$3,accepted_hash=$4,accepted_at=now(),revision=revision+1 where business_id=$1 and order_id=$2",
        [
          businessId,
          orderId,
          JSON.stringify(calculated.snapshot),
          calculated.calculation_hash,
        ],
      );
      // The existing quote guard is preserved: offer then approve atomically,
      // after the one explicit client confirmation, with no staff quote needed.
      await tx.q(
        "update public.print_orders set price_minor=$3,quote_status='quoted' where business_id=$1 and id=$2",
        [businessId, orderId, calculated.snapshot.total_minor],
      );
      await tx.q(
        "update public.print_orders set quote_status='agreed',customer_approved_at=$3,auto_price_confirmed=true where business_id=$1 and id=$2",
        [businessId, orderId, tx.now],
      );
      await this.audit(tx, businessId, orderId, "automatic_price_confirmed");
      return this.view(
        tx,
        businessId,
        (await this.row(tx, businessId, orderId)).order,
        await this.pricingRow(tx, businessId, orderId),
      );
    });
  }
}
