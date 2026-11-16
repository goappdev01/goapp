import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import life from './helpers/react-lifecycle.cjs';

const { React, createRoot, document, evaluate } = life;
const flatten = style => Object.assign({}, ...[style].flat(Infinity).filter(Boolean));
const act = async callback => { await React.act(async () => { await callback(); }); };
const guidance = evaluate('utils/guidance.ts');
const i18n = evaluate('i18n/translations.ts');
const { translations } = i18n;

function fixture({ width = 390, os = 'ios', scheme = 'light' } = {}) {
  const rendered = [];
  const native = {
    ...life.rn,
    Platform: { OS: os },
    useColorScheme: () => scheme,
    Dimensions: { get: () => ({ width, height: 844 }) },
    PanResponder: { create: handlers => ({ panHandlers: handlers }) },
  };
  for (const name of ['View', 'Text', 'TouchableOpacity', 'TextInput', 'Modal']) {
    native[name] = props => {
      rendered.push({ name, props });
      return name === 'Modal' && !props.visible ? null : React.createElement('div', {}, props.children);
    };
  }
  return {
    native, rendered,
    latest: predicate => rendered.findLast(({ props }) => predicate(props))?.props,
    slider: () => rendered.findLast(({ props }) => props.testID === 'guidance-level-slider')?.props,
    ...evaluate('components/herramientas/GuidanceLevelSlider.tsx', { 'react-native': native }),
  };
}

