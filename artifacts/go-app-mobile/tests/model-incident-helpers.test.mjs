import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from '../../api-server/node_modules/esbuild/lib/main.js';
const result = await build({ entryPoints: [fileURLToPath(new URL('../components/espacios/modelIncidentHelpers.ts', import.meta.url))],
  bundle: true, write: false, platform: 'node', format: 'esm' });
const { sameModelIncident, incidentPinColor, projectModelIncidentCalendar } = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString('base64')}`);

test('a saved receipt matches reordered jsonb without treating a changed point/photo/status as saved', () => {
  const record = { id: 'one', status: 'pendiente', plannedFor: undefined,
    point: { x: 1, y: 2, z: 3 }, attachments: [{ id: 'photo', bytes: 42 }] };
  assert.equal(sameModelIncident(record, { attachments: [{ bytes: 42, id: 'photo' }],
    point: { z: 3, y: 2, x: 1 }, status: 'pendiente', id: 'one' }), true);
  assert.equal(sameModelIncident(record, { ...record, status: 'resuelta' }), false);
  assert.equal(sameModelIncident(record, { ...record, point: { x: 1.00001, y: 2, z: 3 } }), false);
  assert.equal(sameModelIncident(record, { ...record, attachments: [{ id: 'other', bytes: 42 }] }), false);
  assert.equal(sameModelIncident(record, { ...record, plannedFor: null }), false);
});

test('resolved pins have their own colour while every open state stays pending', () => {
  for (const status of ['pendiente', 'asignada', 'en_proceso', 'reabierta'])
    assert.notEqual(incidentPinColor(status), incidentPinColor('resuelta'));
});

test('calendar follows a model incident through rescheduling, date removal, resolution and reopening without duplicates', () => {
  const record = { id: 'one', number: 1, title: 'Revisión', description: 'Punto real', status: 'pendiente', priority: 'media',
    plannedFor: '2026-12-03', anchor: { homeId: 'private-space', point: { x: 1, y: 2, z: 3 } } };
  const events = value => projectModelIncidentCalendar([{ space_id: 'private-id', record: value }], '2026-12-01', '2026-12-31');
  const initial = events(record); assert.equal(initial.length, 1);
  const moved = events({ ...record, plannedFor: '2026-12-04' });
  assert.equal(moved.length, 1); assert.equal(moved[0].id, initial[0].id); assert.equal(moved[0].dateISO, '2026-12-04');
  assert.deepEqual(moved[0].anchor, record.anchor);
  assert.deepEqual(events({ ...record, plannedFor: undefined }), []);
  assert.deepEqual(events({ ...record, status: 'resuelta' }), []);
  assert.equal(events({ ...record, status: 'reabierta' })[0].id, initial[0].id);
  const both = events({ ...record, dueOn: '2026-12-05' });
  assert.equal(new Set(both.map(event => event.id)).size, 2);
  assert.deepEqual(events({ ...record, plannedFor: '2027-01-01' }), []);
});
