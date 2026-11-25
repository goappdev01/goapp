import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('private catalogue storage draft isolates owner and published photos in an isolated PostgreSQL', async () => {
  const db = new PGlite();
  const owner = '11111111-1111-4111-8111-111111111111';
  const customer = '22222222-2222-4222-8222-222222222222';
  const business = '33333333-3333-4333-8333-333333333333';
  const photo = '44444444-4444-4444-8444-444444444444';
  const privatePhoto = '55555555-5555-4555-8555-555555555555';
  const ref = `catalog-photo:${business}/${photo}.jpg`;
  try {
    await db.exec(`
      create role authenticated;
      create schema auth;
      create schema storage;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      create table public.businesses(id uuid primary key, owner_id uuid not null, verified boolean not null, booking_enabled boolean not null);
      create table public.services(business_id uuid not null, active boolean not null, ui_metadata jsonb not null);
      create table storage.buckets(id text primary key, name text not null, public boolean not null, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(bucket_id text not null, name text not null);
      alter table storage.objects enable row level security;
      grant usage on schema auth,storage to authenticated;
      grant execute on function auth.uid() to authenticated;
      grant select on public.businesses,public.services,storage.objects to authenticated;
      grant insert on storage.objects to authenticated;
      insert into public.businesses values ('${business}','${owner}',true,false);
      insert into public.services values ('${business}',true,'{"photoUri":"${ref}"}'::jsonb);
    `);
    await db.exec(await readFile('supabase/drafts/catalog_photos_private_v1.sql', 'utf8'));
    const bucket = await db.query(`select public,file_size_limit,allowed_mime_types from storage.buckets where id='go-catalog-photos'`);
    assert.equal(bucket.rows[0].public, false);
    assert.equal(Number(bucket.rows[0].file_size_limit), 270000);
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${customer}'`);
    await assert.rejects(db.exec(`insert into storage.objects values ('go-catalog-photos','${business}/${photo}.jpg')`), /row.level.security/i);
    await db.exec(`set request.jwt.claim.sub='${owner}'`);
    await db.exec(`insert into storage.objects values ('go-catalog-photos','${business}/${photo}.jpg')`);
    await db.exec(`reset role; update public.businesses set verified=false where id='${business}'; set role authenticated`);
    await assert.rejects(db.exec(`insert into storage.objects values ('go-catalog-photos','${business}/${privatePhoto}.jpg')`), /row.level.security/i);
    await db.exec(`reset role; update public.businesses set verified=true where id='${business}'`);
    await db.exec(`insert into storage.objects values ('go-catalog-photos','${business}/${privatePhoto}.jpg')`);
    await db.exec(`set role authenticated; set request.jwt.claim.sub='${owner}'`);
    assert.equal((await db.query(`select count(*)::int as n from storage.objects`)).rows[0].n, 2);
    await db.exec(`set request.jwt.claim.sub='${customer}'`);
    assert.equal((await db.query(`select count(*)::int as n from storage.objects`)).rows[0].n, 0);
    await db.exec(`reset role; update public.businesses set booking_enabled=true where id='${business}'; set role authenticated`);
    assert.equal((await db.query(`select count(*)::int as n from storage.objects`)).rows[0].n, 1);
  } finally { await db.close(); }
});