test('guidance slider selects exactly nine levels at iPhone widths, contains its thumb and exposes accessible adjustments', async () => {
  for (const width of [320, 375, 390, 430]) {
    const f = fixture({ width }), host = document.createElement('div'), root = createRoot(host), changes = [];
    function App() {
      const [level, setLevel] = React.useState(5);
      return React.createElement(f.GuidanceLevelSlider, {
        value: level, label: 'NIVEL DE GUÍA VISUAL', valueText: `${level} · ${guidance.GUIDANCE_NAMES[level]}`,
        onChange: value => { changes.push(value); setLevel(value); },
      });
    }
    try {
      await act(() => root.render(React.createElement(App)));
      assert.equal(flatten(f.slider().style).height, 44);
      assert.equal(f.slider().accessible, true);
      assert.equal(f.slider().focusable, true);
      assert.equal(f.slider().accessibilityRole, 'adjustable');
      assert.equal(f.slider().accessibilityValue.min, 1);
      assert.equal(f.slider().accessibilityValue.max, 9);
      assert.equal(f.slider()['aria-valuemin'], 1);
      assert.equal(f.slider()['aria-valuemax'], 9);
      assert.equal(f.slider()['aria-orientation'], 'horizontal');
      await act(() => f.slider().onPanResponderGrant({ nativeEvent: { pageX: 30, locationX: 0 } }));
      assert.equal(changes.length, 0, 'Ignore touches before layout is measured');
      const trackWidth = width - 64;
      f.slider().onLayout({ nativeEvent: { layout: { width: trackWidth } } });
      const moveTo = async x => {
        // Deliberately give move.locationX a different origin, as a child target can.
        await act(() => f.slider().onPanResponderMove({ nativeEvent: { pageX: 30 + x, locationX: 1 } }));
      };
      for (let level = 1; level <= 9; level++) {
        await moveTo(12 + (trackWidth - 24) * (level - 1) / 8);
        assert.equal(f.slider().accessibilityValue.now, level);
        assert.equal(f.slider().accessibilityValue.text, `${level} · ${guidance.GUIDANCE_NAMES[level]}`);
        assert.equal(f.slider()['aria-valuenow'], level);
        assert.equal(f.slider()['aria-valuetext'], `${level} · ${guidance.GUIDANCE_NAMES[level]}`);
      }
      assert.deepEqual(changes.slice(0, 9), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
      await moveTo(trackWidth + 500);
      assert.equal(f.slider().accessibilityValue.now, 9);
      await moveTo(-500);
      assert.equal(f.slider().accessibilityValue.now, 1);
      const adjust = actionName => f.slider().onAccessibilityAction({ nativeEvent: { actionName } });
      await act(() => { adjust('increment'); adjust('increment'); });
      assert.equal(f.slider().accessibilityValue.now, 3, 'Rapid VoiceOver actions use the latest value');
      await act(() => adjust('decrement'));
      assert.equal(f.slider().accessibilityValue.now, 2);
      const count = changes.length;
      await act(() => adjust('activate'));
      assert.equal(changes.length, count, 'Unrelated accessibility actions do not change the level');
      await act(() => f.slider().onPanResponderGrant({ nativeEvent: { pageX: 300, locationX: trackWidth } }));
      assert.equal(f.slider().accessibilityValue.now, 9, 'Taps work as well as drags');
      await act(() => adjust('increment'));
      assert.equal(f.slider().accessibilityValue.now, 9);
      const position = f.latest(p => flatten(p.style).left === 12 && flatten(p.style).right === 12);
      assert.equal(flatten(position.style).height, 24, 'The thumb stays inside the track at both endpoints');
      assert.equal(f.slider().onMoveShouldSetPanResponder(null, { dx: 1, dy: 12 }), false);
      assert.equal(f.slider().onMoveShouldSetPanResponder(null, { dx: 12, dy: 1 }), true);
    } finally { await act(() => root.unmount()); }
  }
});

test('web keyboard changes guidance in single steps and honors both endpoints', async () => {
  const f = fixture({ os: 'web' }), host = document.createElement('div'), root = createRoot(host);
  function App() {
    const [value, onChange] = React.useState(5);
    return React.createElement(f.GuidanceLevelSlider, { value, onChange, label: 'Guide', valueText: String(value) });
  }
  try {
    await act(() => root.render(React.createElement(App)));
    for (const [key, expected] of [['ArrowRight', 6], ['ArrowUp', 7], ['ArrowLeft', 6], ['ArrowDown', 5], ['Home', 1], ['ArrowLeft', 1], ['End', 9], ['ArrowRight', 9], ['Tab', 9]]) {
      let prevented = false;
      await act(() => f.slider().onKeyDown({ nativeEvent: { key }, preventDefault: () => { prevented = true; } }));
      assert.equal(f.slider().accessibilityValue.now, expected);
      assert.equal(prevented, key !== 'Tab');
    }
  } finally { await act(() => root.unmount()); }
});

function panelFixture(options = {}) {
  const f = fixture(options), stored = new Map(), writes = [];
  const storage = {
    getItem: async key => stored.get(key) ?? null,
    setItem: async (key, value) => { stored.set(key, value); writes.push([key, value]); },
  };
  const dock = evaluate('hooks/useGoDockPreference.ts', { '@react-native-async-storage/async-storage': storage });
  const lang = options.lang ?? 'es';
  const { HerramientasPanel } = evaluate('components/herramientas/HerramientasPanel.tsx', {
    'react-native': f.native,
    './GuidanceLevelSlider': f,
    '@/hooks/useGoDockPreference': dock,
    '@/components/ui/GoNavigationAppearanceControl': { GoNavigationAppearanceControl: () => null },
    '@/components/ui/GoCloseButton': { GoCloseButton: () => null },
    '@/components/dev/GoDevPanel': { GoDevPanel: () => null },
    '../DraggableFAB': { DraggableFAB: ({ children }) => children },
    '@expo/vector-icons': { Feather: () => null },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 20, bottom: 16 }) },
    '@/contexts/LanguageContext': { useLanguage: () => ({ lang, setLang() {}, t: key => translations[lang][key] ?? key }) },
    '@/i18n/translations': i18n,
    'expo-haptics': { impactAsync: async () => {}, selectionAsync: async () => {}, ImpactFeedbackStyle: { Light: 'light' } },
    '@react-native-async-storage/async-storage': storage,
    '../../utils/guidance': guidance,
    '../../utils/countryConfig': evaluate('utils/countryConfig.ts'),
  });
  return { ...f, HerramientasPanel, stored, storage, writes };
}

const panelProps = {
  visible: true, onClose() {}, handedness: 'right', toggleHandedness() {}, uiScale: 'estandar', setUiScale() {},
  userGoPhoneDraft: '', setUserGoPhoneDraft() {}, phoneGoSaved: false, commitUserPhone() {}, demoSelfSend: false,
  setDemoSelfSend() {}, shakeAiEnabled: true, setShakeAiEnabled() {}, shakeAiSensitivity: 'media', setShakeAiSensitivity() {},
  shakeAiAction: 'abrir', setShakeAiAction() {}, calBgDensity: 'auto', setCalBgDensity() {}, calBgDayNightMode: 'claro',
  setCalBgDayNightMode() {}, calConfigVisible: true, setCalConfigVisible() {}, showToast() {},
  userMarket: 'es', setUserMarket() {}, userRegion: '', setUserRegion() {},
};

