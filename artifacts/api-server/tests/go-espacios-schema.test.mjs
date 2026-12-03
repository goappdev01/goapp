import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const sql = readFileSync('supabase/migrations/20261128211237_go_espacios_v1.sql', 'utf8');
const anchorSql = readFileSync('supabase/migrations/20261128212541_go_espacios_anchor_guard_v1.sql', 'utf8');
const captureSql = readFileSync('supabase/migrations/20261129033000_go_space_private_capture_v1.sql', 'utf8');
const admin = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const company = '33333333-3333-4333-8333-333333333333';

async function setup() {
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    insert into auth.users values('${admin}'),('${other}');
    create table public.businesses(id uuid primary key,owner_id uuid not null,verified boolean not null);
    alter table public.businesses enable row level security;
    grant select on public.businesses to authenticated;
    create policy own_business on public.businesses for select to authenticated using(owner_id=auth.uid());
    insert into public.businesses values('${company}','${admin}',true);
    create table public.admin_memberships(user_id uuid primary key,level text,permissions text[],active boolean);
    alter table public.admin_memberships enable row level security;
    grant select on public.admin_memberships to authenticated;
    create policy own_admin on public.admin_memberships for select to authenticated using(user_id=auth.uid());
    insert into public.admin_memberships values('${admin}','owner','{}',true);
    create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated;
    grant select,insert,delete on storage.objects to authenticated;`);
  await db.exec(sql);
  await db.exec(anchorSql);
  await db.exec(captureSql);
  return db;
}

test('private capture creation is atomic, idempotent, ADMIN-only and unpublished', async () => {
  const db = await setup();
  try {
    const request = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
    const create = (user, name = 'Vivienda propia') => as(db, user, () => db.query(
      'select public.go_space_create_private_capture($1,$2) as space', [request, name]));
    const first = (await create(admin)).rows[0].space;
    assert.deepEqual((await create(admin)).rows[0].space, first);
    assert.equal(first.importKey, `go-capture-${request}`);
    assert.equal(first.published, false);
    assert.equal((await as(db, admin, () => db.query('select count(*)::int as n from public.go_space_rooms'))).rows[0].n, 1);
    assert.equal((await as(db, admin, () => db.query('select count(*)::int as n from public.go_space_versions'))).rows[0].n, 1);
    assert.equal((await as(db, other, () => db.query('select count(*)::int as n from public.go_spaces'))).rows[0].n, 0);
    await assert.rejects(create(other), /Administrator access required/);
    await assert.rejects(create(admin, 'Otro nombre'), /Capture request conflicts/);
    assert.equal((await as(db, admin, () => db.query('select count(*)::int as n from public.go_spaces'))).rows[0].n, 1);
  } finally { await db.close(); }
});
async function as(db, user, action) {
  await db.query('select set_config($1,$2,false)', ['request.jwt.claim.sub', user]);
  await db.exec('set role authenticated');
  try { return await action(); } finally { await db.exec('reset role'); }
}

test('GO Espacios schema is additive, private and preserves per-account project boundaries', async () => {
  const db = await setup();
  try {
    assert.equal((await db.query('select count(*)::int as n from storage.buckets where id=$1', ['go-space-files'])).rows[0].n, 1);
    const inserted = await as(db, admin, () => db.query(`insert into public.go_spaces
      (owner_id,import_key,name,kind) values($1,'go-espacios-demo-home','Vivienda 88 m²','demo') returning id`, [admin]));
    const id = inserted.rows[0].id;
    await as(db, admin, () => db.query(`insert into public.go_space_rooms(space_id,import_key,name)
      values($1,'salon','Salón')`, [id]));
    await as(db, admin, () => db.query(`insert into public.go_space_versions(space_id,version_key)
      values($1,'go-espacios-home-v1')`, [id]));
    assert.equal((await as(db, other, () => db.query('select * from public.go_spaces'))).rows.length, 0);
    assert.equal((await as(db, other, () => db.query('select * from public.go_space_rooms'))).rows.length, 0);
    await assert.rejects(as(db, other, () => db.query(`insert into public.go_space_rooms(space_id,import_key,name)
      values($1,'cocina','Cocina')`, [id])), /row-level security|permission denied/);
    await assert.rejects(as(db, other, () => db.query(`insert into storage.objects(bucket_id,name)
      values('go-space-files',$1)`, [`${id}/foreign.jpg`])), /row-level security|permission denied/);
    await as(db, admin, () => db.query(`insert into storage.objects(bucket_id,name)
      values('go-space-files',$1)`, [`${id}/own.jpg`]));
    assert.equal((await as(db, other, () => db.query('select * from storage.objects'))).rows.length, 0);
    assert.equal((await as(db, admin, () => db.query('select * from storage.objects'))).rows.length, 1);
    await assert.rejects(as(db, other, () => db.query(`insert into public.go_spaces(owner_id,import_key,name,kind)
      values($1,'foreign','Intrusión','demo')`, [admin])), /row-level security|permission denied/);
  } finally { await db.close(); }
});

test('incident command keeps exact anchor, rejects foreign writes and replays idempotently', async () => {
  const db = await setup();
  try {
    const project = (await as(db, admin, () => db.query('select public.go_space_ensure_demo() as space'))).rows[0].space.id;
    const id = 'incident-local-1';
    const record = { id, number: 1, title: 'Grieta en pared', status: 'pendiente', priority: 'alta',
      plannedFor: '2026-11-30', dueOn: '2026-12-06', anchor: { homeId: 'go-espacios-demo-home',
        roomId: 'salon', surfaceId: 'wall-7', point: { x: 1.15, y: 1.22, z: 3.41 },
        normal: { x: 0, y: 0, z: 1 }, camera: { position: { x: 1, y: 1.6, z: 2 }, yaw: 0, pitch: 0 },
        modelVersion: 'go-espacios-home-v1' } };
    const request = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const put = (who, revision, key=request, value=record) => as(db, who, () => db.query(
      'select public.go_space_incident_put($1,$2,$3,$4,$5::jsonb) as saved',
      [project,id,revision,key,JSON.stringify(value)]));
    const first = (await put(admin,-1)).rows[0].saved;
    assert.equal(first.revision,0);
    assert.deepEqual(first.anchor.point, record.anchor.point);
    assert.deepEqual((await put(admin,-1)).rows[0].saved,first);
    assert.equal((await as(db, admin, () => db.query('select count(*)::int as n from public.go_space_incidents'))).rows[0].n,1);
    await assert.rejects(put(other,0,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), /Space access denied/);
    await assert.rejects(put(admin,0,request,{...record,title:'Other use of key'}), /Request already used/);
    await assert.rejects(put(admin,0,'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      {...record,anchor:{...record.anchor,homeId:'another-space'}}), /Invalid incident record/);
    await assert.rejects(put(admin,0,'10101010-1010-4010-8010-101010101010',
      {...record,anchor:{...record.anchor,camera:undefined}}), /go_space_incidents_anchor_shape/);
    await assert.rejects(as(db,admin,()=>db.query(
      'select public.go_space_incident_put($1,$2,$3,$4,$5::jsonb)',
      [project,'../foreign',-1,'12121212-1212-4212-8212-121212121212',
        JSON.stringify({...record,id:'../foreign'})])),/Invalid incident command/);
    const next = (await put(admin,0,'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      {...record,status:'resuelta',resolvedAt:'2026-12-02T10:00:00Z'})).rows[0].saved;
    assert.equal(next.revision,1);
    await assert.rejects(put(admin,0,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'), /Incident changed/);
    await db.query(`update public.admin_memberships set active=false where user_id=$1`,[admin]);
    assert.equal((await as(db,admin,()=>db.query('select * from public.go_space_incidents'))).rows.length,0);
    await assert.rejects(put(admin,1,'ffffffff-ffff-4fff-8fff-ffffffffffff'), /Space access denied/);
  } finally { await db.close(); }
});

test('DEMO space provisioning is repeatable per ADMIN without publishing or sharing a home', async () => {
  const db = await setup();
  try {
    const ensure = user => as(db,user,() => db.query('select public.go_space_ensure_demo() as space'));
    const first = (await ensure(admin)).rows[0].space;
    const second = (await ensure(admin)).rows[0].space;
    assert.deepEqual(first,second);
    assert.equal(first.kind,'demo');
    assert.equal(first.published,false);
    assert.equal((await as(db,admin,()=>db.query('select count(*)::int as n from public.go_space_rooms'))).rows[0].n,6);
    assert.equal((await as(db,admin,()=>db.query('select count(*)::int as n from public.go_space_versions'))).rows[0].n,1);
    await assert.rejects(ensure(other), /Administrator access required/);
    assert.equal((await as(db,other,()=>db.query('select count(*)::int as n from public.go_spaces'))).rows[0].n,0);
  } finally { await db.close(); }
});

test('a private reconstructed-space incident preserves photo, date, exact point and resolution with revision checks', async () => {
  const db = await setup();
  try {
    // Explicit database fixtures; this does not assert a real SALÓN reconstruction exists.
    const space = (await as(db, admin, () => db.query('select public.go_space_create_private_capture($1,$2) as space',
      ['55555555-5555-4555-8555-555555555555', 'Salón de prueba local']))).rows[0].space;
    const version = (await as(db, admin, () => db.query(`insert into public.go_space_versions(space_id,version_key)
      values($1,'kiri-fixture') returning id`, [space.id]))).rows[0].id;
    await as(db, admin, () => db.query(`insert into public.go_space_media
      (space_id,id,kind,object_path,mime_type,byte_size) values($1,'photo-1','photo',$2,'image/jpeg',42)`,
    [space.id, `${space.id}/photo-1.jpg`]));
    const anchor = { homeId: space.importKey, roomId: 'sin_asignar', surfaceId: 'mesh-0',
      point: { x: 1.23456789, y: -2.13579, z: 0.0042 }, normal: { x: 0, y: 1, z: 0 },
      camera: { position: { x: 2, y: 1.6, z: 3 }, yaw: .1, pitch: -.2 }, modelVersion: 'kiri-fixture' };
    const record = { id: 'real-point-1', number: 1, title: 'Revisión', description: 'Punto sobre malla',
      status: 'pendiente', priority: 'media', responsibleId: admin, plannedFor: '2026-12-03', anchor,
      attachments: [{ id: 'photo-1', kind: 'photo', mimeType: 'image/jpeg', bytes: 42 }],
      spatialAnchor: { spaceId: space.id, versionId: version, roomId: null,
        location: { mode: 'mesh3d', frameId: version, surfaceId: 'mesh-0', ...anchor, calibratedMeters: false } } };
    const put = (who, revision, request, value) => as(db, who, () => db.query(
      'select public.go_space_incident_put($1,$2,$3,$4,$5::jsonb) as saved',
      [space.id, record.id, revision, request, JSON.stringify(value)]));
    const request = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await put(admin, -1, request, record);
    assert.equal((await put(admin, -1, request, record)).rows[0].saved.revision, 0);
    const stored = (await as(db, admin, () => db.query('select *,planned_for::text as planned_for from public.go_space_incidents where space_id=$1', [space.id]))).rows[0];
    assert.deepEqual(stored.record.spatialAnchor.location.point, anchor.point);
    assert.deepEqual(stored.record.attachments, record.attachments);
    assert.equal(stored.planned_for, '2026-12-03');
    await assert.rejects(put(other, 0, 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', record), /access denied/i);
    await assert.rejects(put(admin, 0, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      { ...record, attachments: [{ ...record.attachments[0], id: 'foreign-photo' }] }), /not stored/i);
    await put(admin, 0, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      { ...record, status: 'resuelta', resolvedAt: '2026-12-02T12:00:00Z', plannedFor: null });
    const resolved = (await as(db, admin, () => db.query('select * from public.go_space_incidents where space_id=$1', [space.id]))).rows[0];
    assert.equal(resolved.status, 'resuelta'); assert.equal(resolved.revision, 1);
    assert.equal(resolved.planned_for, null);
    assert.deepEqual(resolved.anchor.point, anchor.point);
    await assert.rejects(put(admin, 0, 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', record), /changed/i);
  } finally { await db.close(); }
});

test('commercial prices start empty, overlap and unpriced publication fail, existing terms stay immutable', async () => {
  const db = await setup();
  try {
    const request = n => `aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
    const put = (user,kind,revision,key,state) => as(db,user,()=>db.query(
      'select public.go_space_config_set($1,$2,$3,$4::jsonb) as saved',
      [kind,revision,key,JSON.stringify(state)]));
    const commercial = { version:2, plans:[], contracts:[], usage:{homeId:'go-espacios-demo-home', representedM2:88} };
    const first=(await put(admin,'commercial',-1,request(1),commercial)).rows[0].saved;
    assert.deepEqual(first.configuration.plans,[]);
    assert.equal(first.revision,0);
    assert.deepEqual((await put(admin,'commercial',-1,request(1),commercial)).rows[0].saved,first);
    await assert.rejects(put(other,'commercial',-1,request(2),commercial),/Configuration access denied/);
    await assert.rejects(put(admin,'commercial',0,request(9),{plans:[],contracts:[]}),/Invalid commercial state/);
    const plan={id:'a',label:'Libre',minM2:1,maxM2:100,setupCents:null,monthlyCents:null,annualCents:null,published:true};
    await assert.rejects(put(admin,'commercial',0,request(3),{...commercial,plans:[plan]}),/Unpriced or invalid area plan/);
    const valid={...plan,published:false};
    await assert.rejects(put(admin,'commercial',0,request(4),{...commercial,plans:[valid,{...valid,id:'b',minM2:50,maxM2:150}]}),/Overlapping area plans/);
    const next=(await put(admin,'commercial',0,request(5),{...commercial,plans:[valid]})).rows[0].saved;
    assert.equal(next.revision,1);
    await assert.rejects(put(admin,'commercial',0,request(6),commercial),/Configuration changed/);
    const templates={templates:[{id:'base',published:true,definition:{categories:['acabados']}}],assignments:[],activeTemplateId:'base'};
    await put(admin,'templates',-1,request(7),templates);
    await assert.rejects(put(admin,'templates',0,request(8),{...templates,templates:[{...templates.templates[0],definition:{categories:['otra']}}]}),/Published template versions are immutable/);
    assert.equal((await as(db,other,()=>db.query('select * from public.go_space_template_state'))).rows.length,0);
  } finally { await db.close(); }
});
