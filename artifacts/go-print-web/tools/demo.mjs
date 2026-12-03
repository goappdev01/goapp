// Local demonstration only. This module is never imported by the production API or web bundle.
import { build } from "esbuild";
import express from "express";
import { readFile, writeFile, rm, mkdtemp } from "node:fs/promises";
import { existsSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { localPrintPostgres } from "../../api-server/tests/helpers/go-print-native.mjs";
import { testPdf } from "../../api-server/tests/helpers/go-print-files.mjs";
const root = fileURLToPath(new URL("../../../", import.meta.url));
const statePath = path.join(root, ".cache/go-print-demo.json");
export async function createLocalDemo() {
  const local = await localPrintPostgres(root),
    pool = local.pool;
  const dir = await mkdtemp(path.join(root, ".cache/go-print-web-"));
  try {
    await build({
      entryPoints: [
        path.join(root, "artifacts/api-server/src/go-print/index.ts"),
      ],
      outfile: path.join(dir, "runtime.mjs"),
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
    const {
      PrintPricingStore,
      createPrintRouter,
      unavailablePrintAnalyzer,
      calculatePrintPrice,
    } = await import(pathToFileURL(path.join(dir, "runtime.mjs")));
    for (const file of [
      "tests/go-print-bootstrap.sql",
      "migrations/20261014224133_go_print_stage1.sql",
      "migrations/20261015065239_go_print_stage2.sql",
      "migrations/20261015221344_go_print_pricing.sql",
      "migrations/20261018182410_go_print_qr_access.sql",
    ])
      await pool.query(
        await readFile(
          path.join(root, "artifacts/api-server/supabase", file),
          "utf8",
        ),
      );
    const business = "11111111-1111-4111-8111-111111111111",
      owner = "33333333-3333-4333-8333-333333333333",
      option = "77777777-7777-4777-8777-777777777777";
    await pool.query("insert into auth.users(id) values($1)", [owner]);
    await pool.query(
      "insert into public.businesses(id,owner_id,verified) values($1,$2,true)",
      [business, owner],
    );
    await pool.query(
      "insert into public.print_shops(business_id,slug,enabled,timezone,min_lead_minutes,max_advance_days,max_copies,retention_days) values($1,'demo-gregorio',true,'Europe/Madrid',30,7,100,7)",
      [business],
    );
    const options = {
      paper_size: "A4",
      paper_type: "Papel estándar · DEMO",
      color_mode: "black_white",
      sides: "single",
    };
    await pool.query(
      "insert into public.print_options(id,business_id,label,options,active,currency) values($1,$2,'A4 · Blanco y negro · DEMO',$3,true,'EUR')",
      [option, business, options],
    );
    await pool.query(
      "insert into public.print_capacity_slots(business_id,starts_at,ends_at,enabled,max_orders,max_units) values($1,now()+interval '1 hour',now()+interval '2 hours',true,5,1000)",
      [business],
    );
    await pool.query(
      "insert into public.print_drawers(business_id,number,enabled) values($1,1,true),($1,2,true),($1,3,true)",
      [business],
    );
    const store = new PrintPricingStore(pool),
      objects = new Map();
    let storedBytes = 0;
    const storage = {
      async put(key, bytes) {
        if (storedBytes + bytes.length > 100 * 1048576)
          throw new Error("Local demo storage full");
        objects.set(key, Buffer.from(bytes));
        storedBytes += bytes.length;
      },
      async get(key) {
        if (!objects.has(key)) throw new Error("Missing object");
        return Buffer.from(objects.get(key));
      },
      async delete(key) {
        storedBytes -= objects.get(key)?.length ?? 0;
        objects.delete(key);
      },
    };
    const token = randomBytes(32).toString("base64url");
    const resolveIdentity = async (authorization) => {
      if (!authorization) return null;
      if (authorization !== `Bearer ${token}`)
        throw new Error("Invalid local session");
      return { id: owner, anonymous: false };
    };
    const app = express();
    app.disable("x-powered-by");
    app.use((req, res, next) => {
      // Reject network hosts and cross-origin mutations even in the isolated demo.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? ""))
        return res.sendStatus(403);
      const origin = req.headers.origin;
      if (origin && origin !== `http://${req.headers.host}`)
        return res.sendStatus(403);
      // Explicit same-origin framing ONLY for this loopback demo's responsive review.
      const reviewFrame =
        req.query.go_demo_frame === "1" &&
        /^\/imprimir\/demo-gregorio(?:\/panel)?$/.test(req.path);
      res.setHeader("Referrer-Policy", "no-referrer");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", reviewFrame ? "SAMEORIGIN" : "DENY");
      res.setHeader("Cache-Control", "no-store");
      res.setHeader(
        "Content-Security-Policy",
        `default-src 'self'; img-src 'self' data:; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors ${reviewFrame ? "'self'" : "'none'"}; form-action 'self'`,
      );
      next();
    });
    app.use(express.json({ limit: "128kb" }));
    // A separate mathematical fixture: no file, analyzer verdict or order is
    // created here. Prices always come from this local business's saved book.
    app.get("/__demo/pricing", async (req, res) => {
      try {
        const escape = (value) =>
          String(value).replace(
            /[&<>"']/g,
            (char) =>
              ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;",
              })[char],
          );
        const book = await store.publicTariffs("demo-gregorio"),
          catalog = await store.catalog("demo-gregorio");
        const offered = catalog.options.filter((option) =>
          book.items.some(
            (item) =>
              item.paper_size === option.options.paper_size &&
              item.paper_type === option.options.paper_type &&
              item.color_mode === option.options.color_mode &&
              item.sides === option.options.sides,
          ),
        );
        const selected =
          offered.find((option) => option.id === req.query.option) ??
          offered[0];
        const copies = Number(req.query.copies ?? 1);
        if (!Number.isInteger(copies) || copies < 1 || copies > 100)
          return res.status(400).send("Copies must be 1..100");
        // Synthetic metadata only, explicitly unrelated to uploaded documents.
        const snapshot = selected
          ? calculatePrintPrice({
              business_id: business,
              tariff_book: book,
              lines: [
                {
                  document_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
                  print_option_id: selected.id,
                  options: selected.options,
                  page_count: 3,
                  copies,
                },
                {
                  document_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
                  print_option_id: selected.id,
                  options: selected.options,
                  page_count: 5,
                  copies: 2,
                },
              ],
            })
          : null;
        res
          .type("html")
          .send(
            `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GO Imprimir · cálculo ficticio</title><link rel="stylesheet" href="/__demo/review.css"></head><body><header><strong>Motor de tarifas · ejemplo ficticio</strong><a href="/imprimir/demo-gregorio/panel">Profesional → Configuración → Tarifas</a><a href="/imprimir/demo-gregorio">Cliente</a></header><p>Solo metadatos sintéticos: documento A de 3 páginas y documento B de 5 páginas. No hay archivos, análisis ni pedidos en este ejemplo. Las tarifas proceden de la configuración guardada en esta demo local y no son precios comerciales reales.</p><form method="get"><fieldset><legend>Modalidad configurada</legend>${offered.map((option) => `<label><input type="radio" name="option" value="${escape(option.id)}" ${option.id === selected?.id ? "checked" : ""}>${escape(option.label)}</label><br>`).join("")}</fieldset><label>Copias de A (B tiene 2 copias) <input type="number" name="copies" min="1" max="100" value="${copies}"></label><button type="submit">Calcular en servidor</button></form><p>Comprobaciones rápidas: ${[1, 17, 100].map((value) => `<a href="?option=${escape(selected?.id ?? "")}&copies=${value}">${value} copias</a>`).join(" · ")}</p>${snapshot ? `<h1>Total ficticio: ${(snapshot.total_minor / 100).toFixed(2)} EUR</h1><p>Tarifario v${book.version}. Caras: ${snapshot.total_printed_sides}. Hojas físicas: ${snapshot.total_physical_sheets}. Pago en establecimiento.</p><pre>${escape(JSON.stringify(snapshot, null, 2))}</pre>` : "<p>Primero configura una tarifa de prueba desde la órbita profesional. No se han precargado precios.</p>"}<p>Este ejemplo comprueba el motor matemático. Los archivos subidos continúan en cuarentena y su contratación a precio cerrado sigue bloqueada hasta disponer de un análisis real.</p></body></html>`,
          );
      } catch {
        res
          .status(409)
          .type("text")
          .send(
            "No se puede calcular: configura las tarifas ficticias vigentes.",
          );
      }
    });
    app.post("/api/supabase/auth/login", (req, res) => {
      if (
        req.body?.email !== "operador@demo.invalid" ||
        req.body?.password !== "Demo-local-2026!"
      )
        return res.status(401).json({ code: "PRINT_AUTH_REQUIRED" });
      res.json({ access_token: token, refresh_token: "" });
    });
    app.use(
      "/api/go-print",
      createPrintRouter({
        store,
        storage,
        analyzer: unavailablePrintAnalyzer,
        resolveIdentity,
      }),
    );
    // A generated, public-domain fixture is uploaded through the SAME unavailable analyser.
    const bytes = testPdf(),
      received = await store.create(
        business,
        {
          business_id: business,
          print_option_id: option,
          copies: 2,
          requested_deadline_at: new Date(
            Date.now() + 4 * 3600000,
          ).toISOString(),
          language: "es",
          payment_method: "in_store",
          documents: [
            {
              original_name: "ejemplo-ficticio.pdf",
              mime_type: "application/pdf",
              size_bytes: bytes.length,
            },
          ],
        },
        null,
      );
    const access = { identity: null, upload_token: received.upload_token },
      lease = await store.beginUpload(
        business,
        received.order.id,
        received.documents[0].id,
        access,
      );
    await storage.put(lease.document.storage_key, bytes);
    const { createHash } = await import("node:crypto");
    await store.finishUpload(
      business,
      received.order.id,
      lease.document,
      lease.lease_id,
      createHash("sha256").update(bytes).digest("hex"),
      await unavailablePrintAnalyzer.analyze(bytes, "application/pdf"),
      true,
      null,
    );
    let current = await store.transition(
      business,
      received.order.id,
      {
        business_id: business,
        order_id: received.order.id,
        expected_version: 1,
        status: "pendiente_revision",
      },
      { id: owner, anonymous: false },
    );
    current = await store.quote(
      business,
      current.id,
      {
        business_id: business,
        order_id: current.id,
        expected_version: current.version,
        price_minor: 250,
        currency: "EUR",
        proposed_deadline_at: null,
      },
      { id: owner, anonymous: false },
    );
    const fragment = new URLSearchParams({
      business,
      order: received.order.id,
      token: received.tracking_token,
      control: received.upload_token,
      pickup: received.pickup_code,
      lang: "es",
    }).toString();
    const stop = async () => {
      await local.stop();
      if (
        !path.resolve(dir).startsWith(path.resolve(root, ".cache") + path.sep)
      )
        throw new Error("Invalid demo path");
      await rm(dir, { recursive: true, force: true });
    };
    return {
      app,
      pool,
      store,
      business,
      owner,
      token,
      receipt: received,
      fragment,
      stop,
    };
  } catch (error) {
    await local.stop();
    await rm(dir, { recursive: true, force: true });
    throw error;
  }
}
async function main() {
  if (process.argv.includes("--stop")) {
    const state = JSON.parse(await readFile(statePath, "utf8"));
    const response = await fetch(`http://127.0.0.1:${state.port}/__demo/stop`, {
      method: "POST",
      headers: { "X-Demo-Stop": state.stopToken },
    });
    if (!response.ok) throw new Error("Could not stop local demo");
    return;
  }
  const dist = path.join(root, "artifacts/go-print-web/dist");
  if (!existsSync(path.join(dist, "index.html")))
    throw new Error(
      "Build the web first: pnpm --filter @workspace/go-print-web build",
    );
  const demo = await createLocalDemo(),
    stopToken = randomBytes(32).toString("hex"),
    port = 5185;
  let server;
  async function stop() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await demo.stop();
    await rm(statePath, { force: true });
    process.exit(0);
  }
  demo.app.post("/__demo/stop", (req, res) => {
    if (req.header("X-Demo-Stop") !== stopToken) return res.sendStatus(403);
    res.sendStatus(202);
    setTimeout(stop, 30);
  });
  demo.app.get("/__demo/review.css", (_req, res) =>
    res
      .type("css")
      .send(
        "body{margin:0;background:#161a23;color:#eee;font:14px system-ui;padding:20px}header{display:flex;gap:15px;align-items:center;flex-wrap:wrap;margin-bottom:20px}a{color:#e2c56e}iframe{display:block;border:1px solid #667085;background:#080a10;border-radius:12px;margin:auto}.phone{width:390px;height:844px}.landscape{width:844px;height:390px}.desktop{width:1280px;height:800px}small{display:block;color:#aaa;margin:15px 0}",
      ),
  );
  demo.app.get("/__demo/review", (req, res) => {
    const mode = ["phone", "landscape", "desktop"].includes(req.query.mode)
        ? req.query.mode
        : "phone",
      staff = req.query.audience === "staff";
    res
      .type("html")
      .send(
        `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GO Imprimir · revisión local</title><link rel="stylesheet" href="/__demo/review.css"></head><body><header><strong>GO Imprimir · revisión de tamaños reales</strong><a href="?mode=phone&audience=${staff ? "staff" : "client"}">390 × 844</a><a href="?mode=landscape&audience=${staff ? "staff" : "client"}">844 × 390</a><a href="?mode=desktop&audience=${staff ? "staff" : "client"}">1280 × 800</a><a href="?mode=${mode}&audience=${staff ? "client" : "staff"}">${staff ? "Cliente" : "Profesional"}</a><a href="/__demo/pricing">Cálculo ficticio</a></header><iframe class="${mode}" title="GO Imprimir · ${staff ? "profesional" : "cliente"}" src="/imprimir/demo-gregorio${staff ? "/panel" : ""}?go_demo_frame=1"></iframe><small>Solo demostración local con datos ficticios. No se conecta ninguna IA ni se validan documentos de forma ficticia.</small></body></html>`,
      );
  });
  demo.app.use(express.static(dist, { index: false }));
  demo.app.get("/{*path}", async (_req, res) => {
    const html = (
      await readFile(path.join(dist, "index.html"), "utf8")
    ).replace(
      "<body>",
      '<body><div class="demo-banner">DEMO LOCAL · Datos ficticios / Fictional data · Sin analizador de seguridad / No security analyser</div>',
    );
    res.type("html").send(html);
  });
  server = demo.app.listen(port, "127.0.0.1");
  server.on("error", async () => {
    await demo.stop();
    console.error("Local port 5185 unavailable");
    process.exit(1);
  });
  await new Promise((resolve) => server.once("listening", resolve));
  await writeFile(
    statePath,
    JSON.stringify({ port, stopToken, pid: process.pid }),
    { mode: 0o600 },
  );
  console.log(
    `DEMO LOCAL · datos ficticios\nWeb: http://127.0.0.1:${port}/imprimir/demo-gregorio\nPanel: http://127.0.0.1:${port}/imprimir/demo-gregorio/panel\nAcceso local: operador@demo.invalid / Demo-local-2026!\nDetener: node artifacts/go-print-web/tools/demo.mjs --stop`,
  );
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await main();
