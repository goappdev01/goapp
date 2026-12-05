import test from "node:test";
import assert from "node:assert/strict";
import {
  applyOperation,
  visibleWorkspace,
  operationScopeKey,
  validCivilDate,
} from "../components/espacios/sectors/spaceOperations.ts";
import {
  createHorizonWorkspace,
  exampleAnchor,
} from "../components/espacios/sectors/horizonData.ts";
import { createOperationRepository } from "../components/espacios/sectors/operationRepository.ts";
import { SPACE_SECTORS } from "../components/espacios/sectors/sectorConfig.ts";
const scope = {
  userId: "owner-A",
  organizationId: "dev-company",
  workspaceId: "horizon",
};
const at = "2026-12-04T10:00:00.000Z";
function session() {
  let state = createHorizonWorkspace(scope),
    counter = 0;
  return {
    get state() {
      return state;
    },
    run(actorId, type, payload = {}) {
      state = applyOperation(state, scope, {
        id: "command-" + ++counter,
        actorId,
        type,
        payload,
        expectedRevision: state.revision,
        at,
      });
      return state;
    },
  };
}
const command = (w, id, type, payload = {}, actorId = "promoter") => ({
  id,
  actorId,
  type,
  payload,
  expectedRevision: w.revision,
  at,
});
test("nine configured sectors expose exactly81 distinct working capability identifiers", () => {
  assert.equal(SPACE_SECTORS.length, 9);
  const ids = SPACE_SECTORS.flatMap((s) => s.capabilities.map((c) => c.id));
  assert.equal(ids.length, 81);
  assert.equal(new Set(ids).size, 81);
  assert.ok(
    SPACE_SECTORS.every((s) =>
      s.capabilities.every((c) => c.label && c.information && c.actions),
    ),
  );
});
test("same graph supports blocks floors units rooms and all parties, without duplicating a unit by role", () => {
  const w = createHorizonWorkspace(scope);
  assert.equal(w.nodes.filter((n) => n.kind === "building").length, 2);
  assert.equal(w.nodes.filter((n) => n.kind === "unit").length, 6);
  assert.equal(w.nodes.filter((n) => n.kind === "room").length, 36);
  assert.equal(new Set(w.nodes.map((n) => n.id)).size, w.nodes.length);
});
test("buyer selection -> promoter approval -> builder execution/evidence -> promoter verification -> buyer sees result", () => {
  const s = session();
  s.run("buyer", "finish.propose", {
    unitId: "A01",
    target: "Suelo del salón",
    optionId: "oak",
  });
  const f = s.state.finishRequests[0];
  assert.equal(
    visibleWorkspace(s.state, "promoter").finishRequests[0].state,
    "proposed",
  );
  s.run("promoter", "finish.approve", {
    finishId: f.id,
    responsibleId: "builder",
  });
  const work = s.state.works.find((w) => w.finishId === f.id);
  s.run("builder", "work.accept", { workId: work.id });
  s.run("builder", "work.start", { workId: work.id });
  s.run("builder", "work.complete", {
    workId: work.id,
    evidence: "Fotografía y revisión del suelo colocado.",
  });
  assert.equal(s.state.finishRequests[0].state, "approved");
  s.run("promoter", "work.review", { workId: work.id, accepted: true });
  assert.equal(
    visibleWorkspace(s.state, "buyer").finishRequests[0].state,
    "installed",
  );
  assert.equal(s.state.events.length, 6);
});
test("roles cannot approve their own buyer selection or builder result", () => {
  const s = session();
  s.run("buyer", "finish.propose", {
    unitId: "A01",
    target: "Suelo",
    optionId: "stone",
  });
  const before = JSON.stringify(s.state);
  assert.throws(() =>
    s.run("buyer", "finish.approve", {
      finishId: s.state.finishRequests[0].id,
      responsibleId: "builder",
    }),
  );
  assert.equal(JSON.stringify(s.state), before);
});
test("red remains red after creating an encargo, yellow requires executor acceptance, green explicit verification and resolution", () => {
  const s = session();
  s.run("buyer", "issue.create", {
    unitId: "A01",
    anchor: exampleAnchor(),
    title: "Puerta no cierra",
  });
  const id = s.state.incidents.at(-1).id;
  s.run("promoter", "issue.assign", { issueId: id, responsibleId: "builder" });
  assert.equal(s.state.incidents.at(-1).status, "pendiente");
  const work = s.state.works.at(-1);
  assert.throws(() =>
    s.run("buyer", "issue.resolve", { issueId: id, confirmed: true }),
  );
  s.run("builder", "work.accept", { workId: work.id });
  assert.equal(s.state.incidents.at(-1).status, "en_proceso");
  s.run("builder", "work.start", { workId: work.id });
  s.run("builder", "work.complete", {
    workId: work.id,
    evidence: "Bisagra ajustada",
  });
  assert.equal(s.state.incidents.at(-1).status, "en_proceso");
  s.run("promoter", "work.review", { workId: work.id, accepted: true });
  assert.equal(s.state.incidents.at(-1).status, "en_proceso");
  s.run("buyer", "issue.resolve", { issueId: id, confirmed: true });
  assert.equal(s.state.incidents.at(-1).status, "resuelta");
  s.run("buyer", "issue.reopen", { issueId: id });
  assert.equal(s.state.incidents.at(-1).status, "reabierta");
  assert.equal(s.state.incidents.at(-1).resolvedAt, null);
  assert.ok(s.state.incidents.at(-1).history.length > 3);
});
test("original fixture and unrelated incidents/coordinates are immutable during operations", () => {
  const base = createHorizonWorkspace(scope),
    saved = JSON.stringify(base);
  const next = applyOperation(
    base,
    scope,
    command(base, "new", "issue.create", {
      unitId: "B02",
      title: "Nueva observación",
      anchor: exampleAnchor(),
    }),
  );
  assert.equal(JSON.stringify(base), saved);
  assert.deepEqual(next.incidents[0], base.incidents[0]);
  assert.deepEqual(next.incidents.at(-1).anchor, exampleAnchor());
});
test("invalid anchors and cross-account photographs are rejected without saving", () => {
  const s = session();
  assert.throws(() =>
    s.run("promoter", "issue.create", {
      unitId: "B02",
      title: "Fallo",
      anchor: {},
    }),
  );
  assert.throws(() =>
    s.run("promoter", "issue.create", {
      unitId: "B02",
      title: "Fallo",
      anchor: exampleAnchor(),
      attachment: {
        fileKey: "go-espacios-demo/other/image.jpg",
        kind: "photo",
        bytes: 100,
      },
    }),
  );
});
test("inspection cannot be submitted with unchecked elements; failures do not count as conformity", () => {
  const s = session();
  s.run("promoter", "inspection.create", { unitId: "B02" });
  const id = s.state.inspections.at(-1).id;
  assert.throws(() =>
    s.run("promoter", "inspection.submit", { inspectionId: id }),
  );
  for (const item of [
    "Puertas y ventanas",
    "Suelos y paredes",
    "Electricidad",
    "Fontanería",
    "Equipamiento",
  ])
    s.run("promoter", "inspection.check", {
      inspectionId: id,
      item,
      passed: item !== "Fontanería",
    });
  s.run("promoter", "inspection.submit", { inspectionId: id });
  assert.equal(s.state.inspections.at(-1).checks["Fontanería"], "fail");
  assert.equal(s.state.inspections.at(-1).state, "submitted");
});
test("two agencies may request a unit; only one reservation may be confirmed", () => {
  const s = session();
  s.run("agency", "commercial.request", { unitId: "B00", kind: "reservation" });
  s.run("agency-2", "commercial.request", {
    unitId: "B00",
    kind: "reservation",
  });
  s.run("promoter", "commercial.confirm", {
    requestId: s.state.commercial[0].id,
  });
  assert.throws(
    () =>
      s.run("promoter", "commercial.confirm", {
        requestId: s.state.commercial[1].id,
      }),
    /reserva confirmada/,
  );
  assert.equal(visibleWorkspace(s.state, "agency").commercial.length, 1);
  assert.equal(
    visibleWorkspace(s.state, "agency-2").commercial[0].actorId,
    "agency-2",
  );
});
test("agency cannot inspect private technical records, buyer sees only own units and documents", () => {
  const w = createHorizonWorkspace(scope),
    a = visibleWorkspace(w, "agency"),
    b = visibleWorkspace(w, "buyer");
  assert.equal(a.incidents.length, 0);
  assert.equal(a.works.length, 0);
  assert.equal(Object.keys(a.issueUnits).length, 0);
  assert.ok(a.documents.every((d) => ["plan", "qualities"].includes(d.type)));
  assert.ok(
    b.nodes
      .filter((n) => n.kind === "unit")
      .every((n) => ["A01", "A02"].includes(n.id)),
  );
  assert.ok(b.documents.every((d) => ["A01", "A02"].includes(d.unitId)));
});
test("delivery requires document scope and buyer confirmation; missing required record blocks", () => {
  const s = session();
  s.run("promoter", "delivery.prepare", { unitId: "A01" });
  const id = s.state.deliveries.at(-1).id;
  s.run("promoter", "delivery.deliver", { deliveryId: id });
  assert.equal(s.state.deliveries.at(-1).state, "delivered");
  s.run("buyer", "delivery.receive", {
    deliveryId: id,
    observations: "Revisar manual",
  });
  assert.equal(s.state.deliveries.at(-1).state, "received");
  assert.equal(s.state.deliveries.at(-1).observations, "Revisar manual");
  const w = createHorizonWorkspace(scope);
  w.documents = w.documents.filter((d) => d.type !== "occupation");
  let next = applyOperation(
    w,
    scope,
    command(w, "d1", "delivery.prepare", { unitId: "A01" }),
  );
  assert.throws(
    () =>
      applyOperation(
        next,
        scope,
        command(next, "d2", "delivery.deliver", { deliveryId: "d1" }),
      ),
    /documentación/,
  );
});
test("post-sale uses the same canonical incident and accepted work cycle", () => {
  const s = session();
  s.run("buyer", "aftersales.create", {
    unitId: "A02",
    title: "Fuga después de entrega",
    anchor: exampleAnchor("cocina"),
  });
  const item = s.state.incidents.at(-1);
  assert.equal(item.category, "posventa");
  assert.equal(s.state.issueUnits[item.id], "A02");
  assert.equal(visibleWorkspace(s.state, "buyer").incidents.at(-1).id, item.id);
});
test("civil dates reject false leap days and preserve dates across year changes", () => {
  assert.equal(validCivilDate("2028-02-29"), true);
  assert.equal(validCivilDate("2026-02-29"), false);
  assert.equal(validCivilDate("2027-01-01"), true);
  const s = session();
  assert.throws(() =>
    s.run("promoter", "work.schedule", {
      workId: "rh-work-1",
      date: "2026-02-29",
    }),
  );
  s.run("promoter", "work.schedule", {
    workId: "rh-work-1",
    date: "2027-01-01",
  });
  assert.equal(s.state.works[0].plannedFor, "2027-01-01");
});
test("duplicate command is idempotent and stale revisions cannot overwrite changes", () => {
  const w = createHorizonWorkspace(scope),
    c = command(w, "once", "record.create", {
      sectorId: "promotoras",
      capabilityId: "P3",
      title: "Encargo",
      nodeId: "rh",
    }),
    next = applyOperation(w, scope, c);
  assert.equal(applyOperation(next, scope, c), next);
  assert.throws(
    () => applyOperation(next, scope, { ...c, id: "second" }),
    /recientes/,
  );
});
test("scope includes account organization and workspace, never silently adopts another dataset", () => {
  const w = createHorizonWorkspace(scope);
  for (const field of ["userId", "organizationId", "workspaceId"]) {
    const other = { ...scope, [field]: "other" };
    assert.notEqual(operationScopeKey(scope), operationScopeKey(other));
    assert.throws(() =>
      applyOperation(w, other, command(w, "x", "record.create", {})),
    );
  }
});
function storage() {
  const data = new Map();
  let fail = false;
  return {
    data,
    get fail() {
      return fail;
    },
    set fail(v) {
      fail = v;
    },
    async getItem(k) {
      return data.get(k) ?? null;
    },
    async setItem(k, v) {
      if (fail) throw Error("Disk full");
      data.set(k, v);
    },
  };
}
test("repository commits before publishing, survives reopening and preserves failed save", async () => {
  const disk = storage(),
    repo = createOperationRepository(disk);
  const w = await repo.initialize(scope, () => createHorizonWorkspace(scope));
  const c = command(w, "saved", "record.create", {
    sectorId: "promotoras",
    capabilityId: "P3",
    title: "Proveedor",
    nodeId: "rh",
  });
  await repo.dispatch(scope, c);
  const reopened = createOperationRepository(disk);
  assert.equal((await reopened.load(scope)).records[0].title, "Proveedor");
  disk.fail = true;
  const old = JSON.stringify(repo.snapshot(scope));
  await assert.rejects(
    repo.dispatch(
      scope,
      command(repo.snapshot(scope), "failed", "record.create", {
        sectorId: "promotoras",
        capabilityId: "P3",
        title: "No debe aparecer",
        nodeId: "rh",
      }),
    ),
  );
  assert.equal(JSON.stringify(repo.snapshot(scope)), old);
});
test("parallel changes do not lose updates; stale command is rejected and retry may apply safely", async () => {
  const disk = storage(),
    repo = createOperationRepository(disk),
    w = await repo.initialize(scope, () => createHorizonWorkspace(scope));
  const payload = {
    sectorId: "promotoras",
    capabilityId: "P3",
    title: "Encargo",
    nodeId: "rh",
  };
  const r = await Promise.allSettled([
    repo.dispatch(scope, command(w, "one", "record.create", payload)),
    repo.dispatch(scope, command(w, "two", "record.create", payload)),
  ]);
  assert.equal(r.filter((x) => x.status === "fulfilled").length, 1);
  assert.equal(repo.snapshot(scope).records.length, 1);
  await repo.dispatch(
    scope,
    command(repo.snapshot(scope), "two", "record.create", payload),
  );
  assert.equal(repo.snapshot(scope).records.length, 2);
});
test("invalid stored data remains untouched and initialization never replaces it", async () => {
  const disk = storage(),
    key = "go_space_operations_dev_v1:" + operationScopeKey(scope);
  disk.data.set(key, '{"schemaVersion":100,"private":"keep"}');
  const repo = createOperationRepository(disk);
  await assert.rejects(
    repo.initialize(scope, () => createHorizonWorkspace(scope)),
  );
  assert.equal(disk.data.get(key), '{"schemaVersion":100,"private":"keep"}');
});
test("all81 capabilities can store related operational records through the same command", () => {
  const s = session();
  for (const sector of SPACE_SECTORS)
    for (const cap of sector.capabilities)
      s.run("promoter", "record.create", {
        sectorId: sector.id,
        capabilityId: cap.id,
        title: cap.label,
        nodeId: "rh",
      });
  assert.equal(s.state.records.length, 81);
  assert.equal(s.state.events.length, 81);
});

