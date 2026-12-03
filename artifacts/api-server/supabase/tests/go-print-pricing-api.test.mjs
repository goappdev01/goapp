import { test } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import express from "express";
import { localPrintPostgres } from "../../tests/helpers/go-print-native.mjs";
import { testPdf } from "../../tests/helpers/go-print-files.mjs";
import * as f from "../../tests/helpers/go-print-fixture.mjs";

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const id = (number) =>
  `${number.toString(16).padStart(8, "0")}-bbbb-4bbb-8bbb-bbbbbbbbbbbb`;
const basicOptions = {
  paper_size: "A4",
  paper_type: "SYNTHETIC TEST PAPER",
  color_mode: "black_white",
  sides: "single",
};
// Fictional prices ONLY for isolated tests. Never seed a production catalogue.
const tariff = (extra = {}) => ({
  id: id(1),
  ...basicOptions,
  billing_unit: "printed_side",
  unit_price_minor: 7,
  active: true,
  ...extra,
});
const defaultTariffs = () => [
  tariff(),
  tariff({
    id: id(2),
    sides: "double",
    billing_unit: "physical_sheet",
    unit_price_minor: 11,
  }),
  tariff({
    id: id(3),
    paper_size: "A3",
    color_mode: "color",
    unit_price_minor: 137,
  }),
];

