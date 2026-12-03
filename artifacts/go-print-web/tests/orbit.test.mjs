import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";

// pnpm may keep a copied workspace React beside its linked renderer React.
// Resolve hooks and JSX through the renderer's instance, as a browser bundle does.
const rendererRequire = createRequire(import.meta.resolve("react-dom/server"));
const React = rendererRequire("react");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const dir = await mkdtemp(path.join(root, ".cache/go-print-orbit-test-"));
after(() => rm(dir, { recursive: true, force: true }));
await build({
  stdin: {
    contents:
      'export * from "./src/orbit-model"; export * from "./src/orbital"; export * from "./src/staff-state";',
    resolveDir: path.join(root, "artifacts/go-print-web"),
    loader: "tsx",
  },
  outfile: path.join(dir, "orbit.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  plugins: [
    {
      name: "single-react-for-ssr",
      setup(build) {
        build.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, (args) => ({
          path: pathToFileURL(rendererRequire.resolve(args.path)).href,
          external: true,
        }));
      },
    },
  ],
});
const orbit = await import(pathToFileURL(path.join(dir, "orbit.mjs")));

function navigation(tree, current = []) {
  return {
    path: current,
    node: orbit.orbitAt(tree, current),
    orbits: orbit.orbitChildren(tree, current),
    depth: current.length,
    trail: [
      tree,
      ...current.map((_id, index) =>
        orbit.orbitAt(tree, current.slice(0, index + 1)),
      ),
    ],
    open() {
      throw new Error("Rendering must not navigate");
    },
    jump() {
      throw new Error("Rendering must not navigate");
    },
    back() {
      throw new Error("Rendering must not navigate");
    },
    home() {
      throw new Error("Rendering must not navigate");
    },
  };
}
function assertReachable(tree, expected) {
  const found = new Set();
  function visit(current) {
    const node = orbit.orbitAt(tree, current);
    found.add(node.id);
    for (const child of node.children ?? []) {
      if (child.disabled) continue;
      const next = orbit.enterOrbit(tree, current, child.id);
      assert.deepEqual(next, [...current, child.id]);
      assert.deepEqual(orbit.backOrbit(next), current);
      visit(next);
    }
  }
  visit([]);
  for (const id of expected)
    assert.ok(found.has(id), `${id} must be reachable by manual navigation`);
  return found;
}

test("professional settings opens the complete tariff editor directly and goes back one depth", () => {
  const tree = orbit.staffOrbitTree(true),
    settings = orbit.enterOrbit(tree, [], "shop"),
    tariffs = orbit.enterOrbit(tree, settings, "tariffs");
  assert.deepEqual(tariffs, ["shop", "tariffs"]);
  assert.equal(orbit.orbitAt(tree, tariffs).children, undefined);
  assert.deepEqual(orbit.backOrbit(tariffs), settings);
  assert.equal(
    orbit.reachableOrbitIds(orbit.staffOrbitTree(false)).includes("tariffs"),
    false,
  );
  assert.equal(
    orbit.reachableOrbitIds(tree).some((id) => id.startsWith("tariffs_")),
    false,
  );
});

test("client manual depths reach every order entry action without a redundant print orbit", () => {
  const tree = orbit.clientOrbitTree(false, ["black_white", "color"]);
  assert.deepEqual(
    orbit.orbitChildren(tree, []).map((node) => node.id),
    ["documents", "options", "copies", "deadline", "review", "tracking"],
  );
  assertReachable(tree, [
    "documents_add",
    "documents_selected",
    "options_all",
    "options_black_white",
    "options_color",
    "copies",
    "deadline",
    "review_summary",
    "review_send",
    "tracking",
  ]);
  assert.equal(
    orbit.reachableOrbitIds(tree).filter((id) => /^(print|imprimir)$/.test(id))
      .length,
    0,
  );
});

test("private tracking keeps quotes, document operations, collection and ownership functions reachable", () => {
  const tree = orbit.clientOrbitTree(true);
  assertReachable(tree, [
    "status",
    "quote_terms",
    "quote_accept",
    "quote_decline",
    "document_status",
    "document_retry",
    "document_remove",
    "collection",
    "private_link",
    "new_order",
  ]);
  assert.ok(
    !orbit.reachableOrbitIds(tree).includes("review_send"),
    "Tracking does not provide a second order submission system",
  );
});

