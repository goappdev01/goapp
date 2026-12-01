import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildHouse } from '../houseScene.ts';
import { ROOM_SPAWNS } from '../rooms.ts';
import { landingEspaciosPlacement } from '../../landing/landingEspaciosPlacement.ts';
import { compactLandingOrbit } from '../../landing/landingLowerArc.ts';
import { LANDING_SATELLITE_DEGREES, landingFourthLevelSize } from '../../landing/landingResponsiveLayout.ts';
import { SPACE_LANDING_BOTTOM_PADDING, spaceLandingNavInset, spaceActionView, spaceBackView, spaceOrbitLayout, spaceOrbitPositions } from '../spaceOrbit.ts';
import { spaceCalendarEvents } from '../spaceCalendarEvents.ts';
import { canTransferMeshAnchor, demoAnchorContract, validSpatialAnchor } from '../spaceAssetContract.ts';
import { validatePreparedSpaceAction } from '../spaceAiContract.ts';
import { captureQueueKey, pendingCaptureItems, validCaptureItem } from '../spaceCaptureQueue.ts';
import { createIncident, updateIncident, changeIncidentStatus, deriveSpaceNotices,
  filterIncidents, incidentCounters, pendingCalendar, validDate, validateIncidentDates } from '../incidentWorkflow.ts';
import { emptyCommercialDemo, validatePlan, contractable, snapshotTerms,
  theoreticalMargin } from '../commercialDemo.ts';
import { createSpaceIncidentRepository } from '../incidentRepositoryCore.ts';
import { createSpaceReferenceStore } from '../spaceReferenceStoreCore.ts';
import { assignTemplate, blankDefinition, duplicateTemplate, emptyTemplateState,
  reviseTemplate, validateCustomValues, validateTemplate, validateTemplateTransition } from '../sectorTemplates.ts';
import { createSectorTemplateStore } from '../sectorTemplateStoreCore.ts';

globalThis.document = { createElement: () => ({ width: 256, height: 256,
  getContext: () => ({ fillRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {} }) }) };

test('private video queue rejects other accounts and resumes only unconfirmed uploads', () => {
  const user = '11111111-1111-4111-8111-111111111111';
  const space = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const otherSpace = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  assert.equal(captureQueueKey(user, space), `go_espacios_capture_pending_v1:${user}:${space}`);
  assert.notEqual(captureQueueKey(user, space), captureQueueKey(user, otherSpace));
  assert.notEqual(captureQueueKey(user, space),
    captureQueueKey('22222222-2222-4222-8222-222222222222', space));
  assert.equal(captureQueueKey(user, 'aaaaaaaa-aaaa-4aaa-aaaaaaaaaaaa'), null);
  const item = { id: 'capture-1', kind: 'video', phase: null, mimeType: 'video/mp4', bytes: 200,
    fileKey: `go-espacios-demo/${user}/capture-1.mp4`, name: 'Salón', createdAt: '2026-11-29T10:00:00Z' };
  const other = { ...item, id: 'capture-2', fileKey: `go-espacios-demo/${user}/capture-2.mp4` };
  assert.equal(validCaptureItem(user, item), true);
  assert.equal(validCaptureItem('22222222-2222-4222-8222-222222222222', item), false);
  assert.equal(validCaptureItem(user, { ...item, bytes: 84_700_000 }), true);
  assert.equal(validCaptureItem(user, { ...item, bytes: 120_000_001 }), false);
  assert.equal(validCaptureItem(user, { ...item, fileKey: '../capture-1.mp4' }), false);
  assert.deepEqual(pendingCaptureItems([item, other], [item]).map(row => row.id), ['capture-2']);
});

