import test from 'node:test';
import assert from 'node:assert/strict';
import { SPACE_CAPTURE_NAV_CLEARANCE, SPACE_CAPTURE_ORBIT_ACTIONS,
  spaceCaptureOrbitLayout, spaceCaptureOrbitPositions } from '../components/espacios/spaceOrbit.ts';

test('capture menu has only guided capture and camera, with no video-management duplicates', () => {
  assert.equal(SPACE_CAPTURE_ORBIT_ACTIONS.length, 2);
  assert.equal(new Set(SPACE_CAPTURE_ORBIT_ACTIONS.map(action => action.id)).size, 2);
  assert.ok(!SPACE_CAPTURE_ORBIT_ACTIONS.some(action => ['spaces', 'create', 'upload', 'videos', 'process'].includes(action.id)));
  assert.ok(SPACE_CAPTURE_NAV_CLEARANCE >= 64 * 2 + 10);
  for (const width of [280, 320, 390, 430]) {
    const layout = spaceCaptureOrbitLayout(width);
    const stations = spaceCaptureOrbitPositions(width);
    assert.equal(stations.length, 2);
    assert.ok(stations.every(item => item.x - layout.diameter / 2 >= 0
      && item.x + layout.diameter / 2 <= width));
    assert.ok(stations.every(item => item.y - layout.diameter / 2 >= 0
      && item.y + layout.diameter / 2 <= layout.minHeight));
    assert.ok(stations.every(item => Math.hypot(item.x - layout.centerX, item.y - layout.centerY) + 1e-6
      >= (layout.diameter + layout.goDiameter) / 2 + 8));
    for (let i = 0; i < stations.length; i++) for (let j = i + 1; j < stations.length; j++) {
      assert.ok(Math.hypot(stations[i].x - stations[j].x, stations[i].y - stations[j].y)
        >= layout.diameter + 4);
    }
  }
});