test("client colour orbits derive only from configured modes, including no active modes", () => {
  for (const modes of [
    [],
    ["black_white"],
    ["color"],
    ["black_white", "color"],
    ["color", "color"],
  ]) {
    const ids = orbit.reachableOrbitIds(orbit.clientOrbitTree(false, modes));
    assert.equal(
      ids.includes("options_black_white"),
      modes.includes("black_white"),
    );
    assert.equal(ids.includes("options_color"), modes.includes("color"));
    assert.equal(
      ids.filter((id) => id === "options_color").length,
      modes.includes("color") ? 1 : 0,
    );
    assert.ok(
      ids.includes("options_all"),
      "The actual catalogue remains available",
    );
  }
});

test("staff before authorisation has only access and registration and cannot navigate to private functions", () => {
  for (const selected of [false, true]) {
    const tree = orbit.staffOrbitTree(false, selected);
    assert.deepEqual(orbit.reachableOrbitIds(tree), ["staff-root", "login", "register"]);
    for (const id of [
      "orders",
      "orders_all",
      "detail",
      "capacity",
      "drawers",
      "search",
      "collections",
      "shop",
    ])
      assert.throws(() => orbit.enterOrbit(tree, [], id), /UNKNOWN_ORBIT/);
    const html = renderToStaticMarkup(
      React.createElement(orbit.OrbitalShell, {
        lang: "es",
        audience: "staff",
        navigation: navigation(tree),
        title: "Acceso",
      }),
    );
    assert.match(html, /data-orbit="login"/);
    assert.doesNotMatch(
      html,
      /data-orbit="(?:orders|detail|capacity|drawers|search|collections|shop)"/,
    );
  }
});

test("authorised staff manually reaches every existing queue, closed state, resource and detail action", () => {
  const tree = orbit.staffOrbitTree(true, true);
  assert.deepEqual(
    orbit.orbitChildren(tree, []).map((node) => node.id),
    [
      "orders",
      "production",
      "collections",
      "capacity",
      "drawers",
      "search",
      "shop",
    ],
  );
  assertReachable(tree, [
    "orders_all",
    "orders_pending",
    "orders_quotes",
    "orders_accepted",
    "orders_closed",
    "production_accepted",
    "production_working",
    "collections_ready",
    "collections_delivered",
    "capacity",
    "drawers",
    "search",
    "shop_link",
    "shop_qr",
    "detail_summary",
    "detail_documents",
    "detail_quote",
    "detail_note",
    "detail_capacity",
    "detail_drawer",
    "detail_transitions",
  ]);
  for (const category of ["orders", "production", "collections", "search"]) {
    const detail = orbit.enterOrbit(tree, [category], "detail");
    assert.equal(orbit.orbitAt(tree, detail).id, "detail");
    assert.deepEqual(orbit.backOrbit(detail), [category]);
  }
});

test("staff cannot enter order details until a real order has been selected", () => {
  const tree = orbit.staffOrbitTree(true, false);
  assert.deepEqual(orbit.enterOrbit(tree, ["orders"], "detail"), ["orders"]);
  assert.deepEqual(orbit.enterOrbit(tree, ["orders", "orders_all"], "detail"), [
    "orders",
    "orders_all",
  ]);
  const shell = renderToStaticMarkup(
    React.createElement(orbit.OrbitalShell, {
      lang: "en",
      audience: "staff",
      navigation: navigation(tree, ["orders"]),
      title: "Orders",
    }),
  );
  assert.match(shell, /<button[^>]*data-orbit="detail"[^>]*disabled=""/);
});

