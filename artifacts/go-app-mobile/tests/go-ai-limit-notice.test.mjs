import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url), ts = require("typescript");
const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
function load(file, modules = {}, globals = {}) {
  const context = { exports: {}, ...globals, require: name => {
    assert.ok(name in modules, "Unexpected dependency: " + name);
    return modules[name];
  }};
  vm.runInNewContext(ts.transpileModule(read(file), { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React, esModuleInterop: true,
  }}).outputText, context);
  return context.exports;
}
const { translations } = load("i18n/translations.ts"), colors = load("constants/colors.ts").default;
const { generateTesoTheme } = load("theme/tesoThemeEngine.ts");
const approved = {
  es: "GO IA puede cometer errores. Comprueba la información importante antes de tomar decisiones.",
  en: "GO AI can make mistakes. Check important information before making decisions.",
};
function fixture({ lang = "es", scheme = "light", theme = null, height = 844, platform = "ios" } = {}) {
  let state, cleanup, dependencies, effect, slots, now = 0, next = 0;
  const timers = new Map(), announcements = [];
  const react = {
    useId: () => "notice-unique",
    useState(initial) { state ??= initial; return [state, value => { state = typeof value === "function" ? value(state) : value; }]; },
    useEffect(callback, deps) {
      if (!dependencies || deps.some((value, i) => value !== dependencies[i])) { dependencies = deps; effect = callback; }
    },
    createElement: (type, props, ...children) => ({ type, props: { ...props, children } }),
  };
  const { GoAiLimitNotice } = load("components/booking-assistant/GoAiLimitNotice.tsx", {
    react, "react-native": {
      View: "View", Text: "Text", ScrollView: "ScrollView", Platform: { OS: platform },
      useColorScheme: () => scheme, useWindowDimensions: () => ({ height }),
      AccessibilityInfo: {
        announceForAccessibility: text => announcements.push({ text }),
        announceForAccessibilityWithOptions: (text, { queue }) => announcements.push({ text, queue }),
      },
    },
    "@expo/vector-icons": { Feather: "Icon" },
    "@/components/ui/GoPressable": { GoPressable: "Control" },
    "@/constants/colors": { default: colors, __esModule: true },
    "@/contexts/LanguageContext": { useLanguage: () => ({ lang, t: key => translations[lang][key] }) },
    "@/theme/TesoThemeContext": { useTesoThemeOptional: () => theme },
  }, {
    setTimeout: (callback, delay) => { timers.set(++next, { callback, at: now + delay }); return next; },
    clearTimeout: id => timers.delete(id),
  });

  function render(props = {}) {
    const draw = () => GoAiLimitNotice({ visible: true, ...props, children: value => { slots = value; } });
    draw();
    if (effect) { cleanup?.(); cleanup = effect(); effect = null; draw(); }
    return slots;
  }
  function advance(ms) {
    now += ms;
    for (const [id, timer] of timers) if (timer.at <= now) { timers.delete(id); timer.callback(); }
  }
  return { render, advance, timers, announcements };
}
const panel = slots => slots.notice.props.children[0];
const content = slots => panel(slots).props.children[0];
const message = slots => content(slots).props.children[0];

test("opening previews the approved text for exactly two seconds, with a persistent accessible header toggle and no spacer", () => {
  for (const lang of Object.keys(approved)) {
    const f = fixture({ lang });
    const first = f.render();
    assert.equal(message(first).props.children[0], approved[lang]);
    assert.equal(first.notice.props.style.position, "absolute");
    assert.equal(first.notice.props.style.top, 0);
    assert.equal(first.notice.props.pointerEvents, "none");
    assert.equal(first.notice.props.accessibilityElementsHidden, true);
    assert.equal(first.notice.props.importantForAccessibility, "no-hide-descendants");
    assert.equal(first.indicator.props.accessibilityRole, "button");
    assert.ok(first.indicator.props.style.minWidth >= 44 && first.indicator.props.style.minHeight >= 44);
    f.advance(1999); assert.ok(f.render().notice);
    f.advance(1); assert.equal(f.render().notice, null);
    assert.ok(f.render().indicator);
    assert.deepEqual(f.announcements, []);
  }
});