test('internal GO Espacios landing fits eight full-size stations and the GO center on narrow phones', () => {
  for (const width of [280, 320, 390, 430]) {
    const layout = spaceOrbitLayout(width, 600);
    const stations = spaceOrbitPositions(width, 600);
    const diameter = layout.diameter;
    assert.equal(stations.length, 8);
    assert.ok(stations.every(item => item.x >= diameter / 2 && item.x <= width - diameter / 2));
    assert.ok(stations.every(item => item.y >= diameter / 2 && item.y + diameter / 2 <= 600));
    assert.ok(layout.centerY > 300, 'the orbital center remains in the lower half');
    assert.ok(Math.abs(600 - Math.max(...stations.map(item => item.y + diameter / 2)) - 16) < 0.01);
    assert.ok(stations.every(item => Math.hypot(item.x - layout.centerX, item.y - layout.centerY)
      >= (diameter + layout.goDiameter) / 2 + 8));
    for (let i = 0; i < stations.length; i++) for (let j = i + 1; j < stations.length; j++) {
      assert.ok(Math.hypot(stations[i].x - stations[j].x, stations[i].y - stations[j].y) >= diameter + 4);
    }
  }
});

test('short screens scroll the whole orbit without shrinking its touch circles', () => {
  for (const width of [280, 320, 390, 430]) {
    const height = 320;
    const layout = spaceOrbitLayout(width, height);
    const stations = spaceOrbitPositions(width, height);
    assert.ok(stations.every(item => item.y - layout.diameter / 2 >= 0));
    const contentHeight = Math.max(height, layout.minHeight);
    assert.ok(stations.every(item => item.y + layout.diameter / 2 <= contentHeight));
    assert.ok(Math.abs(contentHeight - Math.max(...stations.map(item => item.y + layout.diameter / 2)) - 16) < 0.01);
  }
});

test('the Landing orbit reaches the safe-area floor while floating controls leave most of every orbit touchable', () => {
  const header = 86, safeTop = 44, safeBottom = 34, navSize = 64, navGap = 10;
  for (const width of [280, 320, 390, 430]) for (const screenHeight of [568, 667, 844]) {
    const visibleHeight = screenHeight - safeTop - safeBottom - header;
    const orbitHeight = Math.max(visibleHeight - SPACE_LANDING_BOTTOM_PADDING,
      spaceOrbitLayout(width, 0).minHeight);
    const layout = spaceOrbitLayout(width, orbitHeight);
    const scrollOffset = Math.max(0, orbitHeight - (visibleHeight - SPACE_LANDING_BOTTOM_PADDING));
    const stations = spaceOrbitPositions(width, orbitHeight);
    const navTop = screenHeight - safeBottom - (navSize * 2 + navGap);
    const lowestEdge = Math.max(...stations.map(item => safeTop + header + item.y - scrollOffset + layout.diameter / 2));
    assert.ok(Math.abs(lowestEdge - (screenHeight - safeBottom - 16)) < .01);
    for (const navLeft of [spaceLandingNavInset(width), width - spaceLandingNavInset(width) - navSize]) for (const item of stations) {
      const x = item.x, y = safeTop + header + item.y - scrollOffset;
      const covered = (px, py) => px >= navLeft - 2 && px <= navLeft + navSize + 2 &&
        ((py >= navTop - 2 && py <= navTop + navSize + 2) ||
          (py >= navTop + navSize + navGap - 2 && py <= screenHeight - safeBottom + 2));
      assert.equal(covered(x, y), false, `${item.label} center must stay touchable`);
      let total = 0, free = 0;
      for (let dx = -layout.diameter / 2; dx <= layout.diameter / 2; dx += 2)
        for (let dy = -layout.diameter / 2; dy <= layout.diameter / 2; dy += 2)
          if (dx * dx + dy * dy <= (layout.diameter / 2) ** 2) {
            total++;
            if (!covered(x + dx, y + dy)) free++;
          }
      assert.ok(free / total > .55, `${width}x${screenHeight}: most of ${item.label} must stay free`);
    }
  }
});

test('internal landing opens the existing destinations and back returns every inner view to it', () => {
  assert.equal(spaceActionView('home'), 'spaces');
  assert.equal(spaceActionView('plan'), 'plans');
  assert.equal(spaceActionView('photos'), 'photos');
  for (const view of ['spaces', 'plans', 'model', 'plan', 'photos'])
    assert.equal(spaceBackView(view), 'landing');
  assert.equal(spaceBackView('landing'), 'go');
  for (const action of ['incidents', 'calendar', 'documents', 'notices', 'admin'])
    assert.equal(spaceActionView(action), null);
});

