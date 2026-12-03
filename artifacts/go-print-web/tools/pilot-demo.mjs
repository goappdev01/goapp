// Isolated local simulation. Reuses the running demo's local database without
// restarting its process or discarding its quarantined in-memory objects.
import { build } from "esbuild";
import express from "express";
import http from "node:http";
import {
  readFile,
  writeFile,
  readdir,
  mkdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { testPdf } from "../../api-server/tests/helpers/go-print-files.mjs";
import {mountInternalPreview} from './internal-preview.mjs';
const root = fileURLToPath(new URL("../../../", import.meta.url)),
  cache = path.join(root, ".cache"),
  statePath = path.join(cache, "go-print-pilot-demo.json");
const business = "11111111-1111-4111-8111-111111111111",
  owner = "33333333-3333-4333-8333-333333333333",
  identity = { id: owner, anonymous: false };
const legacyOrigin = "http://127.0.0.1:5185",
  port = 5190;
export async function localExistingPool() {
  const { default: pg } = await import(
    pathToFileURL(
      path.join(cache, "go-print-native/node_modules/pg/lib/index.js"),
    )
  );
  const candidates = [];
  for (const directory of await readdir(cache, { withFileTypes: true })) {
    if (!directory.isDirectory() || !/^go-print-run-/.test(directory.name))
      continue;
    const folder = path.join(cache, directory.name);
    let pool;
    try {
      const info = (
        await readFile(path.join(folder, "data/postmaster.pid"), "utf8")
      )
        .trim()
        .split(/\r?\n/);
      const dbPort = Number(info[3]);
      if (!Number.isInteger(dbPort) || dbPort < 1024) continue;
      pool = new pg.Pool({
        host: "127.0.0.1",
        port: dbPort,
        user: "postgres",
        password: await readFile(path.join(folder, "test-password"), "utf8"),
        database: "postgres",
        connectionTimeoutMillis: 1000,
        max: 8,
      });
      const found = await pool.query(
        "select b.owner_id,s.slug from public.print_shops s join public.businesses b on b.id=s.business_id where s.business_id=$1",
        [business],
      );
      if (
        found.rows[0]?.slug === "demo-gregorio" &&
        found.rows[0]?.owner_id === owner
      ) {
        candidates.push(pool);
        pool = null;
      }
    } catch {
    } finally {
      await pool?.end();
    }
  }
  if (candidates.length !== 1) {
    await Promise.all(candidates.map((p) => p.end()));
    throw Error(
      "Exactly one running local Gregorio demo is required. No remote database is accepted.",
    );
  }
  return candidates[0];
}
export async function startPilotDemo() {
  if (
    await fetch(`http://127.0.0.1:${port}/__demo/pilot-health`)
      .then((r) => r.ok)
      .catch(() => false)
  ) {
    console.log(`Pilot demo already active on loopback ${port}.`);
    return;
  }
  const oldState = JSON.parse(
    await readFile(path.join(cache, "go-print-demo.json"), "utf8"),
  );
  if (oldState.port !== 5185 || !Number.isInteger(oldState.pid))
    throw Error("Unexpected legacy demo state");
  process.kill(oldState.pid, 0);
  if (!(await fetch(legacyOrigin + "/api/go-print/shops/demo-gregorio")).ok)
    throw Error("The preserved local demo must remain running.");
  const pool = await localExistingPool();
  // This is a verified workspace-local PostgreSQL cluster. Never use env DB URLs.
  if (
    !(
      await pool.query(
        "select to_regclass('go_print_private.dispatch_jobs') as table_name",
      )
    ).rows[0].table_name
  )
    await pool.query(
      await readFile(
        path.join(
          root,
          "artifacts/api-server/supabase/migrations/20261018011115_go_print_immediate_dispatch.sql",
        ),
        "utf8",
      ),
    );
  const runtimeFile = path.join(cache, "go-print-pilot-runtime.mjs");
  if (!(await pool.query("select to_regclass('go_print_private.agent_enrollments') as table_name")).rows[0].table_name)
    await pool.query(await readFile(path.join(root,"artifacts/api-server/supabase/migrations/20261019124157_go_print_desktop_demo.sql"),"utf8"));
  if (!(await pool.query("select column_name from information_schema.columns where table_schema='go_print_private' and table_name='order_secrets' and column_name='access_expires_at'")).rows.length)
    await pool.query(await readFile(path.join(root,"artifacts/api-server/supabase/migrations/20261018182410_go_print_qr_access.sql"),"utf8"));
  for(const [table,migration] of [
    ['document_security','20261019064209_go_print_document_security.sql'],
    ['order_reviews','20261020122243_go_print_document_review.sql'],
    ['paper_results','20261020143705_go_print_paper_results.sql'],
  ])if(!(await pool.query('select to_regclass($1) as table_name',[`go_print_private.${table}`])).rows[0].table_name)
    await pool.query(await readFile(path.join(root,'artifacts/api-server/supabase/migrations',migration),'utf8'));
  if (
    !(
      await pool.query(
        "select column_name from information_schema.columns where table_schema='go_print_private' and table_name='local_agents' and column_name='inventory'",
      )
    ).rows.length
  )
    await pool.query(
      await readFile(
        path.join(
          root,
          "artifacts/api-server/supabase/migrations/20261018023712_go_print_device_inventory.sql",
        ),
        "utf8",
      ),
    );
  await build({
    stdin: {
      contents:
        'export * from "./artifacts/api-server/src/go-print/index";export * from "./artifacts/go-print-agent/src/agent";export {preparePrintLayout,printLayoutSettingsSchema} from "./lib/api-zod/src/go-print/print-layout";',
      resolveDir: root,
      loader: "ts",
    },
    outfile: runtimeFile,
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
  const m = await import(
    pathToFileURL(runtimeFile).href + "?run=" + Date.now()
  );
  const blank = testPdf(),
    hash = createHash("sha256").update(blank).digest("hex");
  class PreservedDemoStore extends m.PrintResultStore {
    cleanupPredicate() {
      return (
        super.cleanupPredicate() +
        " and exists(select 1 from go_print_private.immediate_orders i where i.business_id=f.business_id and i.order_id=f.order_id)"
      );
    }
  }
  const store = new PreservedDemoStore(pool, {
    name: "EXPLICIT_BLANK_SIMULATION_ONLY",
    documents: new Map([
      [hash, { page_count: 1, mime_type: "application/pdf" }],
    ]),
  });
  const objectDirectory = path.join(cache, "go-print-pilot-objects");
  await mkdir(objectDirectory, { recursive: true, mode: 0o700 });
  const objectPath = (key) =>
    path.join(objectDirectory, createHash("sha256").update(key).digest("hex"));
  const storage = {
    async put(key, bytes) {
      const entries = await readdir(objectDirectory);
      let size = 0;
      for (const name of entries)
        size += (await stat(path.join(objectDirectory, name))).size;
      if (size + bytes.length > 100 * 1048576)
        throw Error("LOCAL_STORAGE_LIMIT");
      const target = objectPath(key),
        temp = target + ".pending";
      await writeFile(temp, bytes, { mode: 0o600 });
      await rename(temp, target);
    },
    async get(key, max = 20 * 1048576) {
      const target = objectPath(key);
      if ((await stat(target)).size > max) throw Error("LOCAL_STORAGE_LIMIT");
      return readFile(target);
    },
    async delete(key) {
      await rm(objectPath(key), { force: true });
      await rm(objectPath(key) + ".pending", { force: true });
    },
  };
  const resolveIdentity = async (authorization) => {
    if (!authorization) return null;
    const response = await fetch(
      legacyOrigin + `/api/go-print/businesses/${business}/configuration`,
      { headers: { Authorization: authorization }, redirect: "error" },
    );
    if (!response.ok) throw Error("PRINT_AUTH_REQUIRED");
    return identity;
  };
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    if (!/^(127\.0\.0\.1|localhost):5190$/.test(req.headers.host ?? ""))
      return res.sendStatus(403);
    if (
      req.headers.origin &&
      req.headers.origin !== `http://${req.headers.host}`
    )
      return res.sendStatus(403);
    res.set({
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options":
        req.query.go_demo_frame === "1" ? "SAMEORIGIN" : "DENY",
      "Content-Security-Policy": `default-src 'self';img-src 'self' data: blob:;media-src 'self' blob:;script-src 'self';style-src 'self';connect-src 'self';object-src 'none';base-uri 'none';form-action 'self';frame-ancestors ${req.query.go_demo_frame === "1" ? "'self'" : "'none'"}`,
      "Permissions-Policy": "camera=(self), microphone=()",
    });
    next();
  });
  const proxy = (req, res) => {
    const headers = {
      ...req.headers,
      host: "127.0.0.1:5185",
      connection: "close",
    };
    if (headers.origin) headers.origin = legacyOrigin;
    const upstream = http.request(
      legacyOrigin + req.originalUrl,
      { method: req.method, headers },
      (response) => {
        res.writeHead(response.statusCode ?? 502, response.headers);
        response.pipe(res);
      },
    );
    upstream.on("error", () => {
      if (!res.headersSent) res.sendStatus(502);
      else res.destroy();
    });
    req.pipe(upstream);
  };
  app.use(async (req, res, next) => {
    try {
      if (
        req.path.startsWith("/api/supabase/auth/") ||
        /\/pricing\/orders$/.test(req.path)
      )
        return proxy(req, res);
      const match = req.path.match(
        /^\/api\/go-print\/businesses\/([a-f\d-]+)\/orders\/([a-f\d-]+)/i,
      );
      if (match) {
        const row = (
          await pool.query(
            "select fulfilment_mode from public.print_orders where business_id=$1 and id=$2",
            [match[1], match[2]],
          )
        ).rows[0];
        if (row?.fulfilment_mode === "collection" && !/\/qr(?:\/revoke)?$/.test(req.path) && !(req.method==="GET"&&/\/orders\/[a-f\d-]+$/.test(req.path))) {
          // Preserve the legacy object's storage while enforcing the new link
          // expiry/revocation before any legacy order endpoint is reached.
          await store.get(match[1],match[2],{identity:await resolveIdentity(req.headers.authorization),tracking_token:req.header("x-go-print-token"),upload_token:req.header("x-go-print-upload-token")});
          return proxy(req, res);
        }
      }
      next();
    } catch {
      res.status(503).json({ code: "LOCAL_DEMO_UNAVAILABLE" });
    }
  });
  app.use(express.json({ limit: "256kb" }));
  mountInternalPreview(app,{runtime:m,resolveIdentity,business,
    enabled:process.env.GO_PRINT_INTERNAL_PREVIEW==='1',
    users:(process.env.GO_PRINT_INTERNAL_PREVIEW_USERS??'').split(',').filter(Boolean)});
  const runtime = {
    store,
    storage,
    analyzer: m.unavailablePrintAnalyzer,
    resolveIdentity,
    desktop: {
      store: new m.PrintDesktopStore(pool),
      origin: `http://127.0.0.1:${port}`,
      shopOrigin: "http://100.105.48.111:5185",
      installer: path.join(root,"artifacts/go-print-agent/dist/windows/GO-Imprimir-Instalar.exe"),
    },
  };
  app.use("/api/go-print", m.createPrintRouter(runtime));
  app.get("/__demo/blank.pdf", (_req, res) =>
    res.type("application/pdf").send(blank),
  );
  app.get("/__demo/pilot-health", (_req, res) =>
    res.json({
      mode: "local-simulation",
      physical_printing: false,
      customer_physical_printing: false,
      desktop_demo: true,
      analyzer: false,
      qr_access: true,
      document_review: true,
      paper_result: true,
      safe_preview_available: false,
    }),
  );
  let simulation = null,
    simBusy = false;
  async function startSimulation(reconnect = false) {
    const savedPath = path.join(cache, "go-print-pilot-agent.json");
    let saved;
    try {
      saved = JSON.parse(await readFile(savedPath, "utf8"));
    } catch {}
    if (!saved) {
      saved = await store.registerAgent(
        business,
        { name: "Simulador local · sin impresora física", mode: "simulated" },
        identity,
      );
      await writeFile(savedPath, JSON.stringify(saved), { mode: 0o600 });
    }
    let book = await store.operations(business, identity),
      catalog = await store.catalog("demo-gregorio");
    const profiles = catalog.options
      .filter((o) => o.active)
      .flatMap((o) => {
        const products = book.products.filter(
          (p) =>
            p.active &&
            p.pricing_kind === "complete" &&
            p.paper_type === o.options.paper_type &&
            p.sizes.includes(o.options.paper_size),
        );
        return [
          { ...o.options, grammage: null },
          ...products.map((p) => ({
            ...o.options,
            grammage: p.grammage,
            ...(p.finish ? { finish: p.finish } : {}),
          })),
        ].flatMap((profile) =>
          ["portrait", "landscape"].flatMap((orientation) =>
            profile.sides === "double"
              ? ["long_edge", "short_edge"].map((duplex_binding) => ({
                  ...profile,
                  orientation,
                  duplex_binding,
                }))
              : [{ ...profile, orientation }],
          ),
        );
      })
      .filter(
        (p, i, a) =>
          a.findIndex((v) => JSON.stringify(v) === JSON.stringify(p)) === i,
      );
    const existingPrinter = book.printers.find((p) => p.agent_id === saved.id);
    if (reconnect && !existingPrinter) return;
    let printer = existingPrinter ? { ...existingPrinter } : null;
    if (!printer) {
      printer = {
        id: randomUUID(),
        name: "Cola ficticia · solo simulación",
        model: "SIMULADOR, NO ES UNA IMPRESORA",
        queue: "GO-SIMULACION-LOCAL",
        connection: "memoria",
        enabled: true,
        agent_id: saved.id,
        mode: "simulated",
        profiles,
        capability_source: "unverified",
        min_copies: 1,
        max_copies: catalog.shop.max_copies,
        min_sheets: 1,
        max_sheets: 100000,
        priority: 0,
      };
    }
    if (!existingPrinter) {
      const {
        version,
        agents: _agents,
        printer_checks: _checks,
        simulation_available: _simulation,
        ...settings
      } = book;
      await store.saveOperations(
        business,
        {
          ...settings,
          expected_version: version,
          printers: existingPrinter
            ? book.printers.map((p) => (p.id === printer.id ? printer : p))
            : [...book.printers, printer],
          retention_minutes: book.retention_minutes ?? 0,
        },
        identity,
      );
    }
    if (!reconnect) {
    await store.reportCapabilities(business, saved.id, saved.token, {
      printers: [printer],
    });
    await store.reportInventory(business, saved.id, saved.token, {
      devices: [
        {
          queue: printer.queue,
          name: printer.name,
          model: printer.model,
          connection: "SIMULACIÓN · memoria",
          connection_kind: "other",
          status: "SIMULADO",
          online: null,
          formats: [
            { driver_id: "ISOA4", width_mm: 210, height_mm: 297 },
            { driver_id: "ISOA3", width_mm: 297, height_mm: 420 },
            { driver_id: "TEST_PHOTO_10X15", width_mm: 100, height_mm: 150 },
            { driver_id: "TEST_PHOTO_15X20", width_mm: 150, height_mm: 200 },
            { driver_id: "TEST_PHOTO_20X30", width_mm: 200, height_mm: 300 },
          ],
          colors: ["Color", "Monochrome"],
          sides: ["OneSided", "TwoSidedLongEdge", "TwoSidedShortEdge"],
          orientations: ["Portrait", "Landscape"],
          media: ["Plain", "PhotographicGlossy", "PhotographicMatte"],
          bins: Array.from({ length: 4 }, (_, i) => ({
            id: `SIM-BIN-${i + 1}`,
            name: `Bandeja ficticia ${i + 1}`,
          })),
          max_copies: catalog.shop.max_copies,
          error: null,
        },
      ],
    });
    await store.reportCapabilities(business, saved.id, saved.token, {
      printers: [printer],
    });
    }
    book = await store.operations(business, identity);
    const adapter = new m.SimulatedQueueAdapter(
      book.printers.filter((p) => p.agent_id === saved.id),
    );
    const agent = new m.LocalPrintAgent(
      business,
      saved.id,
      adapter,
      new m.FileDispatchJournal(path.join(cache, "go-print-pilot-journal")),
    );
    simulation = {
      adapter,
      agent,
      config: {
        origin: `http://127.0.0.1:${port}`,
        business,
        id: saved.id,
        token: saved.token,
      },
    };
  }
  app.post("/__demo/simulation/start", async (req, res) => {
    try {
      if (!(await resolveIdentity(req.header("authorization"))))
        return res.sendStatus(403);
      await startSimulation();
      res.json({ simulation_only: true });
    } catch {
      res.status(409).json({ code: "SIMULATION_SETUP_REQUIRED" });
    }
  });
  const agentTimer = setInterval(async () => {
    if (!simulation || simBusy) return;
    simBusy = true;
    try {
      const cfg = await store.agentConfiguration(
        business,
        simulation.config.id,
        simulation.config.token,
      );
      simulation.adapter.printers.splice(
        0,
        simulation.adapter.printers.length,
        ...cfg.printers,
      );
      const pendingProfiles = cfg.printers.filter(
        (p) => p.capability_source === "unverified",
      );
      if (pendingProfiles.length) {
        await store.reportCapabilities(
          business,
          simulation.config.id,
          simulation.config.token,
          { printers: pendingProfiles },
        );
        for (const p of pendingProfiles) p.capability_source = "simulated";
      }
      for (const check of cfg.checks) {
        let state = "passed",
          code = "SIMULATED_PARAMETERS_ONLY_NO_PHYSICAL_PRINT";
        try {
          await simulation.adapter.validate({
            printer_id: check.printer_id,
            queue: check.settings.queue,
            options: check.settings.options,
            copies: check.settings.copies,
            page_count: 1,
            document_id: randomUUID(),
            ...(check.settings.tray_id
              ? { tray_id: check.settings.tray_id }
              : {}),
          });
        } catch {
          state = "blocked";
          code = "SIMULATED_CONFIGURATION_INCOMPATIBLE";
        }
        await store.reportPrinterCheck(
          business,
          simulation.config.id,
          simulation.config.token,
          {
            id: check.id,
            state,
            code,
            configuration_hash: check.settings.configuration_hash,
          },
        );
      }
      const work = await m.pollAgentOnce(simulation.config, simulation.agent);
      if (work) {
        simulation.adapter.advance(work.manifest.job_id, "processing");
        await work.report(
          await simulation.agent.observe(
            work.manifest,
            work.manifest_hash,
            work.receipt.spool_id,
          ),
        );
        await new Promise((r) => setTimeout(r, 800));
        simulation.adapter.advance(work.manifest.job_id, "completed");
        await work.report(
          await simulation.agent.observe(
            work.manifest,
            work.manifest_hash,
            work.receipt.spool_id,
          ),
        );
      }
    } catch {
      console.warn(
        "[Local simulation] Job needs review; no automatic resubmission.",
      );
    } finally {
      simBusy = false;
    }
  }, 700);
  agentTimer.unref();
  const cleanup = m.startPrintCleanupWorker(runtime, [business], 1500);
  app.get("/__demo/review.css", (_req, res) =>
    res
      .type("css")
      .send(
        "body{margin:0;background:#161a23;color:white;font:14px system-ui;padding:20px}header{display:flex;gap:15px;flex-wrap:wrap;margin-bottom:20px}a{color:#e2c56e}iframe{display:block;border:1px solid #667085;border-radius:12px;margin:auto}.phone{width:390px;height:844px}.landscape{width:844px;height:390px}.desktop{width:1280px;height:800px}",
      ),
  );
  app.get("/__demo/review", (req, res) => {
    const mode = ["phone", "landscape", "desktop"].includes(req.query.mode)
        ? req.query.mode
        : "phone",
      staff = req.query.audience === "staff";
    res
      .type("html")
      .send(
        `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>GO Imprimir · revisión local</title><link rel="stylesheet" href="/__demo/review.css"></head><body><header><a href="?mode=phone&audience=${staff ? "staff" : "client"}">iPhone 14</a><a href="?mode=desktop&audience=${staff ? "staff" : "client"}">Escritorio</a><a href="?mode=${mode}&audience=${staff ? "client" : "staff"}">${staff ? "Cliente" : "Profesional"}</a></header><iframe title="GO Imprimir" class="${mode}" src="/imprimir/demo-gregorio${staff ? "/panel" : ""}?go_demo_frame=1"></iframe></body></html>`,
      );
  });
  const dist = path.join(root, "artifacts/go-print-web/dist");
  app.use(express.static(dist, { index: false }));
  app.get("/{*path}", async (_req, res) =>
    res
      .type("html")
      .send(await readFile(path.join(dist, "index.html"), "utf8")),
  );
  const server = app.listen(port, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  await writeFile(
    statePath,
    JSON.stringify({
      port,
      pid: process.pid,
      legacyPid: oldState.pid,
      mode: "simulation-and-authorised-desktop-demo",
    }),
    { mode: 0o600 },
  );
  try {
    await readFile(path.join(cache, "go-print-pilot-agent.json"));
    await startSimulation(true);
  } catch {}
  const stop = async () => {
    clearInterval(agentTimer);
    await cleanup.stop();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    await pool.end();
    await rm(statePath, { force: true });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  console.log(
    `GO Imprimir local actualizado: http://127.0.0.1:${port}/imprimir/demo-gregorio\nDatos anteriores preservados. Documentos de clientes bloqueados; pruebas físicas solo con agente DEMO autorizado.`,
  );
  return { server, stop };
}
if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  await startPilotDemo();