test("enter, siblings and one-depth back preserve history arrays and return exactly one real level", () => {
  const tree = orbit.staffOrbitTree(true, true),
    original = JSON.stringify(tree);
  const rootPath = Object.freeze([]),
    orders = orbit.enterOrbit(tree, rootPath, "orders");
  const all = orbit.enterOrbit(tree, Object.freeze(orders), "orders_all");
  const detail = orbit.enterOrbit(tree, Object.freeze(all), "detail");
  const actions = orbit.enterOrbit(
    tree,
    Object.freeze(detail),
    "detail_actions",
  );
  const note = orbit.enterOrbit(tree, Object.freeze(actions), "detail_note");
  assert.deepEqual(note, [
    "orders",
    "orders_all",
    "detail",
    "detail_actions",
    "detail_note",
  ]);
  assert.deepEqual(orbit.enterOrbit(tree, note, "detail_drawer"), [
    "orders",
    "orders_all",
    "detail",
    "detail_actions",
    "detail_drawer",
  ]);
  assert.deepEqual(
    orbit.orbitChildren(tree, note).map((node) => node.id),
    ["detail_note", "detail_capacity", "detail_drawer", "detail_transitions"],
  );
  let current = note;
  for (let depth = note.length; depth > 0; depth--) {
    const before = [...current];
    current = orbit.backOrbit(current);
    assert.deepEqual(current, before.slice(0, -1));
  }
  assert.deepEqual(current, []);
  assert.deepEqual(orbit.backOrbit([]), []);
  assert.deepEqual(rootPath, []);
  assert.deepEqual(orders, ["orders"]);
  assert.equal(JSON.stringify(tree), original);
  assert.throws(
    () => orbit.orbitAt(tree, ["orders", "made_up"]),
    /UNKNOWN_ORBIT/,
  );
  assert.throws(
    () => orbit.enterOrbit(tree, ["orders"], "invented_action"),
    /UNKNOWN_ORBIT/,
  );
});

