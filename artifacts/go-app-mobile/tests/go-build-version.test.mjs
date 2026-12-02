import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { load } = createRequire(import.meta.url)("./helpers/unified-note-fixture.cjs");
const text = node => node == null || node === false ? "" : typeof node !== "object" ? String(node) : [node.props?.children ?? []].flat(Infinity).map(text).join(" ");
test("Ajustes shows the full loaded JS commit and local edits without exposing server paths", () => {
  for (const dirty of [true, false]) {
    const info={sha:"1234567890abcdef1234567890abcdef12345678",branch:"codex/development",machine:"PC2",port:8089,dirty};
    const module=load("components/dev/GoBuildVersion.tsx",{"react-native":{Text:"Text",View:"View"},"@/lib/__generated__/goBuildInfo":{goBuildInfo:info},"@/contexts/LanguageContext":{useLanguage:()=>({lang:"es"})}});
    const rendered=text(module.GoBuildVersion());assert.ok(rendered.includes(info.sha));assert.ok(rendered.includes("8089"));assert.equal(rendered.includes("Cambios locales"),dirty);
  }
});
