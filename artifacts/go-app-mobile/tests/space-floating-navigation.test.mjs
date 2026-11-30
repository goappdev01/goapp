import { test } from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';

const { evaluate, React } = lifecycle;
const { SpaceFloatingNavigation } = evaluate('components/espacios/SpaceFloatingNavigation.tsx', {
  'react-native': { View: 'View', useWindowDimensions: () => ({ width: 390, height: 844 }) },
  '@/components/ui/GoCloseButton': { GoCloseButton: 'GoCloseButton' },
  '@/components/ui/GoNavigationFloating': { GoNavigationFloating: 'GoNavigationFloating' },
  './spaceOrbit': { spaceLandingNavInset: () => 12 },
});

test('GO Espacios keeps one shared floating preference and clears the landing orbit by default', () => {
  const screens = ['landing', 'model', 'plans', 'capture', 'incident', 'incidents',
    'documents', 'notices', 'commercial', 'templates'];
  for (const screenKey of screens) {
    const calls = [];
    const pair = SpaceFloatingNavigation({ screenKey, onBack: () => calls.push('back'),
      onExit: () => calls.push('exit') });
    assert.equal(pair.type, 'GoNavigationFloating');
    assert.equal(pair.props.screenKey, 'go-espacios-landing-floor-v4');
    assert.equal(pair.props.buttonKey, 'navigation');
    assert.equal(pair.props.initialBottom, 0);
    assert.equal(pair.props.initialTop, undefined);
    assert.equal(pair.props.width, 64);
    assert.equal(pair.props.height, 138);
    assert.equal(pair.props.vertical, true);
    assert.equal(pair.props.allowUserOverlap, undefined);
    if (screenKey === 'landing') {
      assert.equal(pair.props.avoidRects.length, 1);
      const obstacle = pair.props.avoidRects[0];
      assert.ok(obstacle.x < 390 - pair.props.width);
      assert.ok(obstacle.y < 844 - pair.props.height);
    } else assert.equal(pair.props.avoidRects, undefined);
    const buttons = React.Children.toArray(pair.props.children.props.children);
    assert.deepEqual(buttons.map(button => button.props.level), ['panel', 'container']);
    buttons[0].props.onPress(); buttons[1].props.onPress();
    assert.deepEqual(calls, ['back', 'exit']);
  }
});
