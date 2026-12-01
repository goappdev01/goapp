import test from 'node:test';
import assert from 'node:assert/strict';
import { SPACE_CAPTURE_NAV_CLEARANCE, SPACE_CAPTURE_ORBIT_ACTIONS,
  spaceCaptureOrbitLayout, spaceCaptureOrbitPositions } from '../components/espacios/spaceOrbit.ts';

test('capture menu has six clear touch targets around GO and reserves the floating navigation edge', () => {
  assert.equal(SPACE_CAPTURE_ORBIT_ACTIONS.length, 6);
  assert.equal(new Set(SPACE_CAPTURE_ORBIT_ACTIONS.map(action => action.id)).size, 6);
  assert.ok(SPACE_CAPTURE_NAV_CLEARANCE >= 64 * 2 + 10);
  for (const width of [280, 320, 390, 430]) {
    const layout = spaceCaptureOrbitLayout(width);
    const stations = spaceCaptureOrbitPositions(width);
    assert.equal(stations.length, 6);
    assert.ok(stations.every(item => item.x - layout.diameter / 2 >= 0
      && item.x + layout.diameter / 2 <= width));
    assert.ok(stations.every(item => item.y - layout.diameter / 2 >= 0
      && item.y + layout.diameter / 2 <= layout.minHeight));
    assert.ok(stations.every(item => Math.hypot(item.x - layout.centerX, item.y - layout.centerY)
      >= (layout.diameter + layout.goDiameter) / 2 + 8));
    for (let i = 0; i < stations.length; i++) for (let j = i + 1; j < stations.length; j++) {
      assert.ok(Math.hypot(stations[i].x - stations[j].x, stations[i].y - stations[j].y)
        >= layout.diameter + 4);
    }
  }
});
