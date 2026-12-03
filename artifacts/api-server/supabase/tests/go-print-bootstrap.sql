-- Minimal EXISTING GO/Supabase interfaces for an isolated in-memory database.
-- Never a migration: fixture tables are not production replacements.
create role anon noinherit;
create role authenticated noinherit;
create role service_role noinherit bypassrls;
create schema auth;
create schema storage;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb;
$$;
grant usage on schema public,auth,storage to anon,authenticated,service_role;
create table auth.users(id uuid primary key);
create table public.businesses(id uuid primary key, owner_id uuid not null references auth.users(id), verified boolean not null);
alter table public.businesses enable row level security;
grant select on public.businesses to authenticated;
grant select on public.businesses to service_role;
create policy business_owner on public.businesses for select to authenticated using (owner_id=(select auth.uid()));
create table storage.buckets(id text primary key,name text not null,public boolean not null,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text not null);
alter table storage.objects enable row level security;
grant select,insert,update,delete on storage.objects to authenticated;
grant select,insert,update,delete on storage.objects,storage.buckets to service_role;
-- Simulate an unrelated existing bucket policy. GO Print must stay protected
-- even when such a permissive policy would otherwise be OR-combined with ours.
create policy unrelated_storage_policy on storage.objects for all to authenticated using (true) with check (true);
grant select,insert,update,delete on storage.objects to anon;
create policy unrelated_anon_storage_policy on storage.objects for all to anon using (true) with check (true);