test('space documents keep their category and account isolation across reopening', async () => {
  const memory = new Map();
  const storage = { getItem: async key => memory.get(key) ?? null,
    setItem: async (key, value) => { memory.set(key, value); } };
  const owner = '11111111-1111-4111-8111-111111111111';
  const attachment = { id: 'manual-1', kind: 'document', phase: null,
    fileKey: `go-espacios-demo/${owner}/manual-1.pdf`, name: 'Manual.pdf',
    mimeType: 'application/pdf', bytes: 120, createdAt: '2026-11-29T10:00:00Z' };
  const store = createSpaceReferenceStore(storage);
  await store.save(owner, [{ usage: 'document', documentType: 'manual', attachment }]);
  assert.deepEqual((await createSpaceReferenceStore(storage).load(owner))[0].documentType, 'manual');
  assert.deepEqual(await store.load('22222222-2222-4222-8222-222222222222'), []);
  await assert.rejects(store.save(owner, [{ usage: 'document', documentType: 'manual',
    attachment: { ...attachment, fileKey: 'go-espacios-demo/another/manual-1.pdf' } }]));
  await assert.rejects(store.save(owner, [{ usage: 'document', documentType: 'unknown', attachment }]));
});

test('incident calendar projection reprograms stable IDs and removes resolved entries', () => {
  const anchor = { homeId: 'go-espacios-demo-home', roomId: 'salon', surfaceId: 'pared',
    point: { x: 1, y: 1, z: 1 }, normal: { x: 0, y: 0, z: 1 },
    camera: { position: { x: 1, y: 1, z: 2 }, yaw: 0, pitch: 0 }, modelVersion: 'go-espacios-home-v1' };
  const draft = { title: 'Pintar', description: 'Grieta', category: 'acabados', priority: 'media',
    status: 'pendiente', responsibleId: null, plannedFor: '2026-11-30', dueOn: '2026-12-06' };
  const incident = createIncident(anchor, 1, draft, '2026-11-28T10:00:00Z');
  const scope = { spaceId: anchor.homeId, businessId: null };
  const first = spaceCalendarEvents([incident], scope);
  assert.equal(first.length, 2);
  assert.equal(new Set(first.map(item => item.id)).size, 2);
  const edited = updateIncident(incident, { ...draft, plannedFor: '2026-12-01' }, '2026-11-28T11:00:00Z');
  const next = spaceCalendarEvents([edited], scope);
  assert.deepEqual(next.map(item => item.id).sort(), first.map(item => item.id).sort());
  assert.equal(next.find(item => item.kind === 'actuation').dateISO, '2026-12-01');
  assert.equal(spaceCalendarEvents([changeIncidentStatus(edited, 'resuelta', '2026-12-02T10:00:00Z')], scope).length, 0);
  assert.equal(spaceCalendarEvents([incident], { ...scope, spaceId: 'different-space' }).length, 0);
});

test('modality anchors preserve real coordinates and require verified cross-version correspondence', () => {
  const legacy = { homeId: 'go-espacios-demo-home', roomId: 'cocina', surfaceId: 'encimera',
    point: { x: 2.5, y: 0.9, z: 3 }, normal: { x: 0, y: 1, z: 0 },
    camera: { position: { x: 2, y: 1.6, z: 3 }, yaw: 0, pitch: -0.2 }, modelVersion: 'go-espacios-home-v1' };
  const anchor = demoAnchorContract(legacy);
  assert.equal(validSpatialAnchor(anchor), true);
  assert.equal(anchor.location.calibratedMeters, false);
  assert.equal(canTransferMeshAnchor(anchor, 'v2', null), false);
  assert.equal(validSpatialAnchor({ ...anchor, location: { mode: 'photograph', assetId: 'photo-1', u: 1.2, v: 0.3 } }), false);
  const context = { userId: 'admin-1', businessId: null, spaceId: anchor.spaceId,
    versionId: anchor.versionId, roomId: 'cocina', anchor, incidentId: null,
    allowedActions: ['incidents.create'] };
  assert.equal(validatePreparedSpaceAction(context, { kind: 'incidents.create', anchor,
    title: 'Grieta', description: 'En el borde' }), null);
  assert.ok(validatePreparedSpaceAction(context, { kind: 'incidents.create', anchor: { ...anchor, roomId: 'salon' },
    title: 'Grieta', description: '' }));
  assert.ok(validatePreparedSpaceAction(context, { kind: 'incidents.resolve', incidentId: 'another' }));
});

