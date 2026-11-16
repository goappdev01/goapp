import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import vm from 'node:vm';

const ts = createRequire(path.join(process.cwd(), 'package.json'))('typescript');
function load(file, imports = {}, extra = '') {
  const exports = {};
  const code = ts.transpileModule(readFileSync(file, 'utf8') + extra, { compilerOptions: {
    esModuleInterop: false, alwaysStrict: false, target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React,
  } }).outputText;
  vm.runInNewContext(code, { exports, require: name => imports[name] ?? {}, console, Set, Map });
  return exports;
}
const countries = load('utils/countryConfig.ts');
const translations = load('i18n/translations.ts').translations;
const stores = load('data/businessDemoStore.ts');
const fields = ['phone', 'mobile', 'whatsapp'];
const normalized = ['phoneE164', 'mobileE164', 'whatsappE164'];
const nodes = tree => !tree || typeof tree !== 'object' ? [] : [tree, ...(tree.children ?? []).flatMap(nodes)];
const text = tree => typeof tree === 'string' ? tree : (tree?.children ?? []).map(text).join('');
const byId = (tree, id) => { const node = nodes(tree).find(node => node.props.testID === id); assert.ok(node, id); return node; };
const style = node => Object.assign({}, ...[node.props.style].flat(Infinity).filter(Boolean));

async function fixture(saved = {}, viewport = { width: 390, height: 844, fontScale: 1 }, language = 'es') {
  const storage = new Map(), writes = [], alerts = [], focused = [], slots = [];
  let cursor = 0, effects = [];
  const makeStore = () => stores.createBusinessDemoStore({
    ownerUserId: '11111111-1111-4111-8111-111111111111', canUse: () => true,
    initialConfig: { businessName: 'Local contact test', address: '', services: [], plantillaItems: [], activeDays: [], completedSteps: [], countryCode: 'ES', ...saved },
    storage: { getItem: async key => storage.get(key) ?? null, setItem: async (key, value) => { writes.push(key); storage.set(key, value); } },
  });
  const store = makeStore(); await store.load();
  const react = {
    createElement: (type, props, ...children) => ({ type, props: props ?? {}, children: children.flat(Infinity) }),
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial;
      return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value; }];
    },
    useRef: initial => react.useState(() => ({ current: initial }))[0],
    useEffect(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((value, index) => !Object.is(value, slots[i][index]))) {
        slots[i] = deps; effects.push(fn);
      }
    },
  };
  const native = Object.fromEntries(['View', 'Text', 'TextInput', 'TouchableOpacity'].map(name => [name, name]));
  Object.assign(native, {
    StyleSheet: { create: value => value }, Dimensions: { get: () => viewport }, useWindowDimensions: () => viewport,
    NativeModules: { SettingsManager: { settings: { AppleLocale: 'en-ES' } } }, Alert: { alert: (...args) => alerts.push(args) },
  });
  const screen = load('components/empresa/EmpresaConfigScreen.tsx', {
    react: { default: react, ...react }, 'react-native': native, '@/utils/countryConfig': countries,
    '@expo/vector-icons': { Feather: 'Feather' },
    '@react-native-async-storage/async-storage': { default: { getItem: async () => null } },
    '@/contexts/LanguageContext': { useLanguage: () => ({ lang: language, t: key => translations[language][key] ?? key }) },
    '@/contexts/GoBusinessConfigContext': { useBusinessConfig: () => ({ config: store.getSnapshot().config, demo: store, updateConfig: patch => store.updateConfig(patch) }) },
    '@/contexts/OwnerBusinessDemoContext': { useOwnerBusinessDemo: () => ({}) },
  }, '\nexport { StepUbicacion };');
  const render = () => {
    cursor = 0; effects = [];
    const tree = screen.StepUbicacion({ onFocusField: input => focused.push(input) });
    effects.forEach(fn => fn()); return tree;
  };
  const settle = () => store.load(); // Drain the production store's queued writes.
  const choose = async (country, field = 'phone') => {
    byId(render(), 'business-contact-country-' + field).props.onPress();
    const option = alerts.at(-1)[2].find(option => option.text.includes(countries.COUNTRY_CONFIGS[country].countryName));
    assert.ok(option); option.onPress(); await settle();
  };
  return { render, choose, settle, store, writes, focused, screen, viewport, async reload() { const fresh = makeStore(); await fresh.load(); return fresh.getSnapshot().config; } };
}

test('each compact contact has its own inline country control and short identity, with no extra country row or WhatsApp notice', async () => {
  for (const width of [320, 375, 390, 430]) {
    const f = await fixture({}, { width, height: 844, fontScale: 1 });
    const tree = f.render();
    assert.equal(nodes(tree).filter(node => node.type === 'TouchableOpacity' && node.props.accessibilityRole === 'button').length, 3);
    fields.forEach((field, index) => {
      const card = byId(tree, 'business-contact-' + field), row = card.children[0];
      const country = byId(card, 'business-contact-country-' + field), input = byId(card, 'business-contact-number-' + field);
      assert.equal(row.children[1], input, 'number shares the identity and country row');
      assert.equal(row.children[0].children[1], country);
      assert.equal(text(row.children[0].children[0]), ['Fijo', 'Móvil', 'WhatsApp'][index]);
      assert.equal((text(card).match(/\+34/g) ?? []).length, 1);
      assert.match(text(country), /🇪🇸/);
      assert.ok(style(country).minHeight >= 44); assert.ok(style(input).minHeight >= 44);
      assert.ok(style(card).padding < 14); assert.ok(style(card).marginBottom < 12);
      assert.equal(input.props.keyboardType, 'phone-pad'); assert.equal(input.props.textContentType, 'telephoneNumber');
      assert.equal(input.props.autoComplete, 'tel'); assert.ok(input.props.accessibilityLabel);
      assert.equal(style(row).flexDirection, 'row'); assert.equal(style(row).flexWrap, 'wrap');
    });
    assert.doesNotMatch(text(tree), /Un formato válido|Cambiar contexto/);
  }
});

