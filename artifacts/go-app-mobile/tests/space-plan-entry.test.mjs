import { test } from 'node:test';
import assert from 'node:assert/strict';
import lifecycle from './helpers/react-lifecycle.cjs';

const { evaluate, React } = lifecycle;
const { SpaceEntryPanel } = evaluate('components/espacios/SpaceEntryPanel.tsx', {
  'react-native': { Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', View: 'View' },
  '@expo/vector-icons': { Feather: 'Feather' },
});

function find(node, testID) {
  if (!node || typeof node !== 'object') return null;
  if (node.props?.testID === testID) return node;
  for (const child of React.Children.toArray(node.props?.children)) {
    const match = find(child, testID);
    if (match) return match;
  }
  return null;
}

test('Planos offers 2D, demo 3D and private real reconstructions through their own actions', () => {
  const calls = [];
  const panel = SpaceEntryPanel({ section: 'plans', onPlan: () => calls.push('plan'),
    onModel: () => calls.push('model'), onRealistic: () => calls.push('realistic'),
    onCapture: () => calls.push('capture'), onHouse: () => calls.push('house') });
  for (const id of ['plan-2d', 'model-3d', 'realistic'])
    assert.ok(find(panel, `space-entry-${id}`), `${id} must be reachable`);
  find(panel, 'space-entry-plan-2d').props.onPress();
  find(panel, 'space-entry-model-3d').props.onPress();
  find(panel, 'space-entry-realistic').props.onPress();
  assert.deepEqual(calls, ['plan', 'model', 'realistic']);
});