test('the house has six connected rooms, selectable faces and walkable spawns', () => {
  const started = performance.now();
  const house = buildHouse();
  assert.ok(house.surfaces.length > 100);
  assert.ok(performance.now() - started < 2000);
  for (const [room, spawn] of Object.entries(ROOM_SPAWNS)) assert.equal(house.isWalkable(new THREE.Vector3(spawn.x, spawn.y, spawn.z)), true, `${room} spawn must be walkable`);
  assert.equal(house.isWalkable(new THREE.Vector3(4, 1.62, 4)), false, 'solid partition blocks traversal');
  assert.equal(house.isWalkable(new THREE.Vector3(1.85, 1.62, 2)), true, 'salon doorway stays open');
  for (const room of Object.keys(ROOM_SPAWNS)) assert.ok(house.surfaces.some(mesh => mesh.userData.roomId === room));
  const wall = house.surfaces.find(mesh => mesh.userData.surfaceId === 'salon.exterior-izq');
  assert.ok(wall);
  const ray = new THREE.Raycaster();
  const points = [3.3, 5.9].map(z => {
    ray.set(new THREE.Vector3(1.5, 1.4, z), new THREE.Vector3(-1, 0, 0));
    return ray.intersectObject(wall)[0]?.point;
  });
  assert.ok(points[0] && points[1]);
  assert.ok(Math.abs(points[0].z - points[1].z) > 2.5, 'two incidents can anchor to distinct points on one wall');
  const closePoints = [3.30, 3.32].map(z => {
    ray.set(new THREE.Vector3(1.5, 1.4, z), new THREE.Vector3(-1, 0, 0));
    return ray.intersectObject(wall)[0]?.point;
  });
  assert.ok(closePoints[0] && closePoints[1]);
  assert.ok(Math.abs(closePoints[0].z - closePoints[1].z) > 0.019,
    'two markers can retain independent points 2 cm apart on one surface');
  const closeToWall = new THREE.Vector3(0.16, 1.62, 3.5);
  assert.equal(house.isWalkable(closeToWall), false, 'normal navigation keeps a person clear of the wall');
  assert.equal(house.isWalkable(closeToWall, 0.08), true, 'inspection camera may approach the same wall');
  for (const surfaceId of ['salon.suelo', 'salon.techo', 'tv.pantalla', 'barandilla.superior', 'encimera'])
    assert.ok(house.surfaces.some(mesh => mesh.userData.surfaceId === surfaceId), `${surfaceId} is selectable`);
});

test('incident lifecycle, dates, filters, calendar and notices retain a 3D anchor', () => {
  const anchor = { homeId: 'go-espacios-demo-home', roomId: 'salon', surfaceId: 'salon.exterior-izq',
    point: { x: 0.065, y: 1.4, z: 3.3 }, normal: { x: 1, y: 0, z: 0 },
    camera: { position: { x: 1.5, y: 1.62, z: 3.3 }, yaw: 1.5, pitch: 0 }, modelVersion: 'go-espacios-home-v1' };
  const draft = { title: 'Grieta ficticia', description: 'Caso sintético', category: 'acabados',
    priority: 'alta', status: 'pendiente', responsibleId: null, plannedFor: '2026-11-29', dueOn: '2026-11-30' };
  const created = createIncident(anchor, 1, draft, '2026-11-28T10:00:00.000Z');
  assert.deepEqual(created.anchor.point, anchor.point);
  assert.equal(created.history.length, 1);
  const assigned = updateIncident(created, { ...draft, responsibleId: 'ana' }, '2026-11-28T11:00:00.000Z');
  assert.equal(assigned.status, 'asignada');
  assert.equal(assigned.history.length, 3);
  const resolved = changeIncidentStatus(assigned, 'resuelta', '2026-11-29T10:00:00.000Z');
  assert.equal(resolved.resolvedAt, '2026-11-29T10:00:00.000Z');
  const reopened = changeIncidentStatus(resolved, 'reabierta', '2026-11-29T12:00:00.000Z');
  assert.equal(reopened.resolvedAt, null);
  assert.deepEqual(reopened.anchor, anchor);
  assert.equal(incidentCounters([reopened], '2026-12-01').overdue, 1);
  assert.equal(pendingCalendar([reopened]).length, 2);
  assert.ok(deriveSpaceNotices([reopened], '2026-12-01').some(notice => notice.kind === 'vencida'));
  assert.equal(filterIncidents([reopened], { text: 'grieta', from: '2026-11-28', to: '2026-11-28',
    room: 'salon', responsible: 'ana', priority: 'alta', status: 'reabierta' }).length, 1);
  assert.equal(validDate('2026-02-30'), false);
  assert.equal(JSON.parse(JSON.stringify(reopened)).anchor.point.z, 3.3, 'local persistence format keeps world coordinates');
});