test("GO Print pricing: isolated PostgreSQL, HTTP authorization, server prices and preserved workflows", async (t) => {
  const temporary = await mkdtemp(path.join(tmpdir(), "go-print-pricing-api-"));
  const local = await localPrintPostgres(root),
    pool = local.pool,
    servers = [];
  t.after(async () => {
    for (const server of servers) {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    }
    await local.stop();
    await rm(temporary, { recursive: true, force: true });
  });
  t.diagnostic(local.version);
  await build({
    entryPoints: [
      path.join(root, "artifacts/api-server/src/go-print/index.ts"),
    ],
    outfile: path.join(temporary, "router.mjs"),
    bundle: true,
    platform: "node",
    format: "esm",
    external: ["@replit/connectors-sdk"],
    alias: {
      "@workspace/api-zod/go-print": path.join(
        root,
        "lib/api-zod/src/go-print/index.ts",
      ),
      "@workspace/db/go-print": path.join(root, "lib/db/src/go-print.ts"),
    },
    banner: {
      js: "import {createRequire} from 'node:module';const require=createRequire(import.meta.url);",
    },
  });
  const { createPrintRouter, PrintPricingStore } = await import(
    pathToFileURL(path.join(temporary, "router.mjs"))
  );
  const store = new PrintPricingStore(pool),
    objects = new Map();
  const storage = {
    async put(key, bytes) {
      objects.set(key, Buffer.from(bytes));
    },
    async get(key) {
      if (!objects.has(key)) throw new Error("Missing fictional test document");
      return Buffer.from(objects.get(key));
    },
    async delete(key) {
      objects.delete(key);
    },
  };
  const resolveIdentity = async (authorization) => {
    if (!authorization) return null;
    const identity = {
      "Bearer test-owner": { id: f.ids.owner, anonymous: false },
      "Bearer test-other-owner": { id: f.ids.otherCustomer, anonymous: false },
      "Bearer test-customer": { id: f.ids.customer, anonymous: false },
      "Bearer test-anonymous-owner": { id: f.ids.owner, anonymous: true },
    }[authorization];
    if (!identity)
      throw Object.assign(new Error("Denied"), { code: "PRINT_AUTH_REQUIRED" });
    return identity;
  };
  const unavailable = {
    name: "unavailable",
    async analyze() {
      return {
        verdict: "unavailable",
        reason: "RELIABLE_ANALYZER_NOT_CONFIGURED",
      };
    },
  };
  const fixtureBytes = testPdf(),
    fixtureHash = createHash("sha256").update(fixtureBytes).digest("hex");
  // This TEST-ONLY double recognizes a single synthetic one-page PDF by hash.
  // It is not a security scanner and is never installed in the demo or runtime.
  const fixtureAnalyzer = {
    name: "TEST_FIXTURE_ONLY",
    async analyze(bytes) {
      const sha256 = createHash("sha256").update(bytes).digest("hex");
      if (sha256 !== fixtureHash)
        return { verdict: "unavailable", reason: "UNKNOWN_TEST_FIXTURE" };
      return { verdict: "validated", sha256, page_count: 1 };
    },
  };
  async function serve(analyzer = unavailable) {
    const app = express();
    app.use(express.json({ limit: "256kb" }));
    app.use(
      "/api/go-print",
      createPrintRouter({ store, storage, analyzer, resolveIdentity }),
    );
    const server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    servers.push(server);
    return `http://127.0.0.1:${server.address().port}/api/go-print`;
  }
  const owner = { Authorization: "Bearer test-owner" },
    otherOwner = { Authorization: "Bearer test-other-owner" };
  const identity = { id: f.ids.owner, anonymous: false };
  const access = (order) => ({ "x-go-print-upload-token": order.upload_token });
  const trackingAccess = (order) => ({
    "x-go-print-token": order.tracking_token,
  });
  const businessPath = `/businesses/${f.ids.business}`,
    tariffsPath = `${businessPath}/tariffs`;
  const orderPath = (order) => `${businessPath}/orders/${order.order.id}`;
  async function request(
    base,
    url,
    { method = "GET", json, bytes, headers = {} } = {},
  ) {
    const response = await fetch(base + url, {
      method,
      headers: {
        ...(json ? { "Content-Type": "application/json" } : {}),
        ...headers,
      },
      body: json ? JSON.stringify(json) : bytes,
    });
    const text = await response.text();
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
    return { status: response.status, body };
  }
  const expectStatus = (response, status) =>
    assert.equal(response.status, status, JSON.stringify(response.body));
  const legacyOrder = (
    settings = [{ print_option_id: f.ids.option, copies: 1 }],
  ) => ({
    ...f.request,
    copies: settings[0].copies,
    print_option_id: settings[0].print_option_id,
    requested_deadline_at: new Date(Date.now() + 3 * 3600000).toISOString(),
    documents: settings.map((_, index) => ({
      original_name: `fictional-${index + 1}.pdf`,
      mime_type: "application/pdf",
      size_bytes: fixtureBytes.length,
    })),
  });
  const pricedPayload = (mode = "automatic", settings) => {
    const document_settings = settings ?? [
      { print_option_id: f.ids.option, copies: 1 },
    ];
    return { mode, order: legacyOrder(document_settings), document_settings };
  };
  const direct = (mode = "automatic", settings) =>
    store.createPriced(f.ids.business, pricedPayload(mode, settings), null);
  let base, verifiedBase;
  async function saveTariffs(items = defaultTariffs()) {
    const current = await request(base, tariffsPath, { headers: owner });
    expectStatus(current, 200);
    const saved = await request(base, tariffsPath, {
      method: "PUT",
      headers: owner,
      json: {
        business_id: f.ids.business,
        expected_version: current.body.version,
        currency: "EUR",
        items,
      },
    });
    expectStatus(saved, 200);
    return saved.body;
  }
  async function pricing(order, url = verifiedBase, headers = access(order)) {
    const result = await request(url, `${orderPath(order)}/pricing`, {
      headers,
    });
    expectStatus(result, 200);
    return result.body;
  }
  async function current(order, url = verifiedBase) {
    const result = await request(url, orderPath(order), {
      headers: access(order),
    });
    expectStatus(result, 200);
    order.order = result.body.order;
    return result.body;
  }
  async function upload(order, url = verifiedBase) {
    const results = [];
    for (const document of order.documents)
      results.push(
        await request(url, `${orderPath(order)}/documents/${document.id}`, {
          method: "PUT",
          bytes: fixtureBytes,
          headers: { ...access(order), "Content-Type": "application/pdf" },
        }),
      );
    return results;
  }
  async function confirmation(order, view) {
    await current(order);
    return {
      business_id: f.ids.business,
      order_id: order.order.id,
      expected_version: order.order.version,
      expected_revision: view.revision,
      expected_tariff_version: view.snapshot.tariff_version,
      expected_total_minor: view.snapshot.total_minor,
      calculation_hash: view.calculation_hash,
    };
  }
  async function confirm(
    order,
    view = null,
    extra = {},
    headers = access(order),
  ) {
    const command = await confirmation(order, view ?? (await pricing(order)));
    return request(verifiedBase, `${orderPath(order)}/pricing/confirm`, {
      method: "POST",
      headers,
      json: { ...command, ...extra },
    });
  }
  async function transition(order, status, extra = {}) {
    await current(order);
    const result = await request(
      verifiedBase,
      `${orderPath(order)}/transitions`,
      {
        method: "POST",
        headers: owner,
        json: {
          business_id: f.ids.business,
          order_id: order.order.id,
          expected_version: order.order.version,
          status,
          ...extra,
        },
      },
    );
    if (result.status === 200) order.order = result.body;
    return result;
  }

  await pool.query(
    await readFile(
      new URL("./go-print-bootstrap.sql", import.meta.url),
      "utf8",
    ),
  );
  for (const migration of [
    "20261014224133_go_print_stage1.sql",
    "20261015065239_go_print_stage2.sql",
    "20261015221344_go_print_pricing.sql",
  ])
    await pool.query(
      await readFile(
        new URL(`../migrations/${migration}`, import.meta.url),
        "utf8",
      ),
    );
  await pool.query("insert into auth.users(id) values($1),($2),($3)", [
    f.ids.owner,
    f.ids.customer,
    f.ids.otherCustomer,
  ]);
  await pool.query(
    "insert into public.businesses(id,owner_id,verified) values($1,$2,true),($3,$4,true)",
    [f.ids.business, f.ids.owner, f.ids.otherBusiness, f.ids.otherCustomer],
  );
  await pool.query(
    "insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies) values($1,'pricing-a',true,'Europe/Madrid',30,7,100),($2,'pricing-b',true,'Europe/Madrid',30,7,100)",
    [f.ids.business, f.ids.otherBusiness],
  );
  await pool.query(
    "insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'FICTIONAL A4 TEST',$3,true,'EUR'),($4,$5,'FICTIONAL OTHER TEST',$3,true,'EUR')",
    [f.ids.option, f.ids.business, basicOptions, id(99), f.ids.otherBusiness],
  );
  await pool.query(
    "insert into public.print_capacity_slots(id,business_id,starts_at,ends_at,enabled,max_orders,max_units) values($1,$2,now()+interval '1 hour',now()+interval '2 hours',true,1,7)",
    [f.ids.slot, f.ids.business],
  );
  await pool.query(
    "insert into public.print_drawers(id,business_id,number,enabled) values($1,$2,1,true)",
    [f.ids.drawer, f.ids.business],
  );
  base = await serve();
  verifiedBase = await serve(fixtureAnalyzer);

  await t.test(
    "no tariffs are invented: public empty book cannot contract automatic work",
    async () => {
      const publicBook = await request(base, "/shops/pricing-a/tariffs");
      expectStatus(publicBook, 200);
      assert.equal(publicBook.body.version, 0);
      assert.deepEqual(publicBook.body.items, []);
      const missing = await request(base, `${businessPath}/pricing/orders`, {
        method: "POST",
        json: pricedPayload(),
      });
      expectStatus(missing, 409);
      assert.equal(missing.body.code, "PRINT_TARIFF_MISSING");
      assert.equal(
        (
          await pool.query(
            "select count(*)::int as count from public.print_orders",
          )
        ).rows[0].count,
        0,
      );
    },
  );

  await t.test(
    "tariff management requires a live authorized owner, never guest, customer or anonymous admin",
    async () => {
      const command = {
        business_id: f.ids.business,
        expected_version: 0,
        currency: "EUR",
        items: defaultTariffs(),
      };
      for (const headers of [
        {},
        otherOwner,
        { Authorization: "Bearer test-customer" },
        { Authorization: "Bearer test-anonymous-owner" },
      ]) {
        expectStatus(await request(base, tariffsPath, { headers }), 403);
        expectStatus(
          await request(base, tariffsPath, {
            method: "PUT",
            headers,
            json: command,
          }),
          403,
        );
      }
      await pool.query(
        "update public.businesses set verified=false where id=$1",
        [f.ids.business],
      );
      expectStatus(
        await request(base, tariffsPath, {
          method: "PUT",
          headers: owner,
          json: command,
        }),
        403,
      );
      await pool.query(
        "update public.businesses set verified=true where id=$1",
        [f.ids.business],
      );
      const mismatched = await request(base, tariffsPath, {
        method: "PUT",
        headers: owner,
        json: { ...command, business_id: f.ids.otherBusiness },
      });
      expectStatus(mismatched, 403);
    },
  );

  await t.test(
    "owner saves and reads all configured dimensions while each business remains independent",
    async () => {
      const saved = await saveTariffs();
      assert.equal(saved.version, 1);
      assert.equal(saved.items.length, 3);
      const publicBook = await request(base, "/shops/pricing-a/tariffs");
      expectStatus(publicBook, 200);
      assert.deepEqual(publicBook.body, saved);
      const other = await request(base, "/shops/pricing-b/tariffs");
      expectStatus(other, 200);
      assert.equal(other.body.version, 0);
      const catalog = await request(base, "/shops/pricing-a");
      expectStatus(catalog, 200);
      assert.equal(
        catalog.body.options.some(
          (option) =>
            option.options.paper_size === "A3" &&
            option.options.color_mode === "color",
        ),
        true,
      );
      assert.equal(
        catalog.body.options.some(
          (option) => option.options.sides === "double",
        ),
        true,
      );
      const wrongPaper = await request(base, tariffsPath, {
        method: "PUT",
        headers: owner,
        json: {
          business_id: f.ids.business,
          expected_version: saved.version,
          currency: "EUR",
          items: [tariff({ paper_type: "Never configured" })],
        },
      });
      expectStatus(wrongPaper, 409);
      assert.equal(wrongPaper.body.code, "PRINT_PAPER_TYPE_NOT_CONFIGURED");
    },
  );

  await t.test(
    "concurrent tariff edits use compare-and-swap and commit exactly one revision",
    async () => {
      const current = await request(base, tariffsPath, { headers: owner });
      expectStatus(current, 200);
      const command = {
        business_id: f.ids.business,
        expected_version: current.body.version,
        currency: "EUR",
        items: defaultTariffs(),
      };
      const edits = await Promise.all([
        request(base, tariffsPath, {
          method: "PUT",
          headers: owner,
          json: command,
        }),
        request(base, tariffsPath, {
          method: "PUT",
          headers: owner,
          json: command,
        }),
      ]);
      assert.deepEqual(
        edits.map((result) => result.status).sort(),
        [200, 409],
        JSON.stringify(edits),
      );
      assert.equal(
        edits.find((result) => result.status === 409).body.code,
        "PRINT_TARIFF_CHANGED",
      );
      const result = await request(base, tariffsPath, { headers: owner });
      assert.equal(result.body.version, current.body.version + 1);
    },
  );

  await t.test(
    "tariff RLS excludes another business without relying on a WHERE clause",
    async () => {
      const client = await pool.connect();
      try {
        await client.query("begin");
        await client.query("set local role go_print_backend");
        await client.query(
          "select set_config('go_print.business_id',$1,true)",
          [f.ids.otherBusiness],
        );
        assert.equal(
          (await client.query("select * from public.print_tariff_books")).rows
            .length,
          0,
        );
      } finally {
        await client.query("rollback");
        client.release();
      }
      for (const role of ["anon", "authenticated", "service_role"]) {
        const connection = await pool.connect();
        try {
          await connection.query("begin");
          await connection.query(`set local role ${role}`);
          await assert.rejects(
            connection.query("select * from public.print_tariff_books"),
            (error) => error.code === "42501",
          );
        } finally {
          await connection.query("rollback");
          connection.release();
        }
      }
    },
  );

  await t.test(
    "inactive and removed combinations cannot be contracted at a valid automatic price",
    async () => {
      await saveTariffs(
        defaultTariffs().map((item) => ({ ...item, active: false })),
      );
      const inactive = await request(base, `${businessPath}/pricing/orders`, {
        method: "POST",
        json: pricedPayload(),
      });
      expectStatus(inactive, 409);
      assert.equal(inactive.body.code, "PRINT_TARIFF_MISSING");
      await saveTariffs([]);
      const missing = await request(base, `${businessPath}/pricing/orders`, {
        method: "POST",
        json: pricedPayload(),
      });
      expectStatus(missing, 409);
      assert.equal(missing.body.code, "PRINT_TARIFF_MISSING");
      await saveTariffs();
    },
  );

  await t.test(
    "automatic HTTP creation rejects browser amounts, pages and inconsistent document defaults",
    async () => {
      for (const change of [
        (payload) => ({ ...payload, price_minor: 0 }),
        (payload) => ({
          ...payload,
          order: {
            ...payload.order,
            documents: [{ ...payload.order.documents[0], page_count: 1 }],
          },
        }),
        (payload) => ({
          ...payload,
          document_settings: [{ print_option_id: f.ids.option, copies: 2 }],
        }),
      ])
        expectStatus(
          await request(base, `${businessPath}/pricing/orders`, {
            method: "POST",
            json: change(pricedPayload()),
          }),
          400,
        );
    },
  );

  await t.test(
    "normal drafts stay pending in quarantine with no closed-price confirmation, opening or printing",
    async () => {
      const result = await request(base, `${businessPath}/pricing/orders`, {
        method: "POST",
        json: pricedPayload(),
      });
      expectStatus(result, 201);
      const order = result.body;
      const before = await pricing(order, base);
      assert.equal(before.state, "pending_security");
      assert.equal(before.can_confirm, false);
      const queue = await request(base, `${businessPath}/queue`, {
        headers: owner,
      });
      expectStatus(queue, 200);
      assert.equal(
        queue.body.find((row) => row.id === order.order.id).pricing_mode,
        "automatic",
      );
      assert.equal(before.snapshot, null);
      for (const receipt of await upload(order, base)) {
        expectStatus(receipt, 202);
        assert.equal(receipt.body.status, "quarantined");
      }
      const after = await pricing(order, base);
      assert.equal(after.state, "pending_security");
      assert.equal(after.snapshot, null);
      const persisted = (
        await pool.query(
          "select page_count,status from public.print_documents where order_id=$1",
          [order.order.id],
        )
      ).rows[0];
      assert.equal(persisted.page_count, null);
      assert.equal(persisted.status, "quarantined");
      await current(order);
      const denied = await request(
        base,
        `${orderPath(order)}/pricing/confirm`,
        {
          method: "POST",
          headers: access(order),
          json: {
            business_id: f.ids.business,
            order_id: order.order.id,
            expected_version: order.order.version,
            expected_revision: after.revision,
            expected_tariff_version: (
              await request(base, "/shops/pricing-a/tariffs")
            ).body.version,
            expected_total_minor: 7,
            calculation_hash: "0".repeat(64),
          },
        },
      );
      expectStatus(denied, 423);
      assert.equal(denied.body.code, "DOCUMENT_NOT_VALIDATED");
      expectStatus(
        await request(
          base,
          `${orderPath(order)}/documents/${order.documents[0].id}/download`,
          { headers: access(order) },
        ),
        423,
      );
      assert.equal((await current(order)).order.price_minor, null);
    },
  );

  await t.test(
    "only the order capability or authorized business can view pricing; read-only tracking cannot confirm",
    async () => {
      const order = await direct();
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      for (const headers of [
        {},
        otherOwner,
        { "x-go-print-upload-token": "x".repeat(43) },
      ])
        expectStatus(
          await request(base, `${orderPath(order)}/pricing`, { headers }),
          404,
        );
      assert.equal(
        (await pricing(order, base, trackingAccess(order))).state,
        "ready",
      );
      assert.equal((await pricing(order, base, owner)).state, "ready");
      const view = await pricing(order),
        command = await confirmation(order, view);
      for (const headers of [trackingAccess(order), owner, otherOwner])
        expectStatus(
          await request(verifiedBase, `${orderPath(order)}/pricing/confirm`, {
            method: "POST",
            headers,
            json: command,
          }),
          404,
        );
      expectStatus(
        await request(
          base,
          `/businesses/${f.ids.otherBusiness}/orders/${order.order.id}/pricing`,
          { headers: access(order) },
        ),
        404,
      );
    },
  );

  await t.test(
    "verified fixture metadata produces a real server breakdown before confirmation and rejects a tampered price/hash",
    async () => {
      const order = await direct("automatic", [
        { print_option_id: f.ids.option, copies: 17 },
      ]);
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      const view = await pricing(order);
      assert.equal(view.state, "ready");
      assert.equal(view.can_confirm, true);
      assert.equal(view.snapshot.total_minor, 119);
      assert.equal(view.snapshot.lines[0].page_count, 1);
      assert.equal(view.snapshot.lines[0].copies, 17);
      assert.equal(view.snapshot.total_printed_sides, 17);
      assert.equal(view.snapshot.total_physical_sheets, 17);
      assert.equal((await current(order)).order.price_minor, null);
      const wrongPrice = await confirm(order, view, {
        expected_total_minor: 0,
      });
      expectStatus(wrongPrice, 409);
      assert.equal(wrongPrice.body.code, "PRINT_PRICE_CHANGED");
      const wrongHash = await confirm(order, view, {
        calculation_hash: "0".repeat(64),
      });
      expectStatus(wrongHash, 409);
      assert.equal(wrongHash.body.code, "PRINT_PRICE_CHANGED");
      assert.equal(
        (await current(order)).order.quote_status,
        "requires_confirmation",
      );
    },
  );

  await t.test(
    "a tariff removed while a verified draft is open blocks calculation and preserves its selected quantities",
    async () => {
      const order = await direct("automatic", [
        { print_option_id: f.ids.option, copies: 17 },
      ]);
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      const before = await pricing(order);
      assert.equal(before.state, "ready");
      await saveTariffs([]);
      const pending = await pricing(order);
      assert.equal(pending.state, "pending_tariff");
      assert.equal(pending.snapshot, null);
      assert.equal(pending.lines[0].copies, 17);
      assert.equal(pending.revision, before.revision);
      assert.equal((await current(order)).order.price_minor, null);
      await saveTariffs();
      assert.equal((await pricing(order)).snapshot.total_minor, 119);
    },
  );

  await t.test(
    "changing a tariff revision requires a fresh explicit price confirmation even when the amount is unchanged",
    async () => {
      const order = await direct();
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      const first = await pricing(order);
      const command = await confirmation(order, first);
      await saveTariffs();
      const stale = await request(
        verifiedBase,
        `${orderPath(order)}/pricing/confirm`,
        { method: "POST", headers: access(order), json: command },
      );
      expectStatus(stale, 409);
      assert.equal(stale.body.code, "PRINT_TARIFF_CHANGED");
      const fresh = await pricing(order);
      assert.equal(fresh.snapshot.total_minor, first.snapshot.total_minor);
      assert.equal(
        fresh.snapshot.tariff_version,
        first.snapshot.tariff_version + 1,
      );
      assert.notEqual(fresh.calculation_hash, first.calculation_hash);
      expectStatus(await confirm(order, fresh), 200);
    },
  );

  await t.test(
    "document selection is persisted, versioned, tenant-scoped and never accepts a browser page count",
    async () => {
      const order = await direct();
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      const view = await pricing(order);
      await current(order);
      const command = {
        business_id: f.ids.business,
        order_id: order.order.id,
        expected_version: order.order.version,
        expected_revision: view.revision,
        lines: [
          {
            document_id: order.documents[0].id,
            print_option_id: f.ids.option,
            copies: 100,
          },
        ],
      };
      expectStatus(
        await request(base, `${orderPath(order)}/pricing/selection`, {
          method: "PUT",
          headers: trackingAccess(order),
          json: command,
        }),
        404,
      );
      expectStatus(
        await request(base, `${orderPath(order)}/pricing/selection`, {
          method: "PUT",
          headers: access(order),
          json: { ...command, lines: [{ ...command.lines[0], page_count: 1 }] },
        }),
        400,
      );
      expectStatus(
        await request(base, `${orderPath(order)}/pricing/selection`, {
          method: "PUT",
          headers: access(order),
          json: {
            ...command,
            lines: [{ ...command.lines[0], print_option_id: id(99) }],
          },
        }),
        409,
      );
      const changes = await Promise.all([
        request(base, `${orderPath(order)}/pricing/selection`, {
          method: "PUT",
          headers: access(order),
          json: command,
        }),
        request(base, `${orderPath(order)}/pricing/selection`, {
          method: "PUT",
          headers: access(order),
          json: command,
        }),
      ]);
      assert.deepEqual(
        changes.map((result) => result.status).sort(),
        [200, 409],
        JSON.stringify(changes),
      );
      const changed = await pricing(order);
      assert.equal(changed.revision, view.revision + 1);
      assert.equal(changed.snapshot.total_minor, 700);
      assert.equal(changed.lines[0].copies, 100);
      assert.equal(
        (await current(order)).order.version > command.expected_version,
        true,
      );
    },
  );

  await t.test(
    "an elapsed requested deadline prevents initial automatic price confirmation and leaves the draft unaccepted",
    async () => {
      await pool.query(
        "update public.print_shops set min_lead_minutes=0 where business_id=$1",
        [f.ids.business],
      );
      try {
        const payload = pricedPayload();
        payload.order.requested_deadline_at = new Date(
          Date.now() + 1500,
        ).toISOString();
        const order = await store.createPriced(f.ids.business, payload, null);
        for (const receipt of await upload(order)) expectStatus(receipt, 200);
        const view = await pricing(order);
        assert.equal(view.state, "ready");
        const command = await confirmation(order, view);
        await new Promise((resolve) =>
          setTimeout(
            resolve,
            Math.max(
              0,
              Date.parse(payload.order.requested_deadline_at) - Date.now(),
            ) + 30,
          ),
        );
        const expired = await request(
          verifiedBase,
          `${orderPath(order)}/pricing/confirm`,
          {
            method: "POST",
            headers: access(order),
            json: command,
          },
        );
        expectStatus(expired, 409);
        assert.equal(expired.body.code, "QUOTE_EXPIRED");
        const saved = await current(order);
        assert.equal(saved.order.price_minor, null);
        assert.equal(saved.order.quote_status, "requires_confirmation");
        const persisted = (
          await pool.query(
            "select accepted_snapshot,accepted_hash,accepted_at from go_print_private.order_pricing where order_id=$1",
            [order.order.id],
          )
        ).rows[0];
        assert.deepEqual(persisted, {
          accepted_snapshot: null,
          accepted_hash: null,
          accepted_at: null,
        });
        assert.equal(
          (
            await pool.query(
              "select count(*)::int as count from go_print_private.operations where order_id=$1 and operation='automatic_price_confirmed'",
              [order.order.id],
            )
          ).rows[0].count,
          0,
        );
      } finally {
        await pool.query(
          "update public.print_shops set min_lead_minutes=30 where business_id=$1",
          [f.ids.business],
        );
      }
    },
  );

  await t.test(
    "confirmation commits once, persists immutable server terms and never confirms pickup capacity automatically",
    async () => {
      const order = await direct();
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      const view = await pricing(order),
        command = await confirmation(order, view);
      const responses = await Promise.all([
        request(verifiedBase, `${orderPath(order)}/pricing/confirm`, {
          method: "POST",
          headers: access(order),
          json: command,
        }),
        request(verifiedBase, `${orderPath(order)}/pricing/confirm`, {
          method: "POST",
          headers: access(order),
          json: command,
        }),
      ]);
      for (const response of responses) {
        expectStatus(response, 200);
        assert.equal(response.body.state, "confirmed");
      }
      assert.deepEqual(responses[0].body.snapshot, view.snapshot);
      const saved = await current(order);
      assert.equal(saved.order.price_minor, 7);
      assert.equal(saved.order.quote_status, "agreed");
      assert.equal(saved.order.confirmed_deadline_at, null);
      assert.equal(saved.order.status, "recibido");
      const row = (
        await pool.query(
          "select auto_price_confirmed,capacity_slot_id,reserved_units from public.print_orders where id=$1",
          [order.order.id],
        )
      ).rows[0];
      assert.deepEqual(row, {
        auto_price_confirmed: true,
        capacity_slot_id: null,
        reserved_units: 0,
      });
      assert.equal(
        (
          await pool.query(
            "select count(*)::int as count from go_print_private.operations where order_id=$1 and operation='automatic_price_confirmed'",
            [order.order.id],
          )
        ).rows[0].count,
        1,
      );
      await saveTariffs(
        defaultTariffs().map((item) => ({
          ...item,
          unit_price_minor: item.unit_price_minor + 50,
        })),
      );
      assert.deepEqual((await pricing(order)).snapshot, view.snapshot);
      assert.equal((await current(order)).order.price_minor, 7);
      const wrong = await request(base, `${orderPath(order)}/pricing/confirm`, {
        method: "POST",
        headers: access(order),
        json: { ...command, expected_total_minor: 0 },
      });
      expectStatus(wrong, 409);
      assert.equal(wrong.body.code, "PRINT_PRICE_ALREADY_CONFIRMED");
      await assert.rejects(
        pool.query(
          "update go_print_private.order_pricing set accepted_snapshot=jsonb_set(accepted_snapshot,'{total_minor}','0') where order_id=$1",
          [order.order.id],
        ),
        (error) => error.code === "23514",
      );
      await saveTariffs();
    },
  );

  await t.test(
    "normal jobs cannot receive manual quotes while the existing special-offer and approval workflow stays available",
    async () => {
      const normal = await direct();
      expectStatus(await transition(normal, "pendiente_revision"), 200);
      const quoteCommand = (order) => ({
        business_id: f.ids.business,
        order_id: order.order.id,
        expected_version: order.order.version,
        price_minor: 321,
        currency: "EUR",
        proposed_deadline_at: null,
      });
      const denied = await request(base, `${orderPath(normal)}/quote`, {
        method: "POST",
        headers: owner,
        json: quoteCommand(normal),
      });
      expectStatus(denied, 409);
      assert.equal(denied.body.code, "AUTOMATIC_PRICE_REQUIRED");
      const special = await direct("special");
      assert.equal((await pricing(special)).state, "special");
      for (const receipt of await upload(special)) expectStatus(receipt, 200);
      expectStatus(await transition(special, "pendiente_revision"), 200);
      const quote = await request(base, `${orderPath(special)}/quote`, {
        method: "POST",
        headers: owner,
        json: quoteCommand(special),
      });
      expectStatus(quote, 200);
      special.order = quote.body;
      const approval = await request(base, `${orderPath(special)}/approve`, {
        method: "POST",
        headers: access(special),
        json: {
          business_id: f.ids.business,
          order_id: special.order.id,
          expected_version: special.order.version,
        },
      });
      expectStatus(approval, 200);
      assert.equal(approval.body.price_minor, 321);
      assert.equal(approval.body.quote_status, "agreed");
      assert.equal((await pricing(special)).state, "special");
    },
  );

  await t.test(
    "multiple document quantities drive both automatic prices and the existing production, capacity and drawer rules",
    async () => {
      const catalog = await request(base, "/shops/pricing-a");
      expectStatus(catalog, 200);
      const double = catalog.body.options.find(
        (option) => option.options.sides === "double",
      );
      assert.ok(double);
      const order = await direct("automatic", [
        { print_option_id: f.ids.option, copies: 2 },
        { print_option_id: double.id, copies: 5 },
      ]);
      for (const receipt of await upload(order)) expectStatus(receipt, 200);
      const view = await pricing(order);
      assert.equal(view.snapshot.total_printed_sides, 7);
      assert.equal(view.snapshot.total_physical_sheets, 7);
      assert.equal(view.snapshot.total_minor, 2 * 7 + 5 * 11);
      expectStatus(await confirm(order, view), 200);
      expectStatus(await transition(order, "pendiente_revision"), 200);
      expectStatus(
        await transition(order, "aceptado", {
          capacity_slot_id: f.ids.slot,
          confirmed_deadline_at: order.order.requested_deadline_at,
        }),
        200,
      );
      assert.equal(order.order.reserved_units, 7);
      assert.equal(
        order.order.confirmed_deadline_at,
        order.order.requested_deadline_at,
      );
      assert.deepEqual(
        (
          await pool.query(
            "select reserved_orders,reserved_units from public.print_capacity_slots where id=$1",
            [f.ids.slot],
          )
        ).rows[0],
        { reserved_orders: 1, reserved_units: 7 },
      );
      expectStatus(await transition(order, "en_produccion"), 200);
      expectStatus(
        await transition(order, "preparado", { drawer_id: f.ids.drawer }),
        200,
      );
      assert.deepEqual(
        (
          await pool.query(
            "select reserved_orders,reserved_units from public.print_capacity_slots where id=$1",
            [f.ids.slot],
          )
        ).rows[0],
        { reserved_orders: 0, reserved_units: 0 },
      );
      const lookup = await request(base, `${businessPath}/pickup/lookup`, {
        method: "POST",
        headers: owner,
        json: { code: order.pickup_code },
      });
      expectStatus(lookup, 200);
      assert.equal(lookup.body.drawer_number, 1);
      expectStatus(await transition(order, "entregado"), 200);
      assert.equal((await pricing(order)).state, "confirmed");
    },
  );

  await t.test(
    "operation audit records no private tokens, pickup codes, original names or document bytes",
    async () => {
      const order = await direct();
      const audit = JSON.stringify(
        (await pool.query("select * from go_print_private.operations")).rows,
      );
      for (const privateValue of [
        order.tracking_token,
        order.upload_token,
        order.pickup_code,
        "fictional-1.pdf",
        "%PDF-",
      ])
        assert.equal(audit.includes(privateValue), false);
    },
  );

  await t.test(
    "another business can save a distinct tariff without changing the first business's configured prices",
    async () => {
      const second = await request(
        base,
        `/businesses/${f.ids.otherBusiness}/tariffs`,
        {
          method: "PUT",
          headers: otherOwner,
          json: {
            business_id: f.ids.otherBusiness,
            expected_version: 0,
            currency: "EUR",
            items: [tariff({ unit_price_minor: 91 })],
          },
        },
      );
      expectStatus(second, 200);
      assert.equal(second.body.version, 1);
      const first = await request(base, "/shops/pricing-a/tariffs"),
        other = await request(base, "/shops/pricing-b/tariffs");
      expectStatus(first, 200);
      expectStatus(other, 200);
      assert.equal(first.body.items[0].unit_price_minor, 7);
      assert.equal(other.body.items[0].unit_price_minor, 91);
      expectStatus(
        await request(base, `/businesses/${f.ids.otherBusiness}/tariffs`, {
          headers: owner,
        }),
        403,
      );
    },
  );
});
