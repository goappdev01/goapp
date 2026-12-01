import { test } from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';

const { evaluate, React } = lifecycle;
const { SpaceFloatingNavigation } = evaluate('components/espacios/SpaceFloatingNavigation.tsx', {
  'react-native': { View: 'View' },
  '@/components/ui/GoCloseButton': { GoCloseButton: 'GoCloseButton' },
  '@/components/ui/GoNavigationFloating': { GoNavigationFloating: 'GoNavigationFloating' },
});

test('GO Espacios keeps a shared lower navigation pair locked to the preferred side', () => {
  const screens = ['landing', 'model', 'plans', 'capture', 'incident', 'incidents',
    'documents', 'notices', 'commercial', 'templates'];
  for (const screenKey of screens) {
    const calls = [];
    const pair = SpaceFloatingNavigation({ screenKey, onBack: () => calls.push('back'),
      onExit: () => calls.push('exit') });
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