test('calendar dates accept the reported cross-month case and real leap days', () => {
  assert.equal(validateIncidentDates('2026-11-28', '2026-11-30', '2026-12-06'), null);
  assert.equal(validateIncidentDates('2026-11-28', '2026-12-06', '2026-11-30'),
    'El límite debe ser igual o posterior a la actuación.');
  assert.equal(validateIncidentDates('2026-11-28', '2026-11-30', '2026-11-30'), null);
  assert.equal(validateIncidentDates('2026-12-31', '2027-01-01', '2027-01-03'), null);
  assert.equal(validateIncidentDates('2028-02-29', null, null), null);
  assert.equal(validateIncidentDates('2027-02-29', null, null), 'Selecciona fechas reales en el calendario.');
  assert.equal(validDate('2026/11/30'), false);
});

test('local repository restores incidents and unread state without mixing ADMIN accounts', async () => {
  const memory = new Map();
  const storage = { getItem: async key => memory.get(key) ?? null,
    setItem: async (key, value) => { memory.set(key, value); } };
  const repository = createSpaceIncidentRepository(storage);
  const anchor = { homeId: 'go-espacios-demo-home', roomId: 'cocina', surfaceId: 'encimera',
    point: { x: 6, y: 0.9, z: 6.6 }, normal: { x: 0, y: 1, z: 0 },
    camera: { position: { x: 6, y: 1.62, z: 5 }, yaw: 0, pitch: -0.2 }, modelVersion: 'go-espacios-home-v1' };
  const record = createIncident(anchor, 1, { title: 'Prueba sintética', description: '', category: 'acabados',
    priority: 'baja', status: 'pendiente', responsibleId: null, plannedFor: null, dueOn: null }, '2026-11-28T10:00:00Z');
  await repository.save('admin-a', [record]);
  await repository.saveReadNotices('admin-a', ['notice-1']);
  assert.equal((await repository.load('admin-a'))[0].anchor.point.x, 6);
  assert.deepEqual(await repository.loadReadNotices('admin-a'), ['notice-1']);
  assert.deepEqual(await repository.load('admin-b'), []);
  assert.deepEqual(await repository.loadReadNotices('admin-b'), []);
  const reopened = createSpaceIncidentRepository(storage);
  assert.equal((await reopened.load('admin-a')).length, 1);
  await assert.rejects(repository.save('', [record]));
});

test('local incident record retains file keys and comments across reopening and status changes', async () => {
  const memory = new Map();
  const repository = createSpaceIncidentRepository({ getItem: async key => memory.get(key) ?? null,
    setItem: async (key, value) => { memory.set(key, value); } });
  const anchor = { homeId: 'go-espacios-demo-home', roomId: 'salon', surfaceId: 'salon.exterior-izq',
    point: { x: 0.065, y: 1.4, z: 3.3 }, normal: { x: 1, y: 0, z: 0 },
    camera: { position: { x: 1, y: 1.62, z: 3.3 }, yaw: 1.5, pitch: 0 }, modelVersion: 'go-espacios-home-v1' };
  const attachments = [{ id: 'photo-1', kind: 'photo', phase: 'before',
    fileKey: 'go-espacios-demo/admin-a/photo-1.jpg', name: 'pared.jpg', mimeType: 'image/jpeg',
    bytes: 2048, createdAt: '2026-11-28T10:00:00Z' }];
  const comments = [{ id: 'comment-1', at: '2026-11-28T10:00:00Z', text: 'Comentario de prueba' }];
  const record = createIncident(anchor, 1, { title: 'Prueba', description: '', category: 'acabados',
    priority: 'media', status: 'pendiente', responsibleId: null, plannedFor: null, dueOn: null,
    attachments, comments }, '2026-11-28T10:00:00Z');
  await repository.save('admin-a', [record]);
  const reopened = (await repository.load('admin-a'))[0];
  assert.deepEqual(reopened.attachments, attachments);
  assert.deepEqual(reopened.comments, comments);
  const resolved = changeIncidentStatus(reopened, 'resuelta', '2026-11-28T12:00:00Z');
  assert.deepEqual(resolved.attachments, attachments);
  assert.deepEqual(resolved.comments, comments);
  assert.deepEqual(await repository.load('admin-b'), []);
});