test("professional scope restricts the executor and the visible work list", () => {
  const s = session();
  s.run("promoter", "work.create", {
    unitId: "A01",
    title: "Instalación eléctrica",
    responsibleId: "builder-e",
  });
  const work = s.state.works.at(-1);
  assert.throws(() => s.run("builder-f", "work.accept", { workId: work.id }));
  assert.throws(() =>
    s.run("builder-e", "work.create", {
      unitId: "A00",
      title: "Otro ámbito",
      responsibleId: "builder-e",
    }),
  );
  assert.ok(
    visibleWorkspace(s.state, "builder-e").works.every(
      (w) => w.responsibleId === "builder-e",
    ),
  );
  s.run("builder-e", "work.accept", { workId: work.id });
  assert.equal(s.state.works.at(-1).state, "accepted");
});
test("reopened issue cannot be resolved using the verification from the previous repair", () => {
  const s = session();
  s.run("promoter", "issue.reopen", { issueId: "rh-issue-2" });
  assert.throws(
    () =>
      s.run("promoter", "issue.resolve", {
        issueId: "rh-issue-2",
        confirmed: true,
      }),
    /comprobarse/,
  );
});
test("own photo metadata survives issue creation and persistence without changing the source anchor", () => {
  const s = session(),
    photo = {
      id: "photo1",
      kind: "photo",
      phase: "after",
      fileKey: "go-espacios-demo/owner-A/photo1.jpg",
      name: "Evidencia.jpg",
      mimeType: "image/jpeg",
      bytes: 12000,
      createdAt: at,
    };
  s.run("buyer", "issue.create", {
    unitId: "A01",
    anchor: exampleAnchor(),
    title: "Puerta",
    attachment: photo,
  });
  assert.deepEqual(s.state.incidents.at(-1).attachments, [photo]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(s.state)).incidents.at(-1).anchor,
    exampleAnchor(),
  );
});
test("unknown actor or an unconfigured sector capability cannot create records", () => {
  const s = session();
  assert.throws(() =>
    s.run("unknown", "record.create", {
      sectorId: "promotoras",
      capabilityId: "P1",
      nodeId: "rh",
      title: "No",
    }),
  );
  assert.throws(() =>
    s.run("promoter", "record.create", {
      sectorId: "promotoras",
      capabilityId: "H1",
      nodeId: "rh",
      title: "No",
    }),
  );
});

