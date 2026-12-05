import { readFileSync } from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {
  spaceSectorOrbitLayout,
  spaceOrbitLabelLines,
  spaceOrbitLayout,
  spaceOrbitPositions,
} from "../components/espacios/spaceOrbit.ts";
import { sectorAreaActions } from "../components/espacios/sectors/sectorAreaActions.ts";
import { SPACE_SECTORS } from "../components/espacios/sectors/sectorConfig.ts";
test("sector circles fit, retain48px minimum and avoid fixed-side navigation for300 viewport/count/hand combinations", () => {
  let cases = 0;
  for (const width of [320, 375, 390, 430, 768])
    for (const height of [340, 440, 620])
      for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
        for (const hand of ["left", "right"]) {
          const a = spaceSectorOrbitLayout(width, height, n, hand);
          cases++;
          assert.equal(a.positions.length, n);
          assert.ok(a.diameter >= 48);
          assert.ok(a.goDiameter >= a.diameter);
          assert.equal(a.navigationOverlap, 0);
          for (const p of a.positions) {
            assert.ok(p.x - a.diameter / 2 >= 0);
            assert.ok(p.x + a.diameter / 2 <= width);
            assert.ok(p.y - a.diameter / 2 >= 0);
            assert.ok(p.y + a.diameter / 2 <= a.stageHeight);
            assert.ok(
              Math.hypot(p.x - a.centerX, p.y - a.centerY) >=
                a.diameter / 2 + a.goDiameter / 2 + 4,
            );
          }
          for (let i = 0; i < n; i++)
            for (let j = i + 1; j < n; j++)
              assert.ok(
                Math.hypot(
                  a.positions[i].x - a.positions[j].x,
                  a.positions[i].y - a.positions[j].y,
                ) >=
                  a.diameter + 7,
              );
        }
  assert.equal(cases, 300);
});
test("all orbital labels retain whole words and do not leave a lone conjunction", () => {
  for (const sector of SPACE_SECTORS)
    for (const label of [
      sector.label,
      ...sector.capabilities.map((c) => c.label),
    ]) {
      const lines = spaceOrbitLabelLines(label);
      assert.equal(lines.join(" ").replace(/\s+/g, " "), label);
      assert.ok(lines.every((l) => !/^\s*[yeou]\s*$/i.test(l)));
    }
  assert.deepEqual(spaceOrbitLabelLines("Contratos y empresas"), [
    "Contratos y",
    "empresas",
  ]);
});
test("area menus contain only available callbacks and change their count with the participant role", () => {
  const ids = new Set([
    "plan",
    "model",
    "new-issue",
    "new-node",
    "new-work",
    "new-record",
    "new-visit",
    "new-inspection",
    "prepare-delivery",
    "reserve",
  ]);
  for (const sector of SPACE_SECTORS)
    for (const cap of sector.capabilities)
      for (const role of ["promoter", "builder", "agency", "buyer"]) {
        const actions = sectorAreaActions(cap.id, role);
        assert.ok(actions.length > 0);
        assert.equal(new Set(actions.map((x) => x.id)).size, actions.length);
        assert.ok(
          actions.every((a) => a.id.startsWith("view-") || ids.has(a.id)),
        );
      }
  assert.ok(
    !sectorAreaActions("P5", "builder").some((x) => x.id === "view-finishes"),
  );
  assert.ok(
    !sectorAreaActions("P8", "buyer").some((x) => x.id === "prepare-delivery"),
  );
});
test("new count-aware layout does not change the approved eight-orbit geometry", () => {
  const a = spaceOrbitLayout(390, 600);
  assert.equal(a.centerX, 195);
  assert.ok(a.goDiameter > a.diameter);
  assert.equal(
    a.radius,
    Math.min(169, Math.max(78, (390 - a.diameter - 8) / 2)),
  );
});

test("simple entry retains the exact original pre-sectorial geometry and eight actions from GitHub d0155b22",()=>{
const baseline=JSON.parse(readFileSync(new URL("./fixtures/space-simple-before-sectors-20261204.json",import.meta.url),"utf8"));
assert.equal(baseline.commit,"d0155b22");for(const item of baseline.cases){assert.deepEqual(spaceOrbitLayout(item.width,item.height),item.layout);const positions=spaceOrbitPositions(item.width,item.height);assert.equal(positions.find(p=>p.id==="documents").label,"Doc");assert.deepEqual(positions.map(p=>p.id==="documents"?{...p,label:"Documentos"}:p),item.positions);}
});
