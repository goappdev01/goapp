import { test, after } from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import { mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { renderToStaticMarkup } from "react-dom/server";
const require = createRequire(import.meta.resolve("react-dom/server"));
const React = require("react");
const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = await mkdtemp(
  path.join(root, ".cache/go-print-staff-mobile-"),
);
after(() => rm(directory, { recursive: true, force: true }));
await build({
  stdin: {
    contents:
      'export * from "./src/orbital";export * from "./src/orbit-model";export * from "./src/staff-mobile";export * from "./src/floating-navigation";',
    loader: "tsx",
    resolveDir: path.join(root, "artifacts/go-print-web"),
  },
  outfile: path.join(directory, "staff.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  jsx: "automatic",
  plugins: [
    {
      name: "single-react",
      setup(b) {
        b.onResolve({ filter: /^react(?:\/jsx-runtime)?$/ }, (args) => ({
          path: pathToFileURL(require.resolve(args.path)).href,
          external: true,
        }));
      },
    },
  ],
});
const m = await import(pathToFileURL(path.join(directory, "staff.mjs")));
function renderStaff(current, authorised = true, lang = "es") {
  const tree = m.staffOrbitTree(authorised, true);
  const navigation = {
    path: current,
    depth: current.length,
    node: m.orbitAt(tree, current),
    orbits: m.orbitChildren(tree, current),
    trail: [tree],
    open() {},
    jump() {},
    back() {},
    home() {},
  };
  return renderToStaticMarkup(
    React.createElement(m.OrbitalShell, {
      lang,
      audience: "staff",
      navigation,
      title: navigation.node.label[lang === "es" ? 0 : 1],
      onProfessionalAction() {},
    }),
  );
}
test("professional root has direct access or orders and no disabled return controls or development captions", () => {
  for (const authorised of [false, true])
    for (const lang of ["es", "en"]) {
      const html = renderStaff([], authorised, lang);
      assert.doesNotMatch(
        html,
        /Núcleo|Core|Nivel|Level|ELIGE UNA ÓRBITA|CHOOSE AN ORBIT|Modo manual disponible|Manual mode available|borradores|drafts|depth-controls|staff-close-controls|ai-workspace|<textarea/,
      );
      if (authorised) assert.match(html, /GO (?:Imprimir · Pedidos|Print · Orders)/);
      else {
        assert.doesNotMatch(html, /class="go-core"/);
        assert.equal((html.match(/data-orbit="login"/g) ?? []).length, 1);
        assert.match(html, lang === "es" ? /aria-label="Acceso"/ : /aria-label="Sign in"/);
      }
      if (!authorised)
        assert.doesNotMatch(html, /data-orbit="(?:shop|orders|printers)"/);
    }
});
test("first professional depth has one useful return destination", () => {
  for (const [current, authorised] of [
    [["login"], false],
    [["shop"], true],
    [["orders"], true],
  ]) {
    const html = renderStaff(current, authorised);
    assert.equal((html.match(/aria-label="Retroceder"/g) ?? []).length, 1);
    assert.doesNotMatch(html, /aria-label="Inicio profesional"|depth-controls/);
  }
});
test("nested professional editors keep two distinct return destinations below the workspace", () => {
  for (const id of ["tariffs", "products", "printers", "routing", "shop_qr"]) {
    const html = renderStaff(["shop", id]);
    assert.match(html, /data-staff-leaf="true"/);
    assert.equal((html.match(/aria-label="Retroceder"/g) ?? []).length, 1);
    assert.equal(
      (html.match(/aria-label="Inicio profesional"/g) ?? []).length,
      1,
    );
    assert.ok(
      html.indexOf('class="floating-navigation"') >
        html.indexOf('class="work-body"'),
    );
    assert.doesNotMatch(html, /Núcleo|IA sin conectar|<textarea|disabled=""/);
  }
});

test("shared floating navigation offers only useful distinct destinations in both languages and audiences", () => {
  for (const lang of ["es", "en"]) for (const audience of ["client", "staff"])
    for (const depth of [0, 1, 2, 4]) for (const overlayOpen of [false, true]) {
      const html = renderToStaticMarkup(React.createElement(m.FloatingNavigation, {
        lang, audience, depth, overlayOpen, onBack() {}, onHome() {},
      }));
      const expected = depth === 0 && !overlayOpen ? 0 : depth > 1 || (depth > 0 && overlayOpen) ? 2 : 1;
      assert.equal((html.match(/<button/g) ?? []).length, expected);
      assert.doesNotMatch(html, /disabled=|client-close-controls|staff-close-controls|<footer/);
      if (expected) assert.match(html, /class="floating-navigation"/);
    }
});

test("floating back and home preserve their independent callbacks and execute once per activation", () => {
  for (const audience of ["client", "staff"]) {
    const calls = [];
    const result = m.FloatingNavigation({ lang: "es", audience, depth: 2,
      onBack() { calls.push("back"); }, onHome() { calls.push("home"); } });
    const buttons = result.props.children.filter(Boolean);
    buttons[0].props.onClick();
    assert.deepEqual(calls, ["back"]);
    buttons[1].props.onClick();
    assert.deepEqual(calls, ["back", "home"]);
  }
});

test("AI status uses the shared floating return without duplicating a back button inside its panel", () => {
  const html = renderToStaticMarkup(React.createElement(m.AiWorkspace, {
    lang: "es", audience: "client", compact: true, floatingReturn: true,
    draft: "", onDraft() {}, onClose() {},
  }));
  assert.match(html, /IA no disponible/);
  assert.doesNotMatch(html, /<button|<form|<input|<textarea/);
});

test("content clearance is added only where floating controls intersect the workspace, without reserving an empty footer", () => {
  const controls = { left: 320, right: 374, top: 778, bottom: 832, height: 54 };
  const content = { left: 25, right: 365, top: 400, bottom: 844, height: 444 };
  assert.equal(m.navigationClearance(content, controls), 78);
  assert.equal(m.navigationClearance({ ...content, bottom: 700 }, controls), 0);
  assert.equal(m.navigationClearance({ ...content, right: 290 }, controls), 0);
  assert.equal(m.navigationClearance(null, controls), 0);
  assert.equal(m.navigationClearance(content, null), 0);
});

test("client and staff workspaces share the same floating component outside their content", () => {
  for (const [audience, tree, current] of [
    ["client", m.clientOrbitTree(false), ["documents"]],
    ["client", m.clientOrbitTree(false), ["review", "review_send"]],
    ["staff", m.staffOrbitTree(true), ["shop", "tariffs"]],
    ["staff", m.staffOrbitTree(false), ["login"]],
  ]) {
    const html = renderToStaticMarkup(React.createElement(m.OrbitalShell, {
      lang: "es", audience, title: "Workspace", navigation: {
        path: current, depth: current.length, node: m.orbitAt(tree, current),
        orbits: m.orbitChildren(tree, current), trail: [tree],
        open() {}, jump() {}, back() {}, home() {},
      },
    }));
    assert.equal((html.match(/class="floating-navigation"/g) ?? []).length, 1);
    assert.ok(html.indexOf('class="floating-navigation"') > html.indexOf('class="work-body"'));
    assert.match(html, /data-floating-navigation="true"/);
    assert.doesNotMatch(html, /client-close-controls|staff-close-controls/);
  }
});
test("login is a full editing leaf while settings keeps its manual orbital choices", () => {
  assert.match(
    renderStaff(["login"], false),
    /data-staff-entry="true" data-staff-leaf="true"/,
  );
  const settings = renderStaff(["shop"]);
  assert.doesNotMatch(settings, /data-staff-leaf="true"/);
  for (const id of [
    "tariffs",
    "products",
    "printers",
    "routing",
    "shop_link",
    "shop_qr",
  ])
    assert.match(settings, new RegExp(`data-orbit="${id}"`));
});
test("visual viewport reserves exactly the visible height and tracks keyboard panning", () => {
  assert.deepEqual(m.staffViewport(844, 350, 90, true), {
    height: 350,
    top: 90,
    keyboard: true,
  });
  assert.deepEqual(m.staffViewport(844, 844, 0, false), {
    height: 844,
    top: 0,
    keyboard: false,
  });
  assert.deepEqual(m.staffViewport(667, 667, 0, true), {
    height: 667,
    top: 0,
    keyboard: false,
  });
});
test("viewport bounds remain valid during resize; short height alone is not treated as typing", () => {
  assert.deepEqual(m.staffViewport(350, 350, 0, true), {
    height: 350,
    top: 0,
    keyboard: true,
  });
  assert.deepEqual(m.staffViewport(350, 350, 0, false), {
    height: 350,
    top: 0,
    keyboard: false,
  });
  assert.deepEqual(m.staffViewport(667, 900, -12, false), {
    height: 667,
    top: 0,
    keyboard: false,
  });
  assert.equal(m.staffViewport(844, 350, 900, true).top, 494);
});
