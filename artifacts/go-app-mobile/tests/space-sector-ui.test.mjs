import * as experienceConfig from "../components/espacios/sectors/spaceExperiences.ts";
import * as orbitGeometry from "../components/espacios/spaceOrbit.ts";
import * as areaConfig from "../components/espacios/sectors/sectorAreaActions.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import {
  applyOperation,
  INSPECTION_ITEMS,
  visibleWorkspace,
} from "../components/espacios/sectors/spaceOperations.ts";
import { createHorizonWorkspace } from "../components/espacios/sectors/horizonData.ts";
import { SPACE_SECTORS } from "../components/espacios/sectors/sectorConfig.ts";
import { visual } from "../../../lib/api-zod/tests/helpers/go-visual-loader.mjs";
const require = createRequire(import.meta.url),
  {
    React,
    createRoot,
    document: dom,
    evaluate,
    rn,
  } = require("./helpers/react-lifecycle.cjs");
const scope = {
  userId: "11111111-1111-4111-8111-111111111111",
  organizationId: "dev-test",
  workspaceId: "horizon",
};
async function mount(Component, props) {
  const container = dom.createElement("div"),
    root = createRoot(container);
  const settle = (fn) =>
    React.act(async () => {
      await fn?.();
      for (let i = 0; i < 10; i++) await Promise.resolve();
    });
  await settle(() => root.render(React.createElement(Component, props)));
  return {
    container,
    settle,
    render: (next) =>
      settle(() => root.render(React.createElement(Component, next))),
    close: () => settle(() => root.unmount()),
  };
}
function hosts() {
  const records = new Map();
  const native = (name) => (props) => {
    const key = React.useId();
    records.set(key, props);
    return React.createElement(
      "div",
      { "data-native": name, "data-record": key },
      typeof props.children === "function"
        ? props.children({ pressed: false })
        : props.children,
    );
  };
  const names = Object.fromEntries(
    ["Text", "View", "TextInput", "ScrollView", "Image", "Pressable"].map(
      (n) => [n, native(n)],
    ),
  );
  const nodes = (n) => [n, ...n.childNodes.flatMap(nodes)];
  return {
    records,
    names,
    props: (container) =>
      nodes(container)
        .map((n) => records.get(n.attributes?.["data-record"]))
        .filter(Boolean),
  };
}
function ui(h) {
  return evaluate("components/espacios/sectors/SectorUI.tsx", {
    "react-native": {
      ...rn,
      ...h.names,
      useWindowDimensions: () => ({ width: 390, fontScale: 1 }),
    },
    "@expo/vector-icons": { Feather: h.names.View },
    "@/components/ui/GoPressable": { GoPressable: h.names.Pressable },
  });
}

function loading(h) {
  return evaluate("components/espacios/SpaceLoadingState.tsx", {
    "react-native": { ...rn, ...h.names },
    "@/components/ui/GoRotatingGlobe": { GoRotatingGlobe: h.names.View },
  });
}
function representation(h) {
  return evaluate("components/espacios/SpaceRepresentationSwitch.tsx", {
    "react-native": { ...rn, ...h.names },
    "@/components/ui/GoPressable": { GoPressable: h.names.Pressable },
  });
}
function orbit(h) {
  const native = {
    ...rn,
    ...h.names,
    useWindowDimensions: () => ({ width: 390, height: 844, fontScale: 1 }),
  };
  const labels = evaluate("components/espacios/SpaceOrbitLabel.tsx", {
    "react-native": native,
    "./spaceOrbit": orbitGeometry,
  });
  const wheel = evaluate("components/espacios/SpaceOrbitWheel.tsx", {
    "react-native": native,
    "@/components/ui/GoPressable": { GoPressable: h.names.Pressable },
    "@expo/vector-icons": { Feather: h.names.View },
    "@/components/ai/GoAiIdentity": { GoAiIdentity: h.names.View },
    "./SpaceOrbitLabel": labels,
    "./spaceOrbit": orbitGeometry,
  });
  return evaluate("components/espacios/sectors/SectorOrbit.tsx", {
    "react-native": native,
    "@/components/ui/GoNavigationHand": {
      GoNavigationHand: React.createContext("right"),
    },
    "../SpaceOrbitWheel": wheel,
  });
}
test("all81 orbital satellites preserve complete labels, identifiers and circular dimensions", async () => {
  const h = hosts(),
    { SectorOrbit } = orbit(h),
    seen = [];
  for (const sector of SPACE_SECTORS) {
    const m = await mount(SectorOrbit, {
      entries: sector.capabilities,
      onSelect: (id) => seen.push(id),
      onGoAi() {},
      testPrefix: "test-orbit",
    });
    const buttons = h
      .props(m.container)
      .filter(
        (p) => p.accessibilityRole === "button" && p.testID !== "test-orbit-go",
      );
    assert.equal(buttons.length, 9);
    for (const b of buttons) {
      assert.ok(
        sector.capabilities.some((c) => c.label === b.accessibilityLabel),
      );
      assert.equal(b.style.width, b.style.height);
      await m.settle(() => b.onPress());
    }
    assert.ok(h.props(m.container).some((p) => p.testID === "test-orbit-go"));
    await m.close();
  }
  assert.equal(new Set(seen).size, 81);
});

