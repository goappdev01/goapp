import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

const owner = '10000000-0000-4000-8000-000000000001';
const other = '10000000-0000-4000-8000-000000000002';
const admin = '10000000-0000-4000-8000-000000000003';
const one = '20000000-0000-4000-8000-000000000001';
const two = '20000000-0000-4000-8000-000000000002';
const foreign = '20000000-0000-4000-8000-000000000003';

test('isolated PostgreSQL preserves multiple companies and enforces dossier, review and suspension boundaries', async () => {
  const db = new PGlite({ extensions: { btree_gist, pgcrypto } });
  const actor = async (id, action) => {
    await db.exec('begin; set local role authenticated');
    try {
      await db.query("select set_config('request.jwt.claim.sub',$1,true)", [id]);
      const value = await action();
      await db.exec('commit');
      return value;
    } catch (error) { await db.exec('rollback'); throw error; }
  };
  const rpc = (name, values) => db.query(`select * from public.${name}(${values.map((_, i) => `$${i + 1}`).join(',')})`, values);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}');
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      grant usage on schema auth to authenticated,anon;
      create schema storage;
      create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
      create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
      create function storage.foldername(text) returns text[] language sql immutable as $$
        select string_to_array($1,'/') $$;
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated;
      grant select,insert on storage.objects to authenticated;`);
    for (const filename of (await readdir('supabase/migrations')).filter(name => name.endsWith('.sql')).sort()) {
      await db.exec(await readFile(`supabase/migrations/${filename}`, 'utf8'));
    }
    await db.exec(`create table public.admin_memberships(user_id uuid primary key,level text,permissions text[],active boolean);
      alter table public.admin_memberships enable row level security;
      grant select on public.admin_memberships to authenticated;
      create policy own_admin on public.admin_memberships for select to authenticated using(user_id=auth.uid());`);
    await db.exec(await readFile('supabase/drafts/business_trial_onboarding.sql', 'utf8'));
    await db.query('insert into auth.users(id) values($1),($2),($3)', [owner, other, admin]);
    await db.query("insert into public.admin_memberships values($1,'owner','{}',true)", [admin]);

    for (const id of [one, two]) {
      const created = await actor(owner, () => rpc('accept_business_trial', ['go-trial-v1', id]));
      assert.equal(created.rows[0].id, id);
    }
    assert.equal((await actor(owner, () => rpc('accept_business_trial', ['go-trial-v1', one]))).rows[0].id, one);
    await actor(other, () => rpc('accept_business_trial', ['go-trial-v1', foreign]));
    assert.equal((await db.query('select count(*)::int n from public.businesses where owner_id=$1', [owner])).rows[0].n, 2);
    await assert.rejects(() => actor(other, () => rpc('accept_business_trial', ['go-trial-v1', one])), /Business not found/);
    assert.equal((await actor(owner, () => db.query('select business_id from public.business_trial_requests'))).rows.length, 2);
    assert.equal((await actor(other, () => db.query('select business_id from public.business_trial_requests'))).rows.length, 1);
    await db.query("insert into public.business_settings(business_id,payload) values($1,'{}'::jsonb)", [one]);
    await db.query("insert into public.services(business_id,name,duration_minutes,price,currency) values($1,'Prueba',30,10,'EUR')", [one]);
    assert.equal((await actor(owner, () => db.query('select * from public.business_settings where business_id=$1', [one]))).rows.length, 0);
    assert.equal((await actor(owner, () => db.query('select * from public.services where business_id=$1', [one]))).rows.length, 0);

    for (const [id, business] of [[owner, one], [other, foreign]]) {
      for (const kind of ['identidad', 'fiscal']) {
        const object = `${id}/${business}/${kind}`;
        await db.query('insert into storage.objects(bucket_id,name) values($1,$2)', ['go-business-documents', object]);
        await actor(id, () => rpc('register_business_document', [business, kind, `${kind}.pdf`, 'application/pdf', 100, object]));
      }
    }
    assert.equal((await actor(owner, () => db.query('select id from public.business_trial_documents'))).rows.length, 2);
    assert.equal((await actor(other, () => db.query('select id from public.business_trial_documents'))).rows.length, 2);
    await assert.rejects(() => actor(owner, () => rpc('submit_business_verification', [foreign, 'Otra', 'B12345678', '', 'Prueba'])), /Trial and documents required/);
    await actor(other, () => rpc('submit_business_verification', [foreign, 'Empresa Dos', 'B87654321', '', 'Dirección sintética']));
    await actor(admin, () => rpc('review_business_trial', [foreign, 'changes', 'Corregir expediente sintético']));
    assert.equal((await db.query('select status from public.business_trial_requests where business_id=$1', [foreign])).rows[0].status, 'needs_changes');
    await actor(other, () => rpc('submit_business_verification', [foreign, 'Empresa Dos', 'B87654321', '', 'Dirección corregida']));
    await actor(admin, () => rpc('review_business_trial', [foreign, 'reject', 'Motivo de prueba']));
    assert.equal((await db.query('select status from public.business_trial_requests where business_id=$1', [foreign])).rows[0].status, 'rejected');
    await actor(other, () => rpc('submit_business_verification', [foreign, 'Empresa Dos', 'B87654321', '', 'Dirección corregida']));
    await actor(owner, () => rpc('submit_business_verification', [one, 'Empresa Uno', 'B12345678', '', 'Dirección sintética']));
    await assert.rejects(() => actor(owner, () => rpc('review_business_trial', [one, 'approve', ''])), /Admin required/);
    await actor(admin, () => rpc('review_business_trial', [one, 'approve', '']));
    await actor(admin, () => rpc('review_business_trial', [foreign, 'approve', '']));
    assert.deepEqual((await db.query('select verified,booking_enabled from public.businesses where id=$1', [one])).rows[0],
      { verified: true, booking_enabled: false });
    assert.equal((await actor(owner, () => db.query('select * from public.business_settings where business_id=$1', [one]))).rows.length, 1);
    assert.equal((await actor(owner, () => db.query('select * from public.services where business_id=$1', [one]))).rows.length, 1);
    assert.equal((await actor(other, () => db.query('select * from public.business_settings where business_id=$1', [one]))).rows.length, 0);
    await actor(admin, () => rpc('review_business_trial', [one, 'suspend', 'Revisión sintética']));
    assert.deepEqual((await db.query('select verified,booking_enabled from public.businesses where id=$1', [one])).rows[0],
      { verified: false, booking_enabled: false });
    assert.equal((await actor(owner, () => db.query('select * from public.business_settings where business_id=$1', [one]))).rows.length, 0);
    assert.equal((await actor(owner, () => db.query('select * from public.business_trial_audit'))).rows.length, 0);
    assert.ok((await actor(admin, () => db.query('select action from public.business_trial_audit where business_id=$1', [one]))).rows
      .some(row => row.action === 'suspend'));
    await actor(admin, () => rpc('review_business_trial', [one, 'approve', '']));
    assert.equal((await db.query('select booking_enabled from public.businesses where id=$1', [one])).rows[0].booking_enabled, false);
    assert.equal((await db.query('select count(*)::int n from public.business_trial_requests')).rows[0].n, 3);
  } finally { await db.close(); }
});