test('loading international contacts is read-only, displays the national digits once and keeps the focus/selection under native control', async () => {
  const saved = { phone: '+34 912 345 678', mobile: '0034 612345678', whatsapp: '+34 (712) 345-678', phoneE164: '+34912345678', mobileE164: '+34612345678', whatsappE164: '+34712345678' };
  const f = await fixture(saved), before = JSON.stringify(f.store.getSnapshot().config), writeCount = f.writes.length;
  let tree = f.render();
  for (const [index, field] of fields.entries()) {
    const input = byId(tree, 'business-contact-number-' + field);
    assert.equal(input.props.value, ['912345678', '612345678', '712345678'][index]);
    assert.equal(input.props.selection, undefined); assert.equal(input.props.onSelectionChange, undefined);
    const nativeInput = { field }; input.props.ref(nativeInput); input.props.onFocus();
    assert.equal(f.focused.at(-1), nativeInput);
  }
  assert.equal(JSON.stringify(f.store.getSnapshot().config), before); assert.equal(f.writes.length, writeCount);
  const input = byId(tree, 'business-contact-number-mobile'); await input.props.onChangeText('612945678'); await f.settle();
  tree = f.render(); assert.equal(byId(tree, 'business-contact-number-mobile').props.value, '612945678');
  await byId(tree, 'business-contact-number-mobile').props.onChangeText('61245678'); await f.settle();
  assert.equal(nodes(f.render()).filter(node => node.props.accessibilityRole === 'alert').length, 1);
  await byId(f.render(), 'business-contact-number-mobile').props.onChangeText('0034 612 345 678'); await f.settle();
  const reloaded = await f.reload();
  assert.equal(reloaded.mobile, '612345678'); assert.equal(reloaded.mobileE164, '+34612345678');
  assert.equal(reloaded.phone, saved.phone); assert.equal(reloaded.whatsapp, saved.whatsapp);
});

test('all three numbers preserve their existing validation, international saving and reload in each supported country', async () => {
  for (const [country, code, prefix, numbers] of [
    ['es', 'ES', '34', ['912345678', '612345678', '712345678']],
    ['us', 'US', '1', ['2025550100', '2025550101', '2025550102']],
    ['uk', 'GB', '44', ['2079460123', '7400123456', '7400123457']],
    ['fr', 'FR', '33', ['123456789', '612345678', '712345678']],
    ['br', 'BR', '55', ['1134567890', '11912345678', '11912345679']],
  ]) {
    const f = await fixture(); await f.choose(country, 'whatsapp');
    for (const [index, field] of fields.entries()) {
      const input = byId(f.render(), 'business-contact-number-' + field);
      await input.props.onChangeText('+' + prefix + ' ' + numbers[index]); await f.settle();
      const card = byId(f.render(), 'business-contact-' + field);
      assert.equal(byId(card, 'business-contact-number-' + field).props.value, numbers[index]);
      assert.equal(nodes(card).some(node => node.props.accessibilityRole === 'alert'), false);
    }
    const reloaded = await f.reload(); assert.equal(reloaded.countryCode, code);
    fields.forEach((field, index) => { assert.equal(reloaded[field], numbers[index]); assert.equal(reloaded[normalized[index]], '+' + prefix + numbers[index]); });
  }
});

test('each inline selector synchronizes all calling codes while preserving raw contacts and rejecting a mismatched international prefix', async () => {
  const saved = { phone: '2025550100', mobile: '2025550101', whatsapp: '2025550102' }, f = await fixture(saved);
  for (const field of fields) {
    await f.choose('us', field);
    fields.forEach((name, index) => {
      const card = byId(f.render(), 'business-contact-' + name);
      assert.match(text(byId(card, 'business-contact-country-' + name)), /\+1/);
      assert.equal(f.store.getSnapshot().config[name], saved[name]);
      assert.equal(f.store.getSnapshot().config[normalized[index]], '+1' + saved[name]);
    });
    await f.choose('es', field);
  }
  await byId(f.render(), 'business-contact-number-mobile').props.onChangeText('+1 2025550100'); await f.settle();
  assert.match(text(byId(f.render(), 'business-contact-mobile')), /prefijo no corresponde/);
  assert.equal((await f.reload()).mobileE164, '');
});

test('larger text reserves more number space and keeps natural wrapping and unconstrained control height', async () => {
  for (const language of ['es', 'en']) {
    const viewport = { width: 320, height: 568, fontScale: 1 }, f = await fixture({}, viewport, language);
    const initial = style(byId(f.render(), 'business-contact-number-whatsapp')).flexBasis;
    for (const scale of [1.5, 2, 3]) {
      viewport.fontScale = scale; const tree = f.render(), card = byId(tree, 'business-contact-whatsapp');
      const input = byId(card, 'business-contact-number-whatsapp'), country = byId(card, 'business-contact-country-whatsapp');
      assert.equal(style(input).flexBasis, initial * scale);
      for (const node of [card, country, input]) { assert.equal(style(node).height, undefined); assert.equal(style(node).overflow, undefined); }
      for (const node of nodes(card).filter(node => node.type === 'Text')) { assert.equal(node.props.numberOfLines, undefined); assert.notEqual(node.props.allowFontScaling, false); }
    }
  }
});