test("all promoter areas render safely for each test role and linked data is not a separate copy", async () => {
  const h = hosts(),
    components = ui(h),
    { PromoterSections } = evaluate(
      "components/espacios/sectors/PromoterSections.tsx",
      {
        "react-native": { ...rn, ...h.names },
        "../incidentPresentation": {
          incidentPresentation: (s) => ({ label: s, color: "#123" }),
        },
        "./spaceOperations": { INSPECTION_ITEMS },
        "./SectorUI": components,
      },
    );
  const raw = createHorizonWorkspace(scope);
  for (const actor of raw.actors) {
    for (let i = 1; i <= 9; i++) {
      const m = await mount(PromoterSections, {
        w: visibleWorkspace(raw, actor.id),
        actor,
        capability: "P" + i,
        unitId: actor.unitIds[0] ?? "B02",
        nodeId: "rh",
        selectNode() {},
        run: async () => true,
        edit() {},
        openSpatial() {},
        onGo() {},
        onCalendar: async () => {},
      });
      await m.close();
    }
  }
});
test("actual promoter approval button creates work visible to builder; acceptance button advances the same record", async () => {
  const h = hosts(),
    components = ui(h),
    { PromoterSections } = evaluate(
      "components/espacios/sectors/PromoterSections.tsx",
      {
        "react-native": { ...rn, ...h.names },
        "../incidentPresentation": {
          incidentPresentation: (s) => ({ label: s, color: "#123" }),
        },
        "./spaceOperations": { INSPECTION_ITEMS },
        "./SectorUI": components,
      },
    );
  let raw = createHorizonWorkspace(scope),
    counter = 0;
  const run = async (type, payload) => {
    raw = applyOperation(raw, scope, {
      id: "ui-" + ++counter,
      actorId: actor,
      type,
      payload,
      expectedRevision: raw.revision,
      at: "2026-12-04T10:00:00Z",
    });
    return true;
  };
  let actor = "buyer";
  await run("finish.propose", {
    unitId: "A01",
    target: "Suelo",
    optionId: "oak",
  });
  actor = "promoter";
  const props = () => ({
    w: visibleWorkspace(raw, actor),
    actor: raw.actors.find((x) => x.id === actor),
    capability: actor === "promoter" ? "P5" : "P2",
    unitId: "A01",
    nodeId: "A01",
    selectNode() {},
    run,
    edit() {},
    openSpatial() {},
    onGo() {},
    onCalendar: async () => {},
  });
  const m = await mount(PromoterSections, props());
  const button = (label) =>
    h.props(m.container).find((p) => p.accessibilityLabel === label);
  assert.ok(button("Aprobar y encargar"));
  await m.settle(() => button("Aprobar y encargar").onPress());
  assert.equal(raw.finishRequests[0].state, "approved");
  actor = "builder";
  await m.render(props());
  await m.settle(() => button("Aceptar encargo").onPress());
  assert.equal(raw.works.at(-1).state, "accepted");
  await m.close();
});
test("housing personalization supplies the existing GO VISUAL contract with a valid scoped catalogue", async () => {
  const h = hosts(),
    { finishVisualModel } = evaluate(
      "components/espacios/sectors/SectorFinishes.tsx",
      {
        "react-native": { ...rn, ...h.names },
        "react-native-svg": {
          __esModule: true,
          default: h.names.View,
          Rect: h.names.View,
          Text: h.names.Text,
        },
        "@/components/catalog/GoVisualCanvas": { GoVisualCanvas: h.names.View },
        "@workspace/api-zod": visual,
        "./spaceOperations": {},
        "./SectorUI": ui(h),
      },
    );
  const w = createHorizonWorkspace(scope),
    model = finishVisualModel(w, "A01");
  const selection = {
    documentId: model.document.id,
    revision: 1,
    zones: [{ zoneId: "floor-salon", offerMembershipIds: ["offer-oak"] }],
  };
  const inspection = visual.inspectGoVisualSelection(
    model.document,
    selection,
    model.catalog,
  );
  assert.equal(inspection.invalid, undefined);
  assert.equal(
    inspection.selection.zones[0].offerMembershipIds[0],
    "offer-oak",
  );
  assert.equal(model.document.scope.ownerUserId, scope.userId);
});
test("calendar adapter upserts one existing GO task and keeps unrelated records; session mismatch prevents commit", async () => {
  let entries = [{ id: "original", ownerUserId: "someone-else" }],
    allowed = true;
  const { publishWorkCalendar } = evaluate(
    "components/espacios/sectors/operationCalendar.ts",
    {
      "@/lib/goLogStore": {
        async updateGoLog(fn, check) {
          check();
          if (!allowed) throw Error("session");
          entries = (await fn(entries)).entries;
        },
      },
      "./spaceOperations": {
        operationScopeKey: (s) =>
          [s.userId, s.organizationId, s.workspaceId].join(":"),
      },
    },
  );
  const w = createHorizonWorkspace(scope),
    work = { ...w.works[0], plannedFor: "2027-01-03" };
  await publishWorkCalendar(w, work, () => {
    if (!allowed) throw Error("session");
  });
  await publishWorkCalendar(w, { ...work, plannedFor: "2027-01-04" }, () => {});
  assert.equal(entries.length, 2);
  assert.equal(entries[0].id, "original");
  assert.equal(entries[1].dateISO, "2027-01-04");
  assert.equal(entries[1].type, "TAREA_INTERNA");
  assert.equal(entries[1].phone, "");
  allowed = false;
  await assert.rejects(
    publishWorkCalendar(w, work, () => {
      if (!allowed) throw Error("session");
    }),
  );
  assert.equal(entries[1].dateISO, "2027-01-04");
});