test("manual traversal and rendering never invoke fetch or execute an order operation", () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    calls++;
    throw new Error("Navigation must not make API requests");
  };
  try {
    for (const tree of [
      orbit.clientOrbitTree(false),
      orbit.clientOrbitTree(true),
      orbit.staffOrbitTree(false),
      orbit.staffOrbitTree(true, true),
    ]) {
      assertReachable(tree, orbit.reachableOrbitIds(tree));
      renderToStaticMarkup(
        React.createElement(orbit.OrbitalShell, {
          lang: "es",
          audience: tree.id === "staff-root" ? "staff" : "client",
          navigation: navigation(tree),
          title: "GO",
        }),
      );
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("shell exposes native labelled buttons, depth position and a bounded contextual workspace in both languages", () => {
  const tree = orbit.clientOrbitTree(false, ["color"]);
  for (const lang of ["es", "en"]) {
    const html = renderToStaticMarkup(
      React.createElement(
        orbit.OrbitalShell,
        {
          lang,
          audience: "client",
          navigation: navigation(tree, ["options", "options_color"]),
          title: lang === "es" ? "Opciones disponibles" : "Available options",
          notice: React.createElement("p", { role: "status" }, "Notice"),
        },
        React.createElement(
          "label",
          null,
          "Copies",
          React.createElement("input", { defaultValue: "4" }),
        ),
      ),
    );
    assert.match(html, /data-depth="2"/);
    assert.match(
      html,
      /<nav[^>]*aria-label="(?:Órbitas manuales|Manual orbits)"/,
    );
    assert.match(
      html,
      /<button[^>]*data-orbit="options"[^>]*aria-current="page"[^>]*aria-label="(?:Opciones|Print options)"/,
    );
    assert.match(
      html,
      /aria-label="(?:Volver una profundidad|Back one depth)"/,
    );
    assert.match(
      html,
      /aria-label="(?:Volver al núcleo principal|Return to main core)"/,
    );
    assert.match(html, /<h1[^>]*tabindex="-1"/);
    assert.match(html, /<div class="work-body" tabindex="0">/);
    assert.match(html, /role="status">Notice/);
    assert.match(html, /<input value="4"/);
    assert.doesNotMatch(html, /<select|role="menu"|aria-label="(?:Menú|Menu)"/);
  }
});

test("offline AI workspace keeps a local escaped draft and offers complete manual continuation without submission", () => {
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    calls++;
    throw new Error("Offline AI must not contact an external service");
  };
  try {
    for (const lang of ["es", "en"])
      for (const audience of ["client", "staff"]) {
        const html = renderToStaticMarkup(
          React.createElement(orbit.AiWorkspace, {
            lang,
            audience,
            draft: "<private>local draft</private>",
            onDraft() {
              throw new Error("Rendering must preserve the draft");
            },
            onClose() {
              throw new Error("Rendering must not execute actions");
            },
          }),
        );
        assert.match(
          html,
          lang === "es" ? /IA sin conectar/ : /AI not connected/,
        );
        assert.match(html, /&lt;private&gt;local draft&lt;\/private&gt;/);
        assert.match(
          html,
          /<button[^>]*disabled=""[^>]*>(?:Enviar a IA · no disponible|Send to AI · unavailable)<\/button>/,
        );
        assert.match(
          html,
          lang === "es" ? /Continuar manualmente/ : /Continue manually/,
        );
        assert.doesNotMatch(html, /<form|https?:\/\/|<script/);
      }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = original;
  }
});

test("staff drafts survive changing depth, switching orders and server conflict refreshes independently", () => {
  const a = "order-a",
    b = "order-b";
  const initial = Object.freeze({
    [a]: Object.freeze({
      ...orbit.emptyStaffDraft(),
      price: "12.50",
      reason: "Customer requested 5pm",
      slot: "slot-a",
    }),
  });
  const withOther = orbit.updateStaffDraft(initial, b, {
    price: "8.00",
    proposed: "2026-10-19T16:00",
    drawer: "drawer-b",
  });
  const changed = orbit.updateStaffDraft(withOther, a, {
    reason: "Keep the note after refresh",
  });
  assert.deepEqual(changed[a], {
    ...orbit.emptyStaffDraft(),
    price: "12.50",
    reason: "Keep the note after refresh",
    slot: "slot-a",
  });
  assert.deepEqual(changed[b], {
    ...orbit.emptyStaffDraft(),
    price: "8.00",
    proposed: "2026-10-19T16:00",
    drawer: "drawer-b",
  });
  assert.equal(initial[a].reason, "Customer requested 5pm");
  assert.equal(withOther[a].reason, "Customer requested 5pm");
  assert.notEqual(withOther, initial);
  assert.notEqual(changed, withOther);
  // Navigation has no draft side effects; refreshing the server leaves this map alone.
  const snapshot = JSON.stringify(changed),
    tree = orbit.staffOrbitTree(true, true);
  let current = [];
  for (const id of [
    "orders",
    "orders_all",
    "detail",
    "detail_actions",
    "detail_note",
  ])
    current = orbit.enterOrbit(tree, current, id);
  while (current.length) current = orbit.backOrbit(current);
  assert.equal(JSON.stringify(changed), snapshot);
  const empty = orbit.emptyStaffDraft();
  empty.reason = "Only this new object";
  assert.equal(orbit.emptyStaffDraft().reason, "");
});

test("professional orbital lists cover every real order state, including rejected and cancelled records", () => {
  const statuses = [
    "recibido",
    "pendiente_revision",
    "propuesta_alternativa",
    "aceptado",
    "en_produccion",
    "preparado",
    "entregado",
    "rechazado",
    "cancelado",
  ];
  const queue = statuses.map((status, index) =>
    Object.freeze({
      id: String(index),
      status,
      quote_status:
        status === "pendiente_revision" ? "quoted" : "requires_confirmation",
    }),
  );
  const initial = JSON.stringify(queue);
  const result = (view) =>
    orbit.staffQueueOrders(queue, view).map((order) => order.status);
  assert.deepEqual(result("orders_all"), statuses);
  assert.deepEqual(result("orders_pending"), [
    "recibido",
    "pendiente_revision",
  ]);
  assert.deepEqual(result("orders_quotes"), [
    "pendiente_revision",
    "propuesta_alternativa",
  ]);
  assert.deepEqual(result("orders_accepted"), ["aceptado"]);
  assert.deepEqual(result("production_accepted"), ["aceptado"]);
  assert.deepEqual(result("production_working"), ["en_produccion"]);
  assert.deepEqual(result("collections_ready"), ["preparado"]);
  assert.deepEqual(result("collections_delivered"), ["entregado"]);
  assert.deepEqual(result("orders_closed"), [
    "entregado",
    "rechazado",
    "cancelado",
  ]);
  assert.deepEqual(orbit.staffQueueOrders([], "orders_closed"), []);
  assert.equal(JSON.stringify(queue), initial);
});

test("compact landscape pagination keeps all real orbits reachable, wraps and never mutates or executes actions", () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    calls++;
    throw new Error("Paging only changes visible navigation");
  };
  try {
    const cases = [
      [],
      orbit.orbitChildren(orbit.staffOrbitTree(false), []),
      orbit.orbitChildren(orbit.staffOrbitTree(true, true), [
        "orders",
        "detail",
      ]),
      orbit.orbitChildren(orbit.clientOrbitTree(false), []),
      orbit.orbitChildren(orbit.staffOrbitTree(true, true), []),
    ];
    for (const source of cases) {
      const nodes = Object.freeze(
          source.map((node) => Object.freeze({ ...node })),
        ),
        before = JSON.stringify(nodes);
      const first = orbit.pageOrbits(nodes, 0, true),
        seen = [];
      assert.ok(first.pages >= 1);
      for (let page = 0; page < first.pages; page++) {
        const result = orbit.pageOrbits(nodes, page, true);
        assert.equal(result.page, page);
        assert.equal(result.pages, first.pages);
        assert.ok(
          result.nodes.length <= (nodes.length > 4 ? 3 : 4),
          "Leave room for More when pagination is needed",
        );
        for (const node of result.nodes) {
          assert.ok(nodes.includes(node));
          seen.push(node.id);
        }
      }
      assert.deepEqual(
        seen,
        nodes.map((node) => node.id),
        "Every action appears exactly once over one complete page cycle",
      );
      assert.deepEqual(
        orbit.pageOrbits(nodes, first.pages, true),
        first,
        "More from the final page wraps to the first",
      );
      assert.deepEqual(
        orbit.pageOrbits(nodes, -1, true),
        orbit.pageOrbits(nodes, first.pages - 1, true),
      );
      const regular = orbit.pageOrbits(nodes, 99, false);
      assert.equal(regular.pages, 1);
      assert.equal(regular.page, 0);
      assert.deepEqual(regular.nodes, nodes);
      assert.equal(JSON.stringify(nodes), before);
    }
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

function renderMobileClient(path = []) {
  const previousWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  try {
    return renderToStaticMarkup(
      React.createElement(
        orbit.OrbitalShell,
        {
          lang: "es",
          audience: "client",
          navigation: navigation(orbit.clientOrbitTree(false), path),
          title: "Prueba móvil",
        },
        React.createElement("input", {
          "aria-label": "Borrador",
          defaultValue: "conservado",
        }),
      ),
    );
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
}
function ringPositions(html) {
  return [...html.matchAll(/data-orbit="([^"]+)"[^>]*style="([^"]+)"/g)].map(
    (match) => [match[1], match[2]],
  );
}
test("mobile client keeps the same six named root orbits and coordinates in every depth", () => {
  const root = renderMobileClient(),
    positions = ringPositions(root);
  assert.deepEqual(
    positions.map(([id]) => id),
    ["documents", "options", "copies", "deadline", "review", "tracking"],
  );
  assert.match(root, /data-fixed-orbits="true"/);
  for (const path of [
    ["documents"],
    ["options"],
    ["options", "options_all"],
    ["copies"],
    ["deadline"],
    ["review", "review_send"],
    ["tracking"],
  ]) {
    const html = renderMobileClient(path);
    assert.deepEqual(ringPositions(html), positions, path.join("/"));
    assert.match(html, /value="conservado"/);
    assert.doesNotMatch(html, /data-orbit="__more"/);
  }
});
test("mobile nested actions remain available below the constellation without replacing its satellites", () => {
  const html = renderMobileClient(["documents"]);
  assert.match(html, /class="client-depth-actions"/);
  assert.match(html, /Opciones de esta función/);
  for (const label of ["Añadir", "Seleccionados", "Por documento"])
    assert.ok(html.includes(label));
  assert.equal(ringPositions(html).length, 6);
  assert.ok(
    html.indexOf('class="orbital-constellation"') <
      html.indexOf('class="work-window"'),
  );
});
test("desktop client also preserves the fixed ring while professional navigation remains unchanged", () => {
  const html = renderToStaticMarkup(
    React.createElement(orbit.OrbitalShell, {
      lang: "es",
      audience: "client",
      navigation: navigation(orbit.clientOrbitTree(false), ["documents"]),
      title: "Documentos",
    }),
  );
  assert.match(html, /data-fixed-orbits="true"/);
  assert.deepEqual(
    ringPositions(html).map(([id]) => id),
    ["documents", "options", "copies", "deadline", "review", "tracking"],
  );
  const previousWindow = globalThis.window;
  globalThis.window = { matchMedia: () => ({ matches: true }) };
  try {
    const staff = renderToStaticMarkup(
      React.createElement(orbit.OrbitalShell, {
        lang: "es",
        audience: "staff",
        navigation: navigation(orbit.staffOrbitTree(true), ["shop"]),
        title: "Configuración",
      }),
    );
    assert.doesNotMatch(staff, /data-fixed-orbits|client-depth-actions/);
    assert.deepEqual(
      ringPositions(staff).map(([id]) => id),
      ["shop_link", "shop_qr", "tariffs", "products", "printers", "routing"],
    );
  } finally {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
  }
});

test("client text lives inside each circle without icons and the single-sheet mode hides obsolete submenus", () => {
  const html = renderToStaticMarkup(
    React.createElement(orbit.OrbitalShell, {
      lang: "es",
      audience: "client",
      unifiedOrder: true,
      navigation: navigation(orbit.clientOrbitTree(false), [
        "review",
        "review_send",
      ]),
      title: "Tu impresión",
    }),
  );
  const ring = html.slice(
    html.indexOf('class="orbit-ring"'),
    html.indexOf("</nav>"),
  );
  assert.equal(
    (ring.match(/class="orbit-disc"><span class="orbit-label">/g) ?? []).length,
    6,
  );
  assert.doesNotMatch(ring, /<svg|orbit-depth-dot/);
  assert.doesNotMatch(
    html,
    /client-depth-actions|Normal \/ especial|<button[^>]*>Resumen/,
  );
  assert.match(html, /class="core-name">IMPRIMIR/);
});

test("public cleanup shows only distinct accessible return destinations outside the workspace without development labels", () => {
  for (const lang of ["es", "en"]) {
    for (const path of [
      [],
      ["documents"],
      ["review", "review_send"],
      ["tracking"],
    ]) {
      const html = renderToStaticMarkup(
        React.createElement(orbit.OrbitalShell, {
          lang,
          audience: "client",
          unifiedOrder: true,
          navigation: navigation(orbit.clientOrbitTree(false), path),
          title: lang === "es" ? "Tu impresión" : "Your print order",
          notice: React.createElement(
            "p",
            { role: "alert" },
            "Security restriction",
          ),
        }),
      );
      assert.doesNotMatch(
        html,
        /class="depth-controls"|class="breadcrumbs"|class="orbital-footer"|class="core-caption"|keyboard-hint/,
      );
      assert.equal(
        (
          html.match(
            /aria-label="(?:Volver una profundidad|Back one depth)"/g,
          ) ?? []
        ).length,
        path.length ? 1 : 0,
      );
      assert.equal(
        (
          html.match(
            /aria-label="(?:Volver al núcleo principal|Return to main core)"/g,
          ) ?? []
        ).length,
        path.length > 1 ? 1 : 0,
      );
      assert.match(html, /Security restriction/);
      if (path.length)
        assert.ok(
          html.indexOf('class="floating-navigation"') >
            html.indexOf('class="work-window"'),
        );
      else assert.doesNotMatch(html, /floating-navigation|disabled=""/);
    }
  }
});