test("opening manually during or after the preview keeps full text available, announces it once and closes on the same focusable control", () => {
  for (const afterExpiry of [false, true]) {
    const f = fixture({ height: 320 });
    if (afterExpiry) { f.render(); f.advance(2000); }
    f.render().indicator.props.onPress();
    f.advance(5000);
    const opened = f.render();
    assert.equal(opened.indicator.props.accessibilityState.expanded, true);
    assert.equal(opened.indicator.props["aria-controls"], panel(opened).props.nativeID);
    assert.equal(opened.notice.props.accessibilityElementsHidden, false);
    assert.equal(content(opened).type, "ScrollView");
    assert.equal(content(opened).props.keyboardShouldPersistTaps, "always");
    assert.equal(message(opened).props.children[0], approved.es);
    assert.deepEqual(f.announcements, [{ text: approved.es, queue: true }]);
    opened.indicator.props.onPress();
    assert.equal(f.render().notice, null);
    assert.equal(f.render().indicator.props.accessibilityState.expanded, false);
  }
});

test("closing the screen cancels its timer and a new opening or entry resets the preview", () => {
  const f = fixture();
  f.render({ presentationKey: "compras" });
  f.advance(1200);
  assert.equal(f.render({ visible: false }).indicator, null);
  assert.equal(f.timers.size, 0);
  assert.ok(f.render({ presentationKey: "reservas" }).notice);
  f.advance(1200);
  assert.ok(f.render({ presentationKey: "reservas" }).notice);
  assert.ok(f.render({ presentationKey: "ayuda" }).notice);
  f.advance(1999);
  assert.ok(f.render({ presentationKey: "ayuda" }).notice);
  f.advance(1);
  assert.equal(f.render({ presentationKey: "ayuda" }).notice, null);
});

function luminance(hex) {
  const channels = hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
    .map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
}
test("the approved text wraps at full accessibility scale and retains contrast in light, dark and themed palettes", () => {
  const configs = [{ scheme: "light" }, { scheme: "dark" }];
  for (const category of ["BEAUTY", "WELLNESS", "HEALTH", "TECHNOLOGY"])
    configs.push({ theme: generateTesoTheme({ category, targetAge: "OLDER", targetGender: "NEUTRAL" }) });
  for (const config of configs) {
    const slots = fixture(config).render({ uiScale: "grande" });
    const text = message(slots);
    const values = [luminance(text.props.style.color), luminance(panel(slots).props.style.backgroundColor)].sort((a, b) => a - b);
    assert.ok((values[1] + 0.05) / (values[0] + 0.05) >= 4.5);
    assert.equal(text.props.allowFontScaling, true);
    assert.equal(text.props.maxFontSizeMultiplier, 0);
    assert.equal(text.props.numberOfLines, undefined);
    assert.equal(text.props.adjustsFontSizeToFit, undefined);
    assert.equal(text.props.style.fontSize, Math.round(15 * (config.theme?.typography.scale ?? 1)));
  }
});

test("chat, legacy and contextual variants reuse the header notice while preserving footer, privacy and approval controls", () => {
  const screen = read("components/booking-assistant/BookingAssistantScreen.tsx");
  assert.equal((screen.match(/<GoAiLimitNotice\b/g) || []).length, 1);
  assert.ok(screen.indexOf("{indicator}") < screen.indexOf("{notice}"));
  assert.ok(screen.indexOf("{notice}") < screen.indexOf('testID="assistant-conversation-viewport"'));
  assert.ok(screen.indexOf('testID="assistant-conversation-viewport"') < screen.indexOf('"support-assistant-composer"'));
  assert.match(screen, /protectedBottom=\{footerHeight\+\(keyboardVisible\?10:0\)\}/);
  assert.match(screen, /go-ai-processing-notice/);
  assert.match(screen, /onPress=\{\(\) => \{\s*voice.abort\(\);\s*void a.confirm\(\);/);
  assert.match(read("components/booking-assistant/CentralAssistant.tsx"), /requestCentralConsent/);
  assert.match(read("app/index.tsx"), /<GoAiLimitNotice visible=\{aiOpen\}/);
  for (const file of ["GOChatLegacyScreen", "notes/GoShoppingNote", "notes/GoNoteEditor", "empresa/CatalogUniversalEditor", "empresa/CatalogCategoryOrganizer"])
    assert.match(read(`components/${file}.tsx`), /<GoAiLimitNotice\b/);
  const terms = readFileSync(new URL("../../../docs/legal/go-ai-terms-draft.md", import.meta.url), "utf8");
  for (const text of Object.values(approved)) assert.ok(terms.includes(text));
  assert.match(terms, /Borrador pendiente de validación jurídica/);
});