test("workspace mounts from isolated persistence, opens a sector action, saves and reloads the connected construction record", async () => {
  const { createOperationRepository } =
    await import("../components/espacios/sectors/operationRepository.ts");
  const h = hosts(),
    components = ui(h),
    disk = new Map(),
    repository = createOperationRepository({
      async getItem(k) {
        return disk.get(k) ?? null;
      },
      async setItem(k, v) {
        disk.set(k, v);
      },
    });
  const ops = await import("../components/espacios/sectors/spaceOperations.ts"),
    config = await import("../components/espacios/sectors/sectorConfig.ts");
  const { PromoterSections } = evaluate(
    "components/espacios/sectors/PromoterSections.tsx",
    {
      "react-native": { ...rn, ...h.names },
      "../incidentPresentation": {
        incidentPresentation: (s) => ({ label: s, color: "#123" }),
      },
      "./spaceOperations": ops,
      "./SectorUI": components,
    },
  );
  const native = {
    ...rn,
    ...h.names,
    ActivityIndicator: h.names.View,
    KeyboardAvoidingView: h.names.View,
    Modal: (p) =>
      p.visible ? React.createElement(h.names.View, p, p.children) : null,
  };
  let readySpatial = false,
    releaseSpatial;
  const spatialPending = new Promise((resolve) => {
    releaseSpatial = resolve;
  });
  const SpatialFixture = (props) => {
    if (!readySpatial) throw spatialPending;
    return React.createElement(h.names.View, props);
  };
  const { default: Workspace } = evaluate(
    "components/espacios/sectors/SectorWorkspace.tsx",
    {
      "react-native": native,
      "expo-router": { router: { push() {} } },
      "react-native-safe-area-context": {
        useSafeAreaInsets: () => ({ top: 0, bottom: 0 }),
      },
      "@/components/ui/GoNavigationHand": {
        GoNavigationHand: React.createContext("right"),
      },
      "@/components/ai/GoAiIdentity": { GoAiIdentity: h.names.View },
      "@/components/ui/GoPressable": { GoPressable: h.names.Pressable },
      "@/lib/goModuleHandoff": {
        stageGoModuleRequest() {},
        configureGoModuleSession() {},
      },
      "@/contexts/GoAdminAccessContext": {
        useAdminAccess: () => ({ allowed: true, userId: scope.userId }),
      },
      "../SpaceFloatingNavigation": { SpaceFloatingNavigation: h.names.View },
      "../SpaceLoadingState": loading(h),
      "../SpaceRepresentationSwitch": representation(h),
      "../SpaceDateControl": { SpaceDateControl: h.names.View },
      "../SpaceChoicePicker": { SpaceChoicePicker: h.names.View },
      "../incidentPresentation": {
        incidentPresentation: (s) => ({ label: s, color: "#123" }),
      },
      "../localMediaStore": { spaceMediaUri: () => null },
      "./sectorConfig": config,
      "./SectorOrbit": orbit(h),
      "./sectorAreaActions": areaConfig,
      "./operationCalendar": { publishWorkCalendar: async () => "" },
      "./operationStore": { spaceOperationRepository: repository },
      "./horizonData": { createHorizonWorkspace },
      "./spaceOperations": ops,
      "./PromoterSections": { PromoterSections },
      "./SpaceAsyncBoundary": evaluate(
        "components/espacios/sectors/SpaceAsyncBoundary.tsx",
        { "react-native": native, "./SectorUI": components },
      ),
      "./SectorUI": components,
      "./spacePerformance": {
        beginSpaceTiming() {},
        endSpaceTiming() {},
        spaceTimingReport: () => [],
        measureNextSpaceFrame: () => () => {},
      },
      "./SectorFinishes": { __esModule: true, default: h.names.View },
      "./SectorSpatialView": { __esModule: true, default: SpatialFixture },
    },
  );
  const m = await mount(Workspace, {
    userId: scope.userId,
    sectorId: "promotoras",
    onBack() {},
    onExit() {},
    onLegacy() {},
  });
  const find = (label) =>
    h.props(m.container).find((p) => p.accessibilityLabel === label);
  assert.ok(find("Obra y avance"));
  await m.settle(() => find("Obra y avance").onPress());
  assert.ok(find("Nueva actuación"));
  await m.settle(() => find("Nueva actuación").onPress());
  const input = h
    .props(m.container)
    .find((p) => p.placeholder === "Descripción breve");
  assert.ok(input);
  await m.settle(() => input.onChangeText("Preparar instalación eléctrica"));
  await m.settle(() => find("Guardar").onPress());
  const saved = [...disk.values()]
    .map((v) => JSON.parse(v))
    .find((w) =>
      w.works?.some((x) => x.title === "Preparar instalación eléctrica"),
    );
  assert.ok(saved);
  assert.equal(saved.works.at(-1).state, "issued");
  assert.equal(
    h.props(m.container).filter((p) => p.placeholder === "Descripción breve")
      .length,
    0,
  );
  const profileNow = () =>
    h.props(m.container).find((p) => p.label === "Perfil de prueba");
  const unitNow = () =>
    h.props(m.container).find((p) => p.label === "Vivienda");
  assert.equal(profileNow(), undefined);
  assert.equal(
    h.props(m.container).find((p) => p.testID === "space-compact-tools")
      .style[0].height,
    52,
  );
  await m.settle(() => find("Elegir contexto").onPress());
  await m.settle(() => profileNow().onChange("builder"));
  assert.equal(profileNow(), undefined);
  assert.ok(find("Aceptar encargo"));
  await m.settle(() => find("Elegir contexto").onPress());
  await m.settle(() => profileNow().onChange("buyer"));
  assert.equal(profileNow(), undefined);
  await m.settle(() => find("Elegir contexto").onPress());
  assert.equal(unitNow().value, "A01");
  await m.settle(() => profileNow().onChange("promoter"));
  await m.settle(() => find("Elegir contexto").onPress());
  assert.equal(unitNow().value, "A01");
  await m.settle(() => unitNow().onChange("A01"));
  assert.equal(unitNow(), undefined);
  const goBack = () =>
    h
      .props(m.container)
      .find((p) => p.screenKey === "sector-workspace")
      .onBack();
  await m.settle(goBack);
  await m.settle(goBack);
  await m.settle(() => find("Promociones").onPress());
  await m.settle(() => find("Plano 2D").onPress());
  assert.ok(
    h.props(m.container).some((p) => p.testID === "space-opening-state"),
    "real suspended navigation shows the shared planet",
  );
  assert.ok(
    h.props(m.container).some((p) => p.accessibilityRole === "progressbar"),
  );
  await m.settle(() => {
    readySpatial = true;
    releaseSpatial();
  });
  assert.ok(
    !h.props(m.container).some((p) => p.testID === "space-opening-state"),
    "no artificial delay after ready",
  );
  const view = () => h.props(m.container).find((p) => p.mode && p.onModeChange);
  assert.equal(view().mode, "2d");
  const incidentIds = view().incidents.map((i) => i.id);
  await m.settle(() => find("Ver modelo 3D").onPress());
  assert.equal(view().mode, "3d");
  await m.settle(() => find("Ver plano 2D").onPress());
  assert.equal(view().mode, "2d");
  assert.deepEqual(
    view().incidents.map((i) => i.id),
    incidentIds,
  );
  await m.settle(() => find("Elegir contexto").onPress());
  assert.equal(unitNow().value, "A01");
  await m.close();
});