test('commercial tiers start empty, reject overlap and need explicit priced publication', () => {
  assert.equal(emptyCommercialDemo().plans.length, 0);
  const a = { id: 'a', label: 'DEMO A', minM2: 1, maxM2: 100,
    setupCents: null, monthlyCents: null, annualCents: null, conditions: '', published: false };
  const b = { ...a, id: 'b', minM2: 100, maxM2: 150 };
  assert.ok(validatePlan(b, [a]));
  assert.equal(contractable(a, 50, 'mensual'), false);
  const published = { ...a, setupCents: 1000, monthlyCents: 500, published: true };
  assert.equal(validatePlan(published, []), null);
  assert.equal(contractable(published, 50, 'mensual'), true);
  const agreed = snapshotTerms(published, 'mensual', '2026-11-28T12:00:00.000Z');
  const changed = { ...published, setupCents: 2500, monthlyCents: 900 };
  assert.equal(agreed.setupCents, 1000);
  assert.equal(agreed.recurringCents, 500);
  assert.equal(changed.monthlyCents, 900);
  const contract = { id: 'c', clientRef: 'CLIENTE-DEMO-1', clientKind: 'empresa', spaceRef: 'ESPACIO-DEMO-1',
    planId: 'a', contractedM2: 50, state: 'borrador', signedOn: '2026-11-28', renewOn: null,
    expiresOn: null, costEstimateCents: 2000, agreed };
  assert.equal(theoreticalMargin(contract).revenueCents, 7000);
});

test('sector templates start empty, version safely and preserve assigned snapshots', () => {
  assert.deepEqual(emptyTemplateState().templates, []);
  const template = { id: 'sector:v1', familyId: 'sector', version: 1, name: 'Plantilla ficticia',
    sector: 'Sector ficticio', published: false, createdAt: '2026-11-28T10:00:00Z',
    definition: { ...blankDefinition(), categories: ['Acabados'],
      fields: [{ id: 'referencia', label: 'Referencia', kind: 'texto', required: true, options: [] }] } };
  assert.equal(validateTemplate(template, []), null);
  const published = { ...template, published: true };
  const assigned = assignTemplate('contract-1', published, ['Acabados'], ['referencia'], [],
    '2026-11-28T11:00:00Z');
  const anchor = { homeId: 'go-espacios-demo-home', roomId: 'salon', surfaceId: 'salon.exterior-izq',
    point: { x: 0.1, y: 1.1, z: 2.2 }, normal: { x: 1, y: 0, z: 0 },
    camera: { position: { x: 1.5, y: 1.62, z: 2.2 }, yaw: 1, pitch: 0 },
    modelVersion: 'go-espacios-home-v1' };
  const incident = createIncident(anchor, 2, { title: 'Caso DEMO', description: '',
    category: 'Acabados', priority: 'baja', status: 'pendiente', responsibleId: null,
    plannedFor: null, dueOn: null, templateRef: { id: published.id, version: 1, name: published.name },
    templateDefinition: structuredClone(published.definition), customValues: { referencia: 'A-1' },
    checklistDone: ['Comprobado'] },
    '2026-11-28T11:00:00Z');
  assert.equal(validateCustomValues(template.definition.fields, {}), 'Falta el campo obligatorio «Referencia».');
  assert.equal(validateCustomValues(template.definition.fields, { referencia: 'A-1' }), null);
  const revision = reviseTemplate(published, [published], '2026-11-29T10:00:00Z');
  revision.definition.categories.push('Instalaciones');
  assert.equal(revision.version, 2);
  assert.equal(revision.published, false);
  assert.ok(validateTemplateTransition({ templates: [published], assignments: [], activeTemplateId: null },
    { templates: [{ ...published, name: 'Cambio silencioso' }], assignments: [], activeTemplateId: null }));
  assert.deepEqual(assigned.snapshot.categories, ['Acabados']);
  assert.deepEqual(incident.templateDefinition.categories, ['Acabados']);
  assert.equal(incident.customValues.referencia, 'A-1');
  assert.deepEqual(incident.checklistDone, ['Comprobado']);
  assert.equal(validateTemplate(revision, [published]), null);
  const copy = duplicateTemplate(published, 'new-sector', '2026-11-28T12:00:00Z');
  assert.equal(copy.version, 1);
  assert.equal(copy.published, false);
  assert.throws(() => assignTemplate('contract-2', template, ['Acabados'], ['referencia'], [],
    '2026-11-28T11:00:00Z'));
  const badAddon = { ...template, definition: { ...template.definition,
    addOns: [{ id: 'extra', label: 'Extra', priceCents: null, published: true }] } };
  assert.ok(validateTemplate(badAddon, []));
  const noPending = { ...template, definition: { ...template.definition, allowedStatuses: ['resuelta'] } };
  assert.ok(validateTemplate(noPending, []));
});

