import { test } from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';

const { evaluate, React } = lifecycle;
const { SpaceFloatingNavigation, spaceActionSideInset } = evaluate('components/espacios/SpaceFloatingNavigation.tsx', {
  'react-native': { View: 'View' },
  '../ui/GoKeyboardDismissControl': {GoKeyboardDismissControl:'GoKeyboardDismissControl'},
  '@/components/ui/GoCloseButton': { GoCloseButton: 'GoCloseButton' },
  '@/components/ui/GoNavigationFloating': { GoNavigationFloating: 'GoNavigationFloating' },
});

test('reference actions reserve only the handed navigation side, including landscape safe areas', () => {
  const insets = { left: 47, right: 24 };
  assert.deepEqual({ ...spaceActionSideInset('left', insets) }, { paddingLeft: 127 });
  assert.deepEqual({ ...spaceActionSideInset('right', insets) }, { paddingRight: 104 });
});

test('GO Espacios keeps a shared lower navigation pair locked to the preferred side', () => {
  const screens = ['landing', 'model', 'plans', 'capture', 'incident', 'incidents',
    'documents', 'notices', 'commercial', 'templates'];
  for (const screenKey of screens) {
    const calls = [];
    const surface = SpaceFloatingNavigation({ screenKey, onBack: () => calls.push('back'),
      onExit: () => calls.push('exit') });
    const pair=React.Children.toArray(surface.props.children).find(child=>child.type==='GoNavigationFloating');
    assert.ok(React.Children.toArray(surface.props.children).some(child=>child.type==='GoKeyboardDismissControl'));
    assert.equal(pair.type, 'GoNavigationFloating');
    assert.equal(pair.props.screenKey, 'go-espacios-navigation-v5');
    assert.equal(pair.props.buttonKey, 'navigation');
    assert.equal(pair.props.initialBottom, 0);
    assert.equal(pair.props.initialTop, undefined);
    assert.equal(pair.props.width, 64);
    assert.equal(pair.props.height, 138);
    assert.equal(pair.props.vertical, true);
    assert.equal(pair.props.lockToHandedSide, true);
    assert.equal(pair.props.initialRight, 8);
    assert.equal(pair.props.avoidRects, undefined);
    const buttons = React.Children.toArray(pair.props.children.props.children);
    assert.deepEqual(buttons.map(button => button.props.level), ['panel', 'container']);
    buttons[0].props.onPress(); buttons[1].props.onPress();
    assert.deepEqual(calls, ['back', 'exit']);
  }
});