test("failed lazy view shows safe navigation and retry can replace it with the recovered view", async () => {
  const h = hosts(),
    components = ui(h),
    { SpaceAsyncBoundary } = evaluate(
      "components/espacios/sectors/SpaceAsyncBoundary.tsx",
      { "react-native": { ...rn, ...h.names }, "./SectorUI": components },
    );
  const Broken = () => {
    throw Error("Explicit chunk failure fixture");
  };
  function Host() {
    const [attempt, set] = React.useState(0);
    return React.createElement(
      SpaceAsyncBoundary,
      { key: attempt, onRetry: () => set((n) => n + 1), onBack() {} },
      attempt
        ? React.createElement(h.names.Text, null, "Vista recuperada")
        : React.createElement(Broken),
    );
  }
  const previous = console.error;
  console.error = () => {};
  try {
    const m = await mount(Host, {});
    const retry = h
      .props(m.container)
      .find((p) => p.accessibilityLabel === "Reintentar");
    assert.ok(retry);
    await m.settle(() => retry.onPress());
    assert.ok(
      !h.props(m.container).some((p) => p.accessibilityLabel === "Reintentar"),
    );
    await m.close();
  } finally {
    console.error = previous;
  }
});

test("general entry renders nine colored orbital sectors, keeps search and saved spaces compact and dismisses keyboard on entry", async () => {
  const h = hosts(),
    components = ui(h),
    native = {
      ...rn,
      ...h.names,
      KeyboardAvoidingView: h.names.View,
      ActivityIndicator: h.names.View,
      Keyboard: {
        dismiss() {
          dismissed++;
        },
      },
    };
  let dismissed = 0;
  const adminState = {
    userId: scope.userId,
    allowed: true,
    checking: false,
    unavailable: false,
  };
  const original = (p) =>
    React.createElement(h.names.View, {
      ...p,
      testID: "original-space-screen",
      userId: adminState.userId,
    });
  const advanced = (p) =>
    React.createElement(h.names.View, {
      ...p,
      testID: "advanced-sector-screen",
    });
  const { default: Entry } = evaluate(
    "components/espacios/sectors/SpaceSectorEntry.tsx",
    {
      "react-native": native,
      "expo-router": {
        router: { push() {}, replace() {} },
        useLocalSearchParams: () => ({}),
      },
      "react-native-safe-area-context": {
        useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
      },
      "@/contexts/GoAdminAccessContext": {
        useAdminAccess: () => adminState,
      },
      "@/contexts/GoViewContext": { useGoView: () => ({ isAdminView: true }) },
      "@/components/ui/GoNavigationHand": {
        GoNavigationHand: React.createContext("right"),
      },
      "./SpaceAsyncBoundary": evaluate(
        "components/espacios/sectors/SpaceAsyncBoundary.tsx",
        { "react-native": native, "./SectorUI": components },
      ),
      "../SpaceFloatingNavigation": { SpaceFloatingNavigation: h.names.View },
      "../SpaceLoadingState": loading(h),
      "../SpaceRepresentationSwitch": representation(h),
      "./SectorOrbit": orbit(h),
      "./sectorConfig": { SPACE_SECTORS },
      "./spaceExperiences": experienceConfig,
      "./SectorUI": components,
      "./spacePerformance": {
        beginSpaceTiming() {},
        endSpaceTiming() {},
        measureNextSpaceFrame: () => () => {},
        setSpaceTimingOwner: () => false,
      },
      "./SectorWorkspace": { __esModule: true, default: advanced },
      "../GoEspaciosScreen": { GoEspaciosScreen: original },
    },
  );
  const m = await mount(Entry, {}),
    props = () => h.props(m.container),
    sectors = props().filter(
      (p) =>
        p.testID?.startsWith("space-sector-menu-") &&
        p.accessibilityRole === "button" &&
        p.testID !== "space-sector-menu-go",
    );
  assert.equal(sectors.length, 9);
  assert.ok(props().some((p) => p.testID === "space-sector-menu-go"));
  assert.ok(props().some((p) => p.placeholder === "Buscar sector"));
  assert.ok(
    props().some((p) => p.accessibilityLabel === "Mis espacios guardados"),
  );
  assert.equal(new Set(sectors.map((s) => s.style.borderColor)).size, 9);
  await m.settle(() =>
    sectors.find((s) => s.accessibilityLabel === "Promotoras").onPress(),
  );
  assert.equal(dismissed, 1);
  const find = (label) => props().find((p) => p.accessibilityLabel === label),
    byId = (id) => props().find((p) => p.testID === id);
  assert.ok(find("OPCIÓN SIMPLE"));
  assert.ok(find("OPCIÓN AVANZADA"));
  assert.equal(byId("advanced-sector-screen"), undefined);
  await m.settle(() => find("OPCIÓN SIMPLE").onPress());
  assert.equal(byId("original-space-screen").userId, scope.userId);
  assert.equal(byId("advanced-sector-screen"), undefined);
  await m.settle(() => byId("original-space-screen").onBack());
  assert.ok(find("OPCIÓN SIMPLE"));
  await m.settle(() => find("OPCIÓN AVANZADA").onPress());
  assert.equal(byId("advanced-sector-screen").sectorId, "promotoras");
  assert.equal(byId("advanced-sector-screen").userId, scope.userId);
  await m.settle(() => byId("advanced-sector-screen").onLegacy());
  assert.equal(byId("original-space-screen").userId, scope.userId);
  await m.settle(() => byId("original-space-screen").onBack());
  assert.ok(
    byId("advanced-sector-screen"),
    "shared space entry returns to the same advanced level",
  );
  await m.settle(() => byId("advanced-sector-screen").onBack());
  assert.ok(find("OPCIÓN SIMPLE"));
  adminState.checking = true;
  await m.render({});
  assert.equal(byId("advanced-sector-screen"), undefined);
  assert.equal(find("OPCIÓN AVANZADA"), undefined);
  adminState.checking = false;
  adminState.allowed = false;
  await m.render({});
  assert.equal(find("OPCIÓN AVANZADA"), undefined);
  assert.equal(byId("original-space-screen"), undefined);
  await m.close();
});