test('published sector templates reload per ADMIN account and cannot be silently changed', async () => {
  const memory = new Map();
  const storage = { getItem: async key => memory.get(key) ?? null,
    setItem: async (key, value) => { memory.set(key, value); } };
  const store = createSectorTemplateStore(storage);
  const template = { id: 'sample:v1', familyId: 'sample', version: 1, name: 'Ficticia',
    sector: 'Ficticio', published: false, createdAt: '2026-11-28T10:00:00Z',
    definition: { ...blankDefinition(), categories: ['General'] } };
  await store.update('admin-a', state => ({ ...state, templates: [...state.templates, template] }));
  await store.update('admin-a', state => ({ ...state, templates: [{ ...template, published: true }] }));
  const reopened = createSectorTemplateStore(storage);
  assert.equal((await reopened.load('admin-a')).templates[0].published, true);
  assert.deepEqual((await reopened.load('admin-b')).templates, []);
  await assert.rejects(store.update('admin-a', state => ({ ...state,
    templates: [{ ...state.templates[0], name: 'Cambio indebido' }] })));
  assert.equal((await reopened.load('admin-a')).templates[0].name, 'Ficticia');
});

test('Landing button is placed by orbit geometry without touching its neighbours', () => {
  const settings = { key: 'settings', x: 48, y: 102, width: 44, height: 44 };
  const sport = { key: 'orbit-5', x: 101, y: 45, width: 72, height: 72 };
  const go = { key: 'GO', x: 150, y: 135, width: 145, height: 145 };
  const rect = landingEspaciosPlacement(settings, sport, go, 44,
    { left: 0, right: 320, top: 0, bottom: 320 }, [settings, sport, go]);
  assert.ok(rect);
  const c = { x: rect.x + 22, y: rect.y + 22 };
  for (const neighbour of [settings, sport]) {
    const n = { x: neighbour.x + neighbour.width / 2, y: neighbour.y + neighbour.height / 2 };
    assert.ok(Math.hypot(c.x - n.x, c.y - n.y) >= 22 + neighbour.width / 2 + 1.99);
  }
});

test('the fourth level shares a smaller visual diameter without shrinking touch access', () => {
  for (const thirdLevel of [43, 50, 56]) {
    const fourth = landingFourthLevelSize(thirdLevel);
    assert.ok(fourth.visualSize / thirdLevel >= 0.85 && fourth.visualSize / thirdLevel <= 0.90);
    assert.ok(fourth.touchSize >= 44);
  }
});

