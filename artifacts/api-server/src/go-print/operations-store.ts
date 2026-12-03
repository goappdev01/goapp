import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import {
  canonicalPrintJSON,
  printDeviceSettingsJSON,
  operationBookSchema,
  printerSchema,
  submitImmediateSchema,
  immediateSelectionSchema,
  setOperationBookSchema,
  immediateDraftSchema,
  dispatchCommandSchema,
  reportJobSchema,
  printerCompatible,
  calculateOperationPrice,
  planPrintDispatch,
  validJobTransition,
  printIdSchema,
  PrintRuleError,
  printTariffBookSchema,
  type OperationBook,
  type ImmediateDraft,
  type OperationLine,
  type OperationPrice,
  type PrintPrinter,
  type JobStatus,
  inventorySchema,
  deviceSupportsProfile,
  selectPrintTray,
  samePrintProfile,
  printerProfileSchema,
  selectedPrintPages,
} from "@workspace/api-zod/go-print";
import { z } from "zod";
import { PrintPricingStore } from "./pricing-store";
import {
  orderOf,
  type Tx,
  type PrintAccess,
  type PrintIdentity,
  type PrintSqlPool,
} from "./store";
import { printDigest } from "./files";
import type { StoredArtifact } from "./document-security-store";
function fail(code: string): never {
  throw new PrintRuleError(code);
}
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
export type FixturePolicy = {
  name: string;
  documents: ReadonlyMap<string, { page_count: number; mime_type: string }>;
};
type ImmediateRow = {
  state: "draft" | "submitted" | "abandoned";
  lines: {
    document_id: string;
    print_option_id: string;
    copies: number;
    product_ids: string[];
    orientation?: "portrait" | "landscape";
    duplex_binding?: "long_edge" | "short_edge";
    layout?:import('@workspace/api-zod/go-print').PrintLayoutSettings;
  }[];
  items: ImmediateDraft["items"];
  accepted_snapshot: OperationPrice | null;
  accepted_hash: string | null;
  fixture_only: boolean;
  expires_at: Date;
};
export class PrintOperationsStore extends PrintPricingStore {
  protected async printableDocument(_tx:Tx,_business:string,_order:string,_doc:{id:string;sha256:unknown;storage_key:unknown}):Promise<StoredArtifact & {artifact:{id:string;format:"raster_pdf_v1";source_sha256:string}}>{
    // A legacy validated flag is insufficient to release an original. The real
    // document-security store supplies the separately persisted derived artifact.
    fail("NORMALIZED_DOCUMENT_REQUIRED");
  }
  constructor(
    pool: PrintSqlPool,
    readonly fixturePolicy: FixturePolicy | null = null,
  ) {
    super(pool);
  }
  protected async operationBook(
    tx: Tx,
    business: string,
  ): Promise<OperationBook> {
    const row = (
      await tx.q(
        "select * from go_print_private.operation_books where business_id=$1",
        [business],
      )
    ).rows[0];
    return operationBookSchema.parse(
      row
        ? {
            business_id: business,
            version: row.version,
            products: row.products,
            printers: row.printers,
            rules: row.rules,
            retention_minutes: row.retention_minutes,
          }
        : {
            business_id: business,
            version: 0,
            products: [],
            printers: [],
            rules: [],
          },
    );
  }
  async operations(business: string, identity: PrintIdentity) {
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      const book = await this.operationBook(tx, business);
      const agents = (
        await tx.q(
          "select id,name,mode,enabled,last_seen_at,inventory,inventory_at,refresh_requested_at from go_print_private.local_agents where business_id=$1 and coalesce((to_jsonb(local_agents)->>'demo_only')::boolean,false)=false order by name,id",
          [business],
        )
      ).rows;
      return {
        ...book,
        agents,
        printer_checks: (
          await tx.q(
            "select id,printer_id,settings,state,result,created_at,finished_at from go_print_private.printer_checks where business_id=$1 order by created_at desc limit 50",
            [business],
          )
        ).rows,
        simulation_available: Boolean(this.fixturePolicy),
      };
    });
  }
  async publicOperations(slug: string) {
    const { shop } = await this.catalog(slug);
    return this.tx(shop.business_id, null, async (tx) => {
      const book = await this.operationBook(tx, shop.business_id);
      const mapping = (
        await tx.q(
          "select product_id,option_id from go_print_private.product_options where business_id=$1",
          [shop.business_id],
        )
      ).rows;
      // Public commercial dimensions only. Never expose queues, drivers or agents.
      // A conflicting name has no usable dimensions; the owner must resolve it.
      const formats = new Map<string, {name:string;width_mm:number;height_mm:number}|null>();
      for(const printer of book.printers.filter(p=>p.enabled))for(const f of printer.formats??[]){
        const old=formats.get(f.name);
        if(old===null)continue;
        formats.set(f.name,old&&(old.width_mm!==f.width_mm||old.height_mm!==f.height_mm)?null:{name:f.name,width_mm:f.width_mm,height_mm:f.height_mm});
      }
      return {
        business_id: shop.business_id,
        version: book.version,
        products: book.products
          .filter((p) => p.active && !p.retired)
          .map(
            ({ printer_ids: _ids, preferred_printer_id: _preferred, ...p }) =>
              p,
          ),
        product_options: mapping,
        formats: [...formats.values()].filter(f=>f!==null),
        simulation_available: Boolean(this.fixturePolicy),
      };
    });
  }
  async saveOperations(
    business: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = setOperationBookSchema.parse(input);
    if (command.business_id !== business) fail("PRINT_ACCESS_DENIED");
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        business,
      ]);
      const previous = await this.operationBook(tx, business);
      if (previous.version !== command.expected_version)
        fail("PRINT_VERSION_CONFLICT");
      const { expected_version: _version, ...settings } = command;
      const next = operationBookSchema.parse({
        ...settings,
        version: previous.version + 1,
      });
      if (
        previous.products.some(
          (product) => !next.products.some((value) => value.id === product.id),
        )
      )
        fail("PRODUCT_RETIRE_REQUIRED");
      for (const printer of next.printers) {
        const old = previous.printers.find((value) => value.id === printer.id);
        if (
          printer.agent_id &&
          !(
            await tx.q(
              "select id from go_print_private.local_agents where business_id=$1 and id=$2 and enabled and mode=$3",
              [business, printer.agent_id, printer.mode],
            )
          ).rows.length
        )
          fail("AGENT_NOT_PAIRED");
        const same =
          old &&
          JSON.stringify(old.profiles) === JSON.stringify(printer.profiles) &&
          old.agent_id === printer.agent_id &&
          old.queue === printer.queue &&
          old.mode === printer.mode;
        // A browser cannot certify printer capabilities. Edits invalidate prior evidence.
        printer.capability_source =
          same &&
          canonicalPrintJSON([old.formats, old.media_mappings, old.trays]) ===
            canonicalPrintJSON([
              printer.formats,
              printer.media_mappings,
              printer.trays,
            ])
            ? old.capability_source
            : "unverified";
        if (printer.mode === "windows" && printer.agent_id && printer.enabled) {
          const report = (
            await tx.q(
              "select inventory from go_print_private.local_agents where business_id=$1 and id=$2",
              [business, printer.agent_id],
            )
          ).rows[0];
          const device = inventorySchema
            .parse({ devices: report?.inventory ?? [] })
            .devices.find((d) => d.queue === printer.queue);
          if (
            !device ||
            printer.profiles.some(
              (profile) => !deviceSupportsProfile(device, profile, printer),
            ) ||
            (device.max_copies !== null &&
              printer.max_copies > device.max_copies) ||
            printer.trays?.some(
              (t) =>
                t.enabled &&
                (!t.driver_id ||
                  !device.bins.some((bin) => bin.id === t.driver_id)),
            )
          )
            fail("DEVICE_CAPABILITY_MISMATCH");
          printer.model = device.model;
          printer.connection = device.connection;
        }
      }
      await tx.q(
        "insert into go_print_private.operation_books(business_id,version,products,printers,rules,retention_minutes) values($1,$2,$3,$4,$5,$6) on conflict(business_id) do update set version=excluded.version,products=excluded.products,printers=excluded.printers,rules=excluded.rules,retention_minutes=excluded.retention_minutes,updated_at=now()",
        [
          business,
          next.version,
          JSON.stringify(next.products),
          JSON.stringify(next.printers),
          JSON.stringify(next.rules),
          next.retention_minutes,
        ],
      );
      await tx.q(
        "update public.print_options set active=false where business_id=$1 and id in (select option_id from go_print_private.product_options where business_id=$1)",
        [business],
      );
      for (const product of next.products.filter(
        (p) => p.pricing_kind === "complete",
      )) {
        for (const size of product.sizes)
          for (const color of product.color_modes)
            for (const sides of product.sides) {
              const options = {
                paper_size: size,
                paper_type: product.paper_type,
                color_mode: color,
                sides,
              };
              const existing = (
                await tx.q(
                  "select o.id from public.print_options o join go_print_private.product_options p on p.option_id=o.id and p.business_id=o.business_id where o.business_id=$1 and p.product_id=$2 and o.options=$3::jsonb",
                  [business, product.id, JSON.stringify(options)],
                )
              ).rows[0];
              if (existing)
                await tx.q(
                  "update public.print_options set active=$3 where business_id=$1 and id=$2",
                  [business, existing.id, product.active && !product.retired],
                );
              else {
                const id = randomUUID();
                await tx.q(
                  "insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,$3,$4,$5,'EUR')",
                  [
                    id,
                    business,
                    product.name,
                    JSON.stringify(options),
                    product.active && !product.retired,
                  ],
                );
                await tx.q(
                  "insert into go_print_private.product_options(business_id,option_id,product_id) values($1,$2,$3)",
                  [business, id, product.id],
                );
              }
            }
      }
      return next;
    });
  }
  async registerAgent(
    business: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const value = input as { name?: unknown; mode?: unknown };
    if (
      !value ||
      typeof value.name !== "string" ||
      !value.name.trim() ||
      value.name.length > 160 ||
      !["windows", "simulated"].includes(String(value.mode))
    )
      fail("INVALID_AGENT");
    if (value.mode === "simulated" && !this.fixturePolicy)
      fail("SIMULATION_UNAVAILABLE");
    const token = randomBytes(32).toString("base64url"),
      id = randomUUID();
    await this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      await tx.q(
        "insert into go_print_private.local_agents(id,business_id,name,mode,token_hash) values($1,$2,$3,$4,$5)",
        [id, business, value.name, value.mode, printDigest(token)],
      );
    });
    return { id, business_id: business, token, mode: value.mode };
  }
  protected async agent(
    tx: Tx,
    business: string,
    id: string,
    token: string | undefined,
  ) {
    printIdSchema.parse(id);
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      fail("PRINT_AUTH_REQUIRED");
    const row = (
      await tx.q(
        "select * from go_print_private.local_agents where business_id=$1 and id=$2 and enabled",
        [business, id],
      )
    ).rows[0];
    if (
      !row ||
      !timingSafeEqual(
        Buffer.from(row.token_hash as string, "hex"),
        Buffer.from(printDigest(token), "hex"),
      )
    )
      fail("PRINT_AUTH_REQUIRED");
    await tx.q(
      "update go_print_private.local_agents set last_seen_at=now() where business_id=$1 and id=$2",
      [business, id],
    );
    return row;
  }
  async reportCapabilities(
    business: string,
    id: string,
    token: string | undefined,
    input: unknown,
  ) {
    const value = input as { printers: PrintPrinter[] };
    if (!value || !Array.isArray(value.printers) || value.printers.length > 100)
      fail("INVALID_CAPABILITIES");
    return this.tx(business, null, async (tx) => {
      const agent = await this.agent(tx, business, id, token);
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        business,
      ]);
      const book = await this.operationBook(tx, business);
      for (const report of value.printers) {
        const printer = book.printers.find(
          (p) =>
            p.id === report.id && p.agent_id === id && p.queue === report.queue,
        );
        if (!printer) fail("PRINTER_NOT_ASSOCIATED");
        const profiles = printerSchema.parse({
          ...printer,
          profiles: report.profiles,
          capability_source:
            agent.mode === "simulated" ? "simulated" : "driver",
        }).profiles;
        // Reported profiles must be a subset of the professional's declared profiles.
        if (
          profiles.some(
            (profile) =>
              !printer.profiles.some((declared) =>
                samePrintProfile(declared, profile),
              ),
          )
        )
          fail("INVALID_CAPABILITIES");
        if (agent.mode === "windows") {
          const device = inventorySchema
            .parse({ devices: agent.inventory ?? [] })
            .devices.find((d) => d.queue === printer.queue);
          if (
            !device ||
            profiles.some((p) => !deviceSupportsProfile(device, p, printer))
          )
            fail("DEVICE_CAPABILITY_MISMATCH");
        }
        // Keep rejected business preferences visible for correction; only a full report certifies the device.
        if (profiles.length !== printer.profiles.length) {
          printer.capability_source = "unverified";
          continue;
        }
        printer.capability_source =
          agent.mode === "simulated" ? "simulated" : "driver";
      }
      await tx.q(
        "update go_print_private.operation_books set printers=$2,version=version+1,updated_at=now() where business_id=$1",
        [business, JSON.stringify(book.printers)],
      );
      return { verified: true };
    });
  }
  async reportInventory(
    business: string,
    id: string,
    token: string | undefined,
    input: unknown,
  ) {
    const report = inventorySchema.parse(input);
    return this.tx(business, null, async (tx) => {
      const agent = await this.agent(tx, business, id, token);
      if (agent.mode === "simulated" && !this.fixturePolicy)
        fail("SIMULATION_UNAVAILABLE");
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        business,
      ]);
      const previous = canonicalPrintJSON(agent.inventory ?? []);
      await tx.q(
        "update go_print_private.local_agents set inventory=$3,inventory_at=now() where business_id=$1 and id=$2",
        [business, id, JSON.stringify(report.devices)],
      );
      if (
        previous !==
        canonicalPrintJSON(
          report.devices.map((d) => ({
            ...d,
            status: d.status,
            online: d.online,
          })),
        )
      ) {
        const book = await this.operationBook(tx, business);
        // Changing inventory never expands authorisation. Revalidate tickets on the next sync.
        let changed = false;
        for (const p of book.printers.filter((p) => p.agent_id === id)) {
          if (p.capability_source !== "unverified") {
            p.capability_source = "unverified";
            changed = true;
          }
        }
        if (changed)
          await tx.q(
            "update go_print_private.operation_books set printers=$2,version=version+1 where business_id=$1",
            [business, JSON.stringify(book.printers)],
          );
      }
      return { received: true };
    });
  }
  async agentConfiguration(
    business: string,
    id: string,
    token: string | undefined,
  ) {
    return this.tx(business, null, async (tx) => {
      const agent = await this.agent(tx, business, id, token),
        book = await this.operationBook(tx, business);
      return {
        printers: book.printers.filter((p) => p.agent_id === id),
        refresh_requested_at: agent.refresh_requested_at,
        checks: (
          await tx.q(
            "select id,printer_id,settings from go_print_private.printer_checks where business_id=$1 and agent_id=$2 and state='pending' order by created_at limit 20",
            [business, id],
          )
        ).rows,
      };
    });
  }
  async refreshDevices(business: string, identity: PrintIdentity) {
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      await tx.q(
        "update go_print_private.local_agents set refresh_requested_at=now() where business_id=$1 and enabled",
        [business],
      );
      return { requested: true };
    });
  }
  async requestPrinterCheck(
    business: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const c = z
      .object({
        printer_id: printIdSchema,
        request_key: printIdSchema,
        profile_index: z.number().int().min(0).max(499),
        copies: z.number().int().min(1).max(10000),
        physical_confirmed: z.boolean(),
      })
      .strict()
      .parse(input);
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      const book = await this.operationBook(tx, business),
        p = book.printers.find((p) => p.id === c.printer_id);
      if (!p?.agent_id || !p.queue || !p.profiles[c.profile_index])
        fail("PRINTER_NOT_ASSOCIATED");
      if (c.copies < p.min_copies || c.copies > p.max_copies)
        fail("COPY_LIMIT_EXCEEDED");
      const profile = p.profiles[c.profile_index],
        settings = {
          queue: p.queue,
          options: profile,
          copies: c.copies,
          tray_id: selectPrintTray(p, profile)?.driver_id ?? null,
          physical_requested: c.physical_confirmed,
          configuration_hash: printDigest(printDeviceSettingsJSON(p)),
        };
      // No document or executable is supplied by a browser. Physical testing remains blocked until real analysis/rendering is installed.
      const state = c.physical_confirmed ? "blocked" : "pending",
        result = c.physical_confirmed
          ? {
              code: "SECURE_RENDERER_AND_AUTHORISED_DOCUMENT_REQUIRED",
              physical_sent: false,
            }
          : null;
      await tx.q(
        "insert into go_print_private.printer_checks(id,business_id,agent_id,printer_id,request_key,settings,state,result) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(business_id,request_key) do nothing",
        [
          randomUUID(),
          business,
          p.agent_id,
          p.id,
          c.request_key,
          JSON.stringify(settings),
          state,
          result ? JSON.stringify(result) : null,
        ],
      );
      return (
        await tx.q(
          "select id,state,result from go_print_private.printer_checks where business_id=$1 and request_key=$2",
          [business, c.request_key],
        )
      ).rows[0];
    });
  }
  async reportPrinterCheck(
    business: string,
    id: string,
    token: string | undefined,
    input: unknown,
  ) {
    const report = z
      .object({
        id: printIdSchema,
        state: z.enum(["passed", "blocked", "error"]),
        code: z.string().regex(/^[A-Z_]{1,100}$/),
        configuration_hash: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict()
      .parse(input);
    return this.tx(business, null, async (tx) => {
      const agent = await this.agent(tx, business, id, token);
      const check = (
        await tx.q(
          "select * from go_print_private.printer_checks where business_id=$1 and agent_id=$2 and id=$3 for update",
          [business, id, report.id],
        )
      ).rows[0];
      if (!check) fail("PRINT_ACCESS_DENIED");
      if (check.state !== "pending") return { recorded: true };
      if (
        (check.settings as any).configuration_hash !== report.configuration_hash
      )
        fail("PRINT_VERSION_CONFLICT");
      const p = (await this.operationBook(tx, business)).printers.find(
        (p) => p.id === check.printer_id,
      );
      const unchanged =
        p &&
        printDigest(printDeviceSettingsJSON(p)) === report.configuration_hash;
      await tx.q(
        "update go_print_private.printer_checks set state=$4,result=$5,finished_at=now() where business_id=$1 and agent_id=$2 and id=$3",
        [
          business,
          id,
          report.id,
          unchanged ? report.state : "blocked",
          JSON.stringify({
            code: unchanged ? report.code : "PRINTER_CONFIGURATION_CHANGED",
            source: agent.mode,
            physical_sent: false,
            queue_received: false,
          }),
        ],
      );
      return { recorded: true };
    });
  }
  protected async validateSelections(
    tx: Tx,
    business: string,
    lines: { print_option_id: string; copies: number; product_ids: string[] }[],
    items: ImmediateDraft["items"],
  ) {
    // Validate the configured selection without reading or assigning any page count.
    const book = await this.operationBook(tx, business);
    const max = Number(
      (
        await tx.q(
          "select max_copies from public.print_shops where business_id=$1",
          [business],
        )
      ).rows[0].max_copies,
    );
    const tariff = (
      await tx.q(
        "select items from public.print_tariff_books where business_id=$1",
        [business],
      )
    ).rows[0];
    for (const line of lines) {
      if (line.copies > max) fail("COPY_LIMIT_EXCEEDED");
      const option = (
        await tx.q(
          "select options from public.print_options where business_id=$1 and id=$2 and active",
          [business, line.print_option_id],
        )
      ).rows[0];
      if (!option) fail("PRINT_OPTION_UNAVAILABLE");
      const products = line.product_ids.map(
        (id) =>
          book.products.find((p) => p.id === id) ?? fail("PRODUCT_UNAVAILABLE"),
      );
      if (
        new Set(line.product_ids).size !== line.product_ids.length ||
        products.some(
          (p) =>
            !p.active ||
            p.retired ||
            p.unit_price_minor === null ||
            p.pricing_kind === "independent",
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
      if (complete.length) {
        if (
          !(
            await tx.q(
              "select option_id from go_print_private.product_options where business_id=$1 and option_id=$2 and product_id=$3",
              [business, line.print_option_id, complete[0].id],
            )
          ).rows.length
        )
          fail("PRODUCT_UNAVAILABLE");
      } else if (
        !(tariff?.items as any[] | undefined)?.some(
          (t) =>
            t.active &&
            Object.entries(option.options as Record<string, unknown>).every(
              ([k, v]) => t[k] === v,
            ),
        )
      )
        fail("PRINT_TARIFF_MISSING");
      if (
        products.some(
          (p) =>
            (p.sizes.length &&
              !p.sizes.includes((option.options as any).paper_size)) ||
            (p.paper_type &&
              p.paper_type !== (option.options as any).paper_type) ||
            (p.color_modes.length &&
              !p.color_modes.includes((option.options as any).color_mode)) ||
            (p.sides.length &&
              !p.sides.includes((option.options as any).sides)),
        )
      )
        fail("PRODUCT_UNAVAILABLE");
    }
    if (
      items.some(
        (item) =>
          !book.products.some(
            (p) =>
              p.id === item.product_id &&
              p.active &&
              !p.retired &&
              p.pricing_kind === "independent" &&
              p.unit_price_minor !== null,
          ),
      ) ||
      new Set(items.map((i) => i.product_id)).size !== items.length
    )
      fail("PRODUCT_UNAVAILABLE");
  }
  async createImmediate(
    business: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = immediateDraftSchema.parse(input);
    if (command.business_id !== business) fail("PRINT_ACCESS_DENIED");
    const first = command.documents[0];
    return this.create(
      business,
      {
        business_id: business,
        print_option_id: first.print_option_id,
        copies: first.copies,
        language: command.language,
        payment_method: "in_store",
        fulfilment_mode: "immediate",
        requested_deadline_at: null,
        documents: command.documents.map(
          ({
            print_option_id: _id,
            copies: _copies,
            product_ids: _products,
            orientation: _orientation,
            duplex_binding: _binding,
            ...doc
          }) => doc,
        ),
      },
      identity,
      async (tx, order, documents) => {
        await this.validateSelections(
          tx,
          business,
          command.documents,
          command.items,
        );
        const lines = documents.map((doc, index) => ({
          document_id: doc.id,
          print_option_id: command.documents[index].print_option_id,
          copies: command.documents[index].copies,
          product_ids: command.documents[index].product_ids,
          ...(command.documents[index].orientation
            ? { orientation: command.documents[index].orientation }
            : {}),
          ...(command.documents[index].duplex_binding
            ? { duplex_binding: command.documents[index].duplex_binding }
            : {}),
          ...(command.documents[index].layout?{layout:command.documents[index].layout}:{}),
        }));
        await tx.q(
          "insert into go_print_private.immediate_orders(business_id,order_id,lines,items,expires_at) values($1,$2,$3,$4,now()+interval '30 minutes')",
          [
            business,
            order.id,
            JSON.stringify(lines),
            JSON.stringify(command.items),
          ],
        );
        await this.prepareImmediateReview(tx,business,order.id,documents);
      },
    );
  }
  protected async prepareImmediateReview(_tx:Tx,_business:string,_order:string,_documents:{id:string}[]):Promise<void>{}
  protected async afterImmediateSelection(_tx:Tx,_business:string,_order:string,_before:unknown[],_after:unknown[]):Promise<void>{}
  protected async assertImmediateReview(_tx:Tx,_business:string,_order:string,_access:PrintAccess,_command?:unknown):Promise<void>{}
  protected async deliveryArtifact(tx:Tx,business:string,order:string,doc:{id:string;sha256:unknown;storage_key:unknown}){return this.printableDocument(tx,business,order,doc);}
  protected async deliveryMetadata(_tx:Tx,_business:string,_order:string,_doc:{id:string},_printer:PrintPrinter):Promise<Record<string,unknown>>{return {};}
  private async immediate(
    tx: Tx,
    business: string,
    order: string,
  ): Promise<ImmediateRow> {
    const value = (
      await tx.q(
        "select * from go_print_private.immediate_orders where business_id=$1 and order_id=$2",
        [business, order],
      )
    ).rows[0];
    if (!value) fail("IMMEDIATE_ORDER_NOT_FOUND");
    return value as unknown as ImmediateRow;
  }
  async updateImmediateSelection(
    business: string,
    orderId: string,
    input: unknown,
    access: PrintAccess,
  ) {
    const command = immediateSelectionSchema.parse(input);
    return this.tx(business, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, business, orderId, true);
      await this.authorize(tx, raw, access, "control");
      const meta = await this.immediate(tx, business, orderId);
      if (
        meta.state !== "draft" ||
        meta.accepted_snapshot ||
        meta.expires_at <= tx.now
      )
        fail("IMMEDIATE_DRAFT_EXPIRED");
      if (order.version !== command.expected_version)
        fail("PRINT_VERSION_CONFLICT");
      if (
        new Set(command.lines.map((l) => l.document_id)).size !==
          meta.lines.length ||
        command.lines.length !== meta.lines.length ||
        command.lines.some(
          (l) => !meta.lines.some((v) => v.document_id === l.document_id),
        )
      )
        fail("INVALID_DOCUMENT_SELECTION");
      await this.validateSelections(tx, business, command.lines, command.items);
      await tx.q(
        "update go_print_private.immediate_orders set lines=$3,items=$4 where business_id=$1 and order_id=$2",
        [
          business,
          orderId,
          JSON.stringify(command.lines),
          JSON.stringify(command.items),
        ],
      );
      await this.afterImmediateSelection(tx,business,orderId,meta.lines,command.lines);
      await tx.q(
        "update public.print_orders set version=version+1,updated_at=now() where business_id=$1 and id=$2",
        [business, orderId],
      );
      return { updated: true };
    });
  }
  protected async allowsPageSelection(_tx:Tx,_business:string,_order:string){return false;}
  protected async calculated(tx: Tx, business: string, order: string) {
    const meta = await this.immediate(tx, business, order),
      book = await this.operationBook(tx, business);
    const docs = (
      await tx.q(
        "select d.*,r.uploaded_at,r.analysis_reason from public.print_documents d join go_print_private.document_receipts r on r.document_id=d.id and r.business_id=d.business_id where d.business_id=$1 and d.order_id=$2 order by d.id",
        [business, order],
      )
    ).rows;
    let fixtureOnly = false;
    const lines: OperationLine[] = [];
    for (const selected of meta.lines) {
      const doc = docs.find((d) => d.id === selected.document_id);
      if (
        !doc ||
        !doc.uploaded_at ||
        !doc.sha256 ||
        ["rejected", "deleted"].includes(String(doc.status)) ||
        new Date(doc.expires_at as Date) <= tx.now
      )
        fail("DOCUMENT_NOT_VALIDATED");
      let pages: number;
      if (
        doc.status === "validated" &&
        doc.analysis_reason === "ANALYSIS_VALIDATED" &&
        doc.page_count
      ) {
        await this.assertDocumentReady(tx,business,order,{id:doc.id as string,sha256:doc.sha256,storage_key:doc.storage_key});
        pages = Number(doc.page_count);
      }
      else {
        const fixture = this.fixturePolicy?.documents.get(doc.sha256 as string);
        if (!fixture || fixture.mime_type !== doc.mime_type)
          fail("DOCUMENT_NOT_VALIDATED");
        pages = fixture.page_count;
        fixtureOnly = true;
      }
      const sourcePages=pages;
      if(selected.layout?.page_range&&!await this.allowsPageSelection(tx,business,order))fail('PAGE_SELECTION_UNAVAILABLE');
      pages=selectedPrintPages(sourcePages,selected.layout?.page_range).count;
      const sourceEvidence=selected.layout?.page_range?{source_page_count:sourcePages}:{};
      const option = (
        await tx.q(
          "select options from public.print_options where business_id=$1 and id=$2",
          [business, selected.print_option_id],
        )
      ).rows[0];
      if (!option) fail("PRINT_OPTION_UNAVAILABLE");
      const acceptedLine = meta.accepted_snapshot?.lines.find(
        (line) => line.document_id === selected.document_id,
      );
      if (acceptedLine) {
        if (acceptedLine.page_count !== pages||(acceptedLine.source_page_count??acceptedLine.page_count)!==sourcePages) fail("DOCUMENT_NOT_VALIDATED");
        lines.push({
          ...selected,
          options: acceptedLine.options_snapshot,
          page_count: pages,
          ...sourceEvidence,
        });
        continue;
      }
      const products = selected.product_ids.map(
        (id) =>
          book.products.find((p) => p.id === id) ?? fail("PRODUCT_UNAVAILABLE"),
      );
      const grams = products
        .filter((p) => p.grammage !== null)
        .map((p) => p.grammage);
      if (new Set(grams).size > 1) fail("PRODUCT_DOUBLE_CHARGE");
      lines.push({
        ...selected,
        options: {
          ...(option.options as OperationLine["options"]),
          grammage: grams[0] ?? null,
          ...(selected.orientation
            ? { orientation: selected.orientation }
            : {}),
          ...(selected.duplex_binding
            ? { duplex_binding: selected.duplex_binding }
            : {}),
          ...(products.find((p) => p.finish)?.finish
            ? { finish: products.find((p) => p.finish)!.finish }
            : {}),
        },
        page_count: pages,
        ...sourceEvidence,
      });
    }
    const tariff = (
      await tx.q(
        "select * from public.print_tariff_books where business_id=$1",
        [business],
      )
    ).rows[0];
    const tariffs = printTariffBookSchema.parse(
      tariff
        ? {
            business_id: business,
            version: tariff.version,
            currency: tariff.currency,
            items: tariff.items,
          }
        : { business_id: business, version: 0, currency: "EUR", items: [] },
    );
    const snapshot =
      meta.accepted_snapshot ??
      calculateOperationPrice(book, tariffs, lines, meta.items);
    const hash = printDigest(
      canonicalPrintJSON({
        order,
        snapshot,
        evidence: docs.map((d) => ({
          id: d.id,
          sha256: d.sha256,
          status: d.status,
        })),
        fixtureOnly,
      }),
    );
    return { meta, book, docs, lines, snapshot, hash, fixtureOnly };
  }
  async immediateView(business: string, orderId: string, access: PrintAccess) {
    return this.tx(business, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, business, orderId);
      await this.authorize(tx, raw, access, "read");
      const meta = await this.immediate(tx, business, orderId);
      const jobs = (
        await tx.q(
          "select id,document_id,printer_id,state,spool_id,error_code,updated_at from go_print_private.dispatch_jobs where business_id=$1 and order_id=$2 order by document_id",
          [business, orderId],
        )
      ).rows;
      const previewRows = (
        await tx.q(
          "select id,sha256,mime_type from public.print_documents where business_id=$1 and order_id=$2 and status not in ('rejected','deleted')",
          [business, orderId],
        )
      ).rows;
      const fixture_documents = previewRows
        .filter((d) => this.fixturePolicy?.documents.has(d.sha256 as string))
        .map((d) => d.id as string);
      const common = {
        order,
        state: meta.state,
        jobs,
        accepted_snapshot: meta.accepted_snapshot,
        fixture_only: meta.fixture_only,
        fixture_documents,
      };
      if (meta.accepted_snapshot)
        return {
          ...common,
          price: meta.accepted_snapshot,
          calculation_hash: meta.accepted_hash,
          can_confirm: false,
          reason: null,
        };
      try {
        const c = await this.calculated(tx, business, orderId);
        return {
          ...common,
          price: c.snapshot,
          calculation_hash: c.hash,
          fixture_only: c.fixtureOnly,
          can_confirm: meta.state === "draft",
          reason: null,
        };
      } catch (error) {
        if (
          error instanceof PrintRuleError ||
          (error as { code?: string }).code
        )
          return {
            ...common,
            price: null,
            calculation_hash: null,
            can_confirm: false,
            reason: (error as { code: string }).code,
          };
        throw error;
      }
    });
  }
  async submitImmediate(
    business: string,
    orderId: string,
    input: unknown,
    access: PrintAccess,
  ) {
    const command = submitImmediateSchema.parse(input);
    return this.tx(business, access.identity, async (tx) => {
      const { raw, order } = await this.row(tx, business, orderId, true);
      await this.authorize(tx, raw, access, "control");
      const meta = await this.immediate(tx, business, orderId);
      if (meta.state === "submitted" && meta.accepted_snapshot)
        return { submitted: true };
      if (
        !["draft", "submitted"].includes(meta.state) ||
        meta.expires_at <= tx.now
      )
        fail("IMMEDIATE_DRAFT_EXPIRED");
      if (order.version !== command.expected_version)
        fail("PRINT_VERSION_CONFLICT");
      await this.assertImmediateReview(tx,business,orderId,access,command);
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        business,
      ]);
      let accepted: Awaited<
        ReturnType<PrintOperationsStore["calculated"]>
      > | null = null;
      try {
        accepted = await this.calculated(tx, business, orderId);
      } catch (error) {
        if ((error as { code?: string }).code !== "DOCUMENT_NOT_VALIDATED")
          throw error;
      }
      if (
        accepted &&
        (command.calculation_hash !== accepted.hash ||
          command.expected_total_minor !== accepted.snapshot.total_minor)
      )
        fail("PRINT_PRICE_CHANGED");
      if (!accepted && command.calculation_hash) fail("PRINT_PRICE_CHANGED");
      const receipts = (
        await tx.q(
          "select d.id from public.print_documents d join go_print_private.document_receipts r on r.document_id=d.id and r.business_id=d.business_id where d.business_id=$1 and d.order_id=$2 and r.uploaded_at is not null and d.status not in ('rejected','deleted')",
          [business, orderId],
        )
      ).rows;
      if (receipts.length !== meta.lines.length) fail("DOCUMENTS_REQUIRED");
      await tx.q(
        "update go_print_private.immediate_orders set state='submitted',accepted_snapshot=$3,accepted_hash=$4,accepted_at=$5,fixture_only=$6,expires_at=now()+interval '30 days' where business_id=$1 and order_id=$2",
        [
          business,
          orderId,
          accepted ? JSON.stringify(accepted.snapshot) : null,
          accepted?.hash ?? null,
          accepted ? tx.now : null,
          accepted?.fixtureOnly ?? false,
        ],
      );
      await this.audit(tx, business, orderId, "immediate_submitted");
      return { submitted: true, price_confirmed: Boolean(accepted) };
    });
  }
  override async queue(business: string, identity: PrintIdentity) {
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      return (
        await tx.q(
          "select o.*,i.accepted_snapshot->>'total_minor' as immediate_total_minor,coalesce((select jsonb_agg(j.state) from go_print_private.dispatch_jobs j where j.business_id=o.business_id and j.order_id=o.id),'[]'::jsonb) as dispatch_states from public.print_orders o left join go_print_private.immediate_orders i on i.business_id=o.business_id and i.order_id=o.id where o.business_id=$1 and (o.fulfilment_mode<>'immediate' or i.state='submitted') order by o.created_at desc limit 100",
          [business],
        )
      ).rows.map((row) => ({
        ...orderOf(row),
        pricing_mode: row.pricing_mode as "automatic" | "special",
        immediate_total_minor:
          row.immediate_total_minor === null
            ? null
            : Number(row.immediate_total_minor),
        execution_state:
          row.fulfilment_mode === "immediate"
            ? (row.dispatch_states as string[]).length
              ? [
                  "uncertain",
                  "error",
                  "processing",
                  "enqueued",
                  "pending",
                  "completed",
                ].find((state) =>
                  (row.dispatch_states as string[]).includes(state),
                )
              : "submitted"
            : null,
      }));
    });
  }
  async dispatchPlan(
    business: string,
    orderId: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = dispatchCommandSchema.parse(input);
    if (command.business_id !== business || command.order_id !== orderId)
      fail("PRINT_ACCESS_DENIED");
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      const { order } = await this.row(tx, business, orderId);
      const jobs = (
        await tx.q(
          "select id,document_id,printer_id,state,error_code,spool_id from go_print_private.dispatch_jobs where business_id=$1 and order_id=$2",
          [business, orderId],
        )
      ).rows;
      // Operational history must remain readable after temporary document deletion.
      if (jobs.length) {
        const meta = await this.immediate(tx, business, orderId),
          book = await this.operationBook(tx, business);
        return {
          order_version: order.version,
          plan: (meta.accepted_snapshot?.lines ?? []).map((line) => ({
            document_id: line.document_id,
            line: {
              document_id: line.document_id,
              print_option_id: line.print_option_id,
              options: line.options_snapshot,
              copies: line.copies,
              page_count: line.page_count,
              product_ids: line.product_ids,
            },
            printer:
              book.printers.find(
                (p) =>
                  p.id ===
                  jobs.find((j) => j.document_id === line.document_id)
                    ?.printer_id,
              ) ?? null,
            reason: null,
          })),
          alternatives: [],
          jobs,
          price: meta.accepted_snapshot,
          can_print: false,
          fixture_only: meta.fixture_only,
        };
      }
      const c = await this.calculated(tx, business, orderId);
      const plan = planPrintDispatch(c.book, c.lines, command.overrides);
      const alternatives = c.lines.map((line) => ({
        document_id: line.document_id,
        printers: c.book.printers
          .filter(
            (p) =>
              printerCompatible(p, line) &&
              line.product_ids.every((id) => {
                const product = c.book.products.find((v) => v.id === id);
                return (
                  !product?.printer_ids.length ||
                  product.printer_ids.includes(p.id)
                );
              }),
          )
          .map((p) => ({ id: p.id, name: p.name })),
      }));
      return {
        order_version: order.version,
        plan,
        alternatives,
        jobs,
        price: c.meta.accepted_snapshot,
        can_print:
          c.meta.state === "submitted" &&
          Boolean(c.meta.accepted_snapshot) &&
          plan.every((v) => v.printer) &&
          (!c.fixtureOnly ||
            plan.every((v) => v.printer?.mode === "simulated")),
        fixture_only: c.fixtureOnly,
      };
    });
  }
  async dispatch(
    business: string,
    orderId: string,
    input: unknown,
    identity: PrintIdentity,
  ) {
    const command = dispatchCommandSchema.parse(input);
    if (command.business_id !== business || command.order_id !== orderId)
      fail("PRINT_ACCESS_DENIED");
    return this.tx(business, identity, async (tx) => {
      await this.staff(tx, business);
      const { order } = await this.row(tx, business, orderId, true);
      const existing = (
        await tx.q(
          "select id,document_id,printer_id,state from go_print_private.dispatch_jobs where business_id=$1 and order_id=$2 order by document_id",
          [business, orderId],
        )
      ).rows;
      if (existing.length) return { jobs: existing, duplicate_prevented: true };
      if (order.version !== command.expected_version)
        fail("PRINT_VERSION_CONFLICT");
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        business,
      ]);
      const c = await this.calculated(tx, business, orderId);
      if (c.meta.state !== "submitted" || !c.meta.accepted_snapshot)
        fail("CUSTOMER_APPROVAL_REQUIRED");
      // Routing uses immutable accepted choices, not today's financial terms.
      const accepted = c.meta.accepted_snapshot;
      const lines = accepted.lines.map((line) => ({
        document_id: line.document_id,
        print_option_id: line.print_option_id,
        options: line.options_snapshot,
        page_count: line.page_count,
        copies: line.copies,
        product_ids: line.product_ids,
      }));
      const plan = planPrintDispatch(c.book, lines, command.overrides);
      if (plan.some((v) => !v.printer)) fail("NO_COMPATIBLE_PRINTER");
      if (
        c.meta.fixture_only &&
        plan.some((v) => v.printer!.mode !== "simulated")
      )
        fail("FIXTURE_SIMULATION_ONLY");
      const jobs = [];
      for (const target of plan) {
        const printer = target.printer!,
          doc = c.docs.find((d) => d.id === target.document_id)!;
        const normalized=c.meta.fixture_only?null:await this.deliveryArtifact(tx,business,orderId,{id:doc.id as string,sha256:doc.sha256,storage_key:doc.storage_key});
        const id = randomUUID(),
          manifest = {
            schema_version: 1,
            business_id: business,
            order_id: orderId,
            job_id: id,
            document_id: doc.id,
            sha256: normalized?.sha256 ?? doc.sha256,
            size_bytes: normalized?.size_bytes ?? doc.size_bytes,
            mime_type: normalized?.mime_type ?? doc.mime_type,
            ...(normalized?{artifact:normalized.artifact}:{}),
            ...await this.deliveryMetadata(tx,business,orderId,{id:doc.id as string},printer),
            queue: printer.queue,
            printer_id: printer.id,
            agent_id: printer.agent_id,
            mode: printer.mode,
            authorization: c.meta.fixture_only
              ? "simulation_fixture"
              : "validated",
            options: target.line.options,
            device_configuration_hash: printDigest(
              printDeviceSettingsJSON(printer),
            ),
            ...(selectPrintTray(printer, target.line.options)
              ? {
                  tray_id: selectPrintTray(printer, target.line.options)!
                    .driver_id!,
                }
              : {}),
            copies: target.line.copies,
            page_count: target.line.page_count,
            printed_sides: accepted.lines.find((l) => l.document_id === doc.id)!
              .printed_sides,
            physical_sheets: accepted.lines.find(
              (l) => l.document_id === doc.id,
            )!.physical_sheets,
            expires_at: new Date(Math.min((doc.expires_at as Date).getTime(),tx.now.getTime()+300000)).toISOString(),
          };
        await tx.q(
          "insert into go_print_private.dispatch_jobs(id,business_id,order_id,document_id,agent_id,printer_id,manifest,manifest_hash) values($1,$2,$3,$4,$5,$6,$7,$8)",
          [
            id,
            business,
            orderId,
            doc.id,
            printer.agent_id,
            printer.id,
            JSON.stringify(manifest),
            printDigest(canonicalPrintJSON(manifest)),
          ],
        );
        jobs.push({
          id,
          document_id: doc.id,
          printer_id: printer.id,
          state: "pending",
        });
      }
      await this.audit(
        tx,
        business,
        orderId,
        "dispatch_authorised",
        "OK",
        null,
        "staff",
      );
      return { jobs, duplicate_prevented: false };
    });
  }
  async nextJob(business: string, agentId: string, token: string | undefined) {
    return this.tx(business, null, async (tx) => {
      const agent=await this.agent(tx, business, agentId, token);
      if(agent.demo_only===true)fail("DEMO_CLIENT_DOCUMENTS_BLOCKED");
      await tx.q("select pg_advisory_xact_lock(hashtextextended($1,7))", [
        business,
      ]);
      const job = (
        await tx.q(
          "select * from go_print_private.dispatch_jobs where business_id=$1 and agent_id=$2 and state='pending' and claimed_at is null order by created_at,id for update skip locked limit 1",
          [business, agentId],
        )
      ).rows[0];
      if (!job) return null;
      const book = await this.operationBook(tx, business),
        manifest = job.manifest as {
          printer_id: string;
          queue: string;
          options: OperationLine["options"];
          copies: number;
          page_count: number;
          expires_at: string;
          tray_id?: string;
          device_configuration_hash?: string;
        };
      const printer = book.printers.find(
        (p) =>
          p.id === manifest.printer_id &&
          p.queue === manifest.queue &&
          p.agent_id === agentId,
      );
      const eligible =
        printer &&
        printerCompatible(printer, {
          document_id: job.document_id as string,
          print_option_id: job.document_id as string,
          options: manifest.options,
          copies: manifest.copies,
          page_count: manifest.page_count,
          product_ids: [],
        });
      if (
        !eligible ||
        (manifest.device_configuration_hash &&
          printDigest(printDeviceSettingsJSON(printer)) !==
            manifest.device_configuration_hash) ||
        (manifest.tray_id &&
          selectPrintTray(printer!, manifest.options)?.driver_id !==
            manifest.tray_id) ||
        Date.parse(manifest.expires_at) <= Date.now()
      ) {
        const code = eligible
          ? "DOCUMENT_EXPIRED"
          : "PRINTER_CONFIGURATION_CHANGED";
        await tx.q(
          "update go_print_private.dispatch_jobs set state='error',error_code=$3,updated_at=now() where business_id=$1 and id=$2",
          [business, job.id, code],
        );
        await this.audit(
          tx,
          business,
          job.order_id as string,
          "dispatch_error",
          code,
          job.document_id as string,
          "worker",
        );
        return null;
      }
      const lease = randomBytes(32).toString("base64url");
      await tx.q(
        "update go_print_private.dispatch_jobs set claimed_at=now(),lease_hash=$3,updated_at=now() where business_id=$1 and id=$2",
        [business, job.id, printDigest(lease)],
      );
      return {
        manifest: job.manifest,
        manifest_hash: job.manifest_hash,
        lease_token: lease,
      };
    });
  }
  async jobDocument(
    business: string,
    agentId: string,
    jobId: string,
    token: string | undefined,
    lease: string | undefined,
  ) {
    return this.tx(business, null, async (tx) => {
      const agent = await this.agent(tx, business, agentId, token);
      if(agent.demo_only===true)fail("DEMO_CLIENT_DOCUMENTS_BLOCKED");
      const job = (
        await tx.q(
          "select j.*,d.storage_key,d.status,d.sha256,d.expires_at from go_print_private.dispatch_jobs j join public.print_documents d on d.id=j.document_id and d.business_id=j.business_id where j.business_id=$1 and j.agent_id=$2 and j.id=$3",
          [business, agentId, jobId],
        )
      ).rows[0];
      if (
        !job ||
        !lease ||
        printDigest(lease) !== job.lease_hash ||
        job.state !== "pending" ||
        new Date(job.expires_at as Date) <= tx.now
      )
        fail("PRINT_ACCESS_DENIED");
      const manifest = job.manifest as { authorization: string;sha256:string;expires_at:string;artifact?:{id:string;source_sha256:string};size_bytes:number };
      if(Date.parse(manifest.expires_at)<=tx.now.getTime()||!job.claimed_at||tx.now.getTime()-(job.claimed_at as Date).getTime()>300000)fail("DOCUMENT_AUTHORIZATION_EXPIRED");
      if (manifest.authorization === "simulation_fixture") {
        if (
          !this.fixturePolicy ||
          agent.mode !== "simulated" ||
          !this.fixturePolicy.documents.has(job.sha256 as string)
        )
          fail("FIXTURE_SIMULATION_ONLY");
      } else {
        if(!(await tx.q("select go_print_private.receiving_enabled($1) as enabled",[business])).rows[0]?.enabled)fail("PRINT_ACCESS_DENIED");
        if(job.status!=="validated")fail("DOCUMENT_NOT_VALIDATED");
        const normalized=await this.deliveryArtifact(tx,business,job.order_id as string,{id:job.document_id as string,sha256:job.sha256,storage_key:job.storage_key});
        if(!manifest.artifact||manifest.artifact.id!==normalized.id||manifest.artifact.source_sha256!==job.sha256||manifest.sha256!==normalized.sha256||manifest.size_bytes!==normalized.size_bytes)fail("DOCUMENT_SOURCE_CHANGED");
        return {storage_key:normalized.key,sha256:normalized.sha256,size_bytes:normalized.size_bytes,source_key:job.storage_key as string,source_sha256:job.sha256 as string,document_id:job.document_id as string,order_id:job.order_id as string};
      }
      return {
        storage_key: job.storage_key as string,
        sha256: job.sha256 as string,
        source_key:undefined,source_sha256:undefined,size_bytes:undefined,document_id:job.document_id as string,order_id:job.order_id as string,
      };
    });
  }
  async reportJob(
    business: string,
    agentId: string,
    token: string | undefined,
    input: unknown,
  ) {
    const report = reportJobSchema.parse(input);
    return this.tx(business, null, async (tx) => {
      await this.agent(tx, business, agentId, token);
      const job = (
        await tx.q(
          "select * from go_print_private.dispatch_jobs where business_id=$1 and agent_id=$2 and id=$3 for update",
          [business, agentId, report.job_id],
        )
      ).rows[0];
      if (!job || printDigest(report.lease_token) !== job.lease_hash)
        fail("PRINT_ACCESS_DENIED");
      if (!validJobTransition(job.state as JobStatus, report.state))
        fail("INVALID_JOB_TRANSITION");
      if (report.state === job.state) return { state: job.state };
      if (
        ["enqueued", "processing", "completed"].includes(report.state) &&
        !report.spool_id
      )
        fail("SPOOL_RECEIPT_REQUIRED");
      await tx.q(
        "update go_print_private.dispatch_jobs set state=$3,spool_id=$4,error_code=$5,acknowledged_at=case when $3='enqueued' then now() else acknowledged_at end,updated_at=now() where business_id=$1 and id=$2",
        [business, report.job_id, report.state, report.spool_id, report.code],
      );
      await this.audit(
        tx,
        business,
        job.order_id as string,
        "dispatch_" + report.state,
        report.code ?? "OK",
        job.document_id as string,
        "worker",
      );
      return { state: report.state };
    });
  }
  protected override cleanupPredicate() {
    return "and not exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=f.business_id and j.document_id=f.document_id and j.state not in ('completed','error'))";
  }
  async abandonImmediate(
    business: string,
    orderId: string,
    access: PrintAccess,
  ) {
    return this.tx(business, access.identity, async (tx) => {
      const { raw } = await this.row(tx, business, orderId, true);
      await this.authorize(tx, raw, access, "control");
      await tx.q(
        "update go_print_private.immediate_orders set state='abandoned',expires_at=now() where business_id=$1 and order_id=$2 and state='draft'",
        [business, orderId],
      );
      return { abandoned: true };
    });
  }
  async sweepTemporary(business: string) {
    return this.tx(business, null, async (tx) => {
      await tx.q(
        "update go_print_private.dispatch_jobs set state='uncertain',error_code='AGENT_ACKNOWLEDGEMENT_MISSING',updated_at=now() where business_id=$1 and state='pending' and claimed_at<now()-interval '5 minutes'",
        [business],
      );
      const due = (
        await tx.q(
          `select i.order_id from public.print_orders o join go_print_private.immediate_orders i on i.business_id=o.business_id and i.order_id=o.id left join go_print_private.operation_books b on b.business_id=i.business_id where i.business_id=$1 and
    ((i.state in ('draft','abandoned') and i.expires_at<=now()) or (b.retention_minutes is not null and exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=i.business_id and j.order_id=i.order_id)
    and not exists(select 1 from go_print_private.dispatch_jobs j where j.business_id=i.business_id and j.order_id=i.order_id and (j.state<>'completed' or j.updated_at+make_interval(mins=>b.retention_minutes)>now()))))
    and exists(select 1 from public.print_documents d where d.business_id=i.business_id and d.order_id=i.order_id and d.status<>'deleted')
    and not exists(select 1 from go_print_private.document_receipts r where r.business_id=i.business_id and r.order_id=i.order_id and r.lease_until>now()) for update of o skip locked limit 20`,
          [business],
        )
      ).rows;
      for (const row of due) {
        await this.row(tx, business, row.order_id as string, true);
        // Same lock order as submit/selection: order first, immediate metadata second.
        await tx.q(
          "update go_print_private.immediate_orders set state='abandoned' where business_id=$1 and order_id=$2 and state='draft' and expires_at<=now()",
          [business, row.order_id],
        );
        await tx.q(
          "update public.print_documents set status='deleted' where business_id=$1 and order_id=$2 and status<>'deleted'",
          [business, row.order_id],
        );
        await tx.q(
          "update go_print_private.file_objects set status='delete_pending' where business_id=$1 and order_id=$2 and status<>'deleted'",
          [business, row.order_id],
        );
        await this.audit(
          tx,
          business,
          row.order_id as string,
          "temporary_retention_elapsed",
          "OK",
          null,
          "worker",
        );
      }
      return { due: due.length };
    });
  }
}