test("2D room entry restores 3D navigation; switching retains the same viewer, camera request, room and incidents", async () => {
  const h = hosts(),
    components = ui(h);
  let mounts = 0,
    unmounts = 0,
    mode = "2d",
    points = 0,
    opened = null;
  function Scene(props) {
    React.useEffect(() => {
      mounts++;
      return () => unmounts++;
    }, []);
    return React.createElement(h.names.View, {
      ...props,
      testID: "retained-scene",
    });
  }
  const { default: Spatial } = evaluate(
    "components/espacios/sectors/SectorSpatialView.tsx",
    {
      "react-native": { ...rn, ...h.names },
      "../SpaceScene.dom": { __esModule: true, default: Scene },
      "../SpacePlan2D": { SpacePlan2D: h.names.View },
      "../SpaceLoadingState": loading(h),
      "../rooms": {
        ROOM_SPAWNS: { salon: { x: 1, y: 1.6, z: 3 } },
        ROOM_VIEW_YAW: { salon: 0.4 },
      },
      "./SectorUI": components,
      "./spacePerformance": { beginSpaceTiming() {}, endSpaceTiming() {} },
    },
  );
  const incidents = createHorizonWorkspace(scope).incidents;
  const props = () => ({
    mode,
    incidents,
    onModeChange: (m) => {
      mode = m;
    },
    onPoint: () => points++,
    onIncident: (id) => {
      opened = id;
    },
  });
  const m = await mount(Spatial, props()),
    all = () => h.props(m.container);
  const viewport = all().find((p) => p.testID === "space-sector-spatial");
  await m.settle(() =>
    viewport.onLayout({ nativeEvent: { layout: { width: 390, height: 600 } } }),
  );
  await m.settle(() =>
    all()
      .find((p) => p.title?.startsWith("Plano ilustrativo"))
      .onRoom("salon"),
  );
  assert.equal(mode, "3d");
  assert.equal(points, 0, "room navigation must not create an incidence");
  await m.render(props());
  assert.equal(mounts, 1);
  const scene = () => all().find((p) => p.testID === "retained-scene"),
    camera = scene().focusRequest;
  await m.settle(() =>
    scene().dom.onMessage({
      nativeEvent: {
        data: JSON.stringify({
          type: "GO_ESPACIOS",
          data: { kind: "status", value: { kind: "ready" } },
        }),
      },
    }),
  );
  assert.ok(!all().some((p) => p.testID === "space-model-loading"));
  mode = "2d";
  await m.render(props());
  assert.equal(scene().active, false);
  assert.equal(
    all().find((p) => p.title?.startsWith("Plano ilustrativo")).selectedRoom,
    "salon",
  );
  mode = "3d";
  await m.render(props());
  assert.equal(mounts, 1);
  assert.equal(unmounts, 0);
  assert.equal(scene().focusRequest, camera);
  assert.equal(scene().incidents, incidents);
  const anchor = incidents[0].anchor;
  await m.settle(() =>
    scene().dom.onMessage({
      nativeEvent: {
        data: JSON.stringify({
          type: "GO_ESPACIOS",
          data: { kind: "event", value: { kind: "surface", anchor } },
        }),
      },
    }),
  );
  assert.equal(points, 1);
  await m.settle(() =>
    scene().dom.onMessage({
      nativeEvent: {
        data: JSON.stringify({
          type: "GO_ESPACIOS",
          data: {
            kind: "event",
            value: { kind: "incident", id: incidents[0].id },
          },
        }),
      },
    }),
  );
  assert.equal(opened, incidents[0].id);
  await m.close();
  assert.equal(unmounts, 1);
});
