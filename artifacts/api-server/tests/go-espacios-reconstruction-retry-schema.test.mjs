import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const actor = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const space = '33333333-3333-4333-8333-333333333333';
const previous = '44444444-4444-4444-8444-444444444444', next = '55555555-5555-4555-8555-555555555555';
const cost = { provider: 'kiri', operation: '3dgs', credits: 1, usd_per_paid_credit: 1, kind: 'published_estimate' };
async function setup() {
  const db = new PGlite();
  await db.exec(`create role anon nologin; create role authenticated nologin;
    create schema auth; create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
    grant usage on schema auth to authenticated;
    insert into auth.users values('${actor}'),('${other}');
    create table public.go_spaces(id uuid primary key,owner_id uuid,kind text,published boolean,business_id uuid);
    insert into public.go_spaces values('${space}','${actor}','demo',false,null);
    create table public.go_space_media(space_id uuid,id text,kind text,phase text,mime_type text,metadata jsonb,primary key(space_id,id));
    insert into public.go_space_media values('${space}','capture-1','video',null,'video/mp4','{"usage":"capture"}');
    grant select on public.go_spaces,public.go_space_media to authenticated;
    create function public.go_space_can_read(p_space uuid) returns boolean language sql stable as $$
      select exists(select 1 from public.go_spaces where id=p_space and owner_id=auth.uid()) $$;
    create function public.go_space_can_write(p_space uuid) returns boolean language sql stable as $$
      select public.go_space_can_read(p_space) $$;
    create schema storage; create table storage.buckets(id text primary key,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    insert into storage.buckets values('go-space-files',false,40000000,'{}');`);
  await db.exec(readFileSync('supabase/migrations/20261129120000_go_space_reconstruction_jobs_v1.sql', 'utf8'));
  await db.exec(readFileSync('supabase/migrations/20261202042407_go_space_explicit_reconstruction_retry.sql', 'utf8'));
  return db;
}
async function as(db, who, callback) {
  await db.query('select set_config($1,$2,false)', ['request.jwt.claim.sub', who]);
  await db.exec('set role authenticated');
  try { return await callback(); } finally { await db.exec('reset role'); }
}
const insert = (db, id = previous) => as(db, actor, () => db.query(`insert into public.go_space_reconstruction_jobs
  (id,space_id,owner_id,source_media_id,consent_at,duration_seconds,width,height)
  values($1,$2,$3,'capture-1',now(),78,1920,1080) returning *`, [id, space, actor]));
const claim = (db, { who = actor, id = next, old = previous, credits = 1, quote = cost } = {}) => as(db, who, () => db.query(
  'select public.go_space_reconstruction_retry_claim($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb) as receipt',
  [id, old, space, 'capture-1', 78, 1920, 1080, credits, JSON.stringify(quote)]));
const advance = (db, id, expected, state, task = null) => as(db, actor, () => db.query(
  'select public.go_space_reconstruction_advance($1,$2,$3,$4) as job', [id, expected, state, task]));

test('explicit retry keeps failed source/history and claims one new consented attempt; replay never claims twice', async () => {
  const db = await setup();
  try {
    await insert(db);
    assert.equal((await as(db, actor, () => db.query('select public.go_space_reconstruction_retry_capability() as capability')))
      .rows[0].capability.available, true);
    await advance(db, previous, 'submitting', 'queued', 'provider-task-original');
    await advance(db, previous, 'queued', 'failed');
    await assert.rejects(claim(db, { credits: 2 }), /consent/);
    await assert.rejects(claim(db, { quote: { ...cost, credits: 0 } }), /cost required/);
    const first = (await claim(db)).rows[0].receipt;
    assert.equal(first.claimed, true);
    assert.equal(first.job.retry_of_job_id, previous);
    assert.equal(first.job.authorized_credit_limit, 1);
    assert.deepEqual(first.job.cost_snapshot, cost);
    assert.equal(first.job.source_media_id, 'capture-1');
    const replay = (await claim(db)).rows[0].receipt;
    assert.equal(replay.claimed, false);
    assert.deepEqual(replay.job, first.job);
    const rows = await as(db, actor, () => db.query('select * from public.go_space_reconstruction_jobs order by created_at'));
    assert.equal(rows.rows.length, 2);
    assert.equal(rows.rows.find(row => row.id === previous).state, 'failed');
    assert.equal(rows.rows.find(row => row.id === previous).provider_task_id, 'provider-task-original');
    assert.equal((await db.query('select count(*)::int as n from public.go_space_media')).rows[0].n, 1);
    await assert.rejects(claim(db, { id: '66666666-6666-4666-8666-666666666666' }), /retry required|unique/);
    await assert.rejects(claim(db, { quote: { ...cost, kind: 'changed' } }), /conflicts/);
    await assert.rejects(claim(db, { who: other }), /row-level security|access denied/);
  } finally { await db.close(); }
});

test('uncertain, active or successful attempts cannot be resubmitted or bypassed with another initial ID', async () => {
  const db = await setup();
  try {
    await insert(db);
    await advance(db, previous, 'submitting', 'needs_review');
    await assert.rejects(claim(db), /retry required/);
    await assert.rejects(insert(db, next), /retry required/);
    assert.equal((await db.query('select count(*)::int as n from public.go_space_reconstruction_jobs')).rows[0].n, 1);
  } finally { await db.close(); }
});