test('real tools callbacks persist the selected base level across panel close/reopen and app remount, with adaptation unchanged', async () => {
  const f = panelFixture(), host = document.createElement('div');
  let root = createRoot(host);
  // Exercise the existing app hydration code instead of duplicating its storage logic.
  const app = readFileSync(new URL('../app/index.tsx', import.meta.url), 'utf8');
  const hydration = app.match(/AsyncStorage.getItem\("go_guidance_level_v1"\)[\s\S]*?\.catch\(\(\) => \{\}\);/)?.[0];
  assert.ok(hydration);
  const restore = new Function('AsyncStorage', 'setGuidanceLevel', `return ${hydration}`);
  function App({ visible = true, boost = 2 }) {
    const [level, setLevel] = React.useState(5);
    React.useEffect(() => { void restore(f.storage, setLevel); }, []);
    return React.createElement(f.HerramientasPanel, {
      ...panelProps, visible, guidanceLevel: level, setGuidanceLevel: setLevel,
      autoBoost: boost, effectiveGuidanceLevel: Math.min(9, level + boost),
    });
  }
  function App({ visible = true, boost = 2 }) {
    const [level, setLevel] = React.useState(5);
    React.useEffect(() => { void restore(f.storage, setLevel); }, []);
    return React.createElement(f.HerramientasPanel, {
      ...panelProps, visible, guidanceLevel: level, setGuidanceLevel: setLevel,
      autoBoost: boost, effectiveGuidanceLevel: Math.min(9, level + boost),
    });
  }
  try {
    await act(() => root.render(React.createElement(App)));
    assert.match(host.textContent, /Muy guiado · Adaptado automáticamente desde nivel 5/);
    assert.match(host.textContent, /5 \/ 9/);
    assert.equal(f.rendered.some(({ name, props }) => name === 'TouchableOpacity' && typeof props.children === 'number'), false);
    await act(() => f.slider().onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    assert.equal(f.stored.get('go_guidance_level_v1'), '6');
    assert.match(host.textContent, /6 \/ 9/);
    assert.match(host.textContent, /Aprendizaje completo · Adaptado automáticamente desde nivel 6/);
    await act(() => root.render(React.createElement(App, { visible: false })));
    assert.equal(host.textContent, '');
    await act(() => root.render(React.createElement(App)));
    assert.equal(f.slider().accessibilityValue.now, 6);
    await act(() => root.unmount());
    root = createRoot(host);
    await act(() => root.render(React.createElement(App, { boost: 0 })));
    assert.equal(f.slider().accessibilityValue.now, 6);
    assert.match(host.textContent, /Guiado — GO se adapta a lo que necesitas/);
    assert.deepEqual(f.writes.filter(([key]) => key === 'go_guidance_level_v1'), [['go_guidance_level_v1', '6']]);
  } finally { await act(() => root.unmount()); }
});

const luminance = color => {
  const rgb = color.slice(1).match(/../g).map(value => parseInt(value, 16) / 255)
    .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
};
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);

test('tools text and placeholders have at least 4.5:1 contrast on light surfaces in either system appearance; disabled languages stay distinct', async () => {
  for (const scheme of ['light', 'dark']) {
    for (const lang of ['es', 'en']) {
      const f = panelFixture({ scheme, lang }), host = document.createElement('div'), root = createRoot(host);
      try {
        await act(() => root.render(React.createElement(f.HerramientasPanel, {
          ...panelProps, guidanceLevel: 8, setGuidanceLevel() {}, autoBoost: 0, effectiveGuidanceLevel: 8,
        })));
        const hasText = node => node === translations[lang].language || (React.isValidElement(node) && React.Children.toArray(node.props.children).some(hasText));
        const language = f.latest(p => p.onPress && React.Children.toArray(p.children).some(hasText));
        await act(() => language.onPress());
        const colors = new Set(f.rendered.filter(({ name }) => name === 'Text').map(({ props }) => flatten(props.style).color).filter(Boolean));
        const backgrounds = ['#FFFFFF', '#F5F3EF', '#F7F8FA', '#FAFBFF', '#EDF2F8', '#F9F3EB'];
        for (const color of colors) {
          for (const background of backgrounds) assert.ok(contrast(color, background) >= 4.5, `${color} on ${background}`);
        }
        for (const { name, props } of f.rendered) {
          if (name === 'TextInput') assert.ok(contrast(props.placeholderTextColor, '#F7F8FA') >= 4.5);
        }
        assert.ok(f.rendered.some(({ props }) => flatten(props.style).opacity === .32), 'Disabled language appearance is retained');
        assert.equal(f.slider().accessibilityValue.text, `8 · ${lang === 'en' ? guidance.GUIDANCE_NAMES_EN[8] : guidance.GUIDANCE_NAMES[8]}`);
      } finally { await act(() => root.unmount()); }
    }
  }
});