test('GO Espacios remains reachable at the safe edge of a narrow iPhone with large orbits', () => {
  const scale = 1.12, bounds = { left: 0, right: 375, top: 50, bottom: 800 };
  for (const alignment of ['left', 'right']) {
    const orbit = compactLandingOrbit({
      goSize: Math.round(128 * scale), orbitRadius: Math.round(99 * scale),
      orbitSize: Math.round(65 * scale), orbitCount: 8, orbitVisible: true,
      satelliteRadius: Math.round(134 * scale), satelliteSize: Math.round(50 * scale),
      satellites: Object.entries(LANDING_SATELLITE_DEGREES).filter(([key]) => key !== 'payment')
        .map(([key, degrees]) => ({ key, degrees })),
      helpSize: Math.round(50 * scale), alignment, bounds,
    });
    assert.equal(orbit.fitted, true);
    const settings = orbit.obstacles.find(rect => rect.key === 'settings');
    const sport = orbit.obstacles.find(rect => rect.key === 'orbit-5');
    const go = orbit.obstacles.find(rect => rect.key === 'GO');
    const size = landingFourthLevelSize(Math.round(50 * scale)).touchSize;
    const placed = landingEspaciosPlacement(settings, sport, go, size, bounds,
      [...orbit.obstacles, orbit.help]);
    assert.ok(placed, `${alignment} keeps the access inside the real safe area`);
    assert.ok(placed.x >= bounds.left && placed.x + placed.width <= bounds.right);
    assert.ok(placed.y >= bounds.top && placed.y + placed.height <= bounds.bottom);
  }
});

test('GO Espacios keeps a collision-free access on compact iPhone widths', () => {
  for (const [width, scale] of [[320, 1], [344, 1.12], [360, 1.12]]) {
    for (const alignment of ['left', 'right']) {
      const bounds = { left: 0, right: width, top: 47, bottom: 778 };
      const orbit = compactLandingOrbit({
        goSize: Math.round(128 * scale), orbitRadius: Math.round(99 * scale),
        orbitSize: Math.round(65 * scale), orbitCount: 8, orbitVisible: true,
        satelliteRadius: Math.round(134 * scale), satelliteSize: Math.round(50 * scale),
        satellites: Object.entries(LANDING_SATELLITE_DEGREES).filter(([key]) => key !== 'payment')
          .map(([key, degrees]) => ({ key, degrees })),
        helpSize: Math.round(50 * scale), alignment, bounds,
      });
      assert.equal(orbit.fitted, true);
      const settings = orbit.obstacles.find(rect => rect.key === 'settings');
      const sport = orbit.obstacles.find(rect => rect.key === 'orbit-5');
      const go = orbit.obstacles.find(rect => rect.key === 'GO');
      const size = landingFourthLevelSize(Math.round(50 * scale)).touchSize;
      const placed = landingEspaciosPlacement(settings, sport, go, size, bounds,
        [...orbit.obstacles, orbit.help]);
      assert.ok(placed, `${width} pt · ${alignment}`);
      assert.ok(placed.x >= bounds.left && placed.x + size <= bounds.right);
      assert.ok(placed.y >= bounds.top && placed.y + size <= bounds.bottom);
      const center = { x: placed.x + size / 2, y: placed.y + size / 2 };
      for (const other of orbit.obstacles) assert.ok(Math.hypot(center.x - other.x - other.width / 2,
        center.y - other.y - other.height / 2) >= size / 2 + other.width / 2 + 1.99);
    }
  }
});

test('GO Espacios remains reachable if the settings and sport clearance circles do not intersect', () => {
  const settings = { key: 'settings', x: 25, y: 110, width: 44, height: 44 };
  const sport = { key: 'orbit-5', x: 220, y: 110, width: 60, height: 60 };
  const go = { key: 'GO', x: 130, y: 280, width: 90, height: 90 };
  const bounds = { left: 0, right: 320, top: 0, bottom: 400 };
  const placed = landingEspaciosPlacement(settings, sport, go, 44, bounds,
    [settings, sport, go]);
  assert.ok(placed);
  assert.ok(placed.x >= bounds.left && placed.x + placed.width <= bounds.right);
  assert.ok(placed.y >= bounds.top && placed.y + placed.height <= bounds.bottom);
});