test("new spatial nodes are durable domain records and do not replace the original tree", () => {
  const s = session(),
    before = s.state.nodes.length;
  s.run("promoter", "node.create", {
    parentId: "block-A",
    childKind: "unit",
    name: "Vivienda adicional",
  });
  const n = s.state.nodes.at(-1);
  assert.equal(n.parentId, "block-A");
  assert.equal(n.kind, "unit");
  assert.equal(s.state.nodes.length, before + 1);
  assert.throws(() =>
    s.run("buyer", "node.create", {
      parentId: "A01",
      childKind: "room",
      name: "Otra estancia",
    }),
  );
  s.run("promoter", "issue.create", {
    unitId: n.id,
    title: "Observación inicial",
    anchor: exampleAnchor(),
  });
  assert.equal(s.state.issueUnits[s.state.incidents.at(-1).id], n.id);
});
test("an uncertain write is confirmed by reading its command receipt, not duplicated or announced prematurely", async () => {
  const disk = storage(),
    repo = createOperationRepository(disk),
    w = await repo.initialize(scope, () => createHorizonWorkspace(scope));
  const original = disk.setItem;
  let once = true;
  disk.setItem = async (k, v) => {
    await original(k, v);
    if (once) {
      once = false;
      throw Error("Acknowledgement lost");
    }
  };
  const c = command(w, "uncertain", "record.create", {
    sectorId: "promotoras",
    capabilityId: "P3",
    title: "Un solo registro",
    nodeId: "rh",
  });
  const confirmed = await repo.dispatch(scope, c);
  assert.equal(confirmed.records.length, 1);
  assert.ok(confirmed.appliedCommands.includes(c.id));
  await repo.dispatch(scope, c);
  assert.equal(repo.snapshot(scope).records.length, 1);
});
