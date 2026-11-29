import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spaceOrbitLayout, spaceOrbitPositions } from '../components/espacios/spaceOrbit.ts';

test('the GO face is prominent on iPhone widths without covering any of the eight orbits', () => {
  for (const width of [280, 320, 390, 430]) {
    const layout = spaceOrbitLayout(width, 600);
    const oldSize = Math.min(116, Math.max(86, width * 0.28));
    assert.ok(layout.goDiameter >= oldSize * 1.25, `${width}px GO centre must visibly grow`);
    assert.ok(layout.goDiameter > layout.diameter, `${width}px GO centre must lead the hierarchy`);
    assert.ok(layout.goDiameter <= 174);
    for (const orbit of spaceOrbitPositions(width, 600)) {
      const separation = Math.hypot(orbit.x - layout.centerX, orbit.y - layout.centerY);
      assert.ok(separation + 1e-6 >= (layout.goDiameter + layout.diameter) / 2 + 8,
        `${width}px GO must leave ${orbit.label} clear and touchable`);
    }
  }
});
