-- Central persistence for existing owner-preview companies. No live business, pilot or booking rows are changed.
create function public.go_owner_business_document_valid(p_owner uuid, p_document text, p_payload jsonb)
returns boolean language plpgsql immutable set search_path = public, pg_temp as $$
declare v_business text := 'demo_business_' || p_owner::text || case when p_document = 'legacy' then '' else '_' || p_document end;
  v_plan text := replace(v_business, 'demo_business_', 'demo_plan_');
begin
  if p_owner is null or p_document is null or p_document !~ '^(catalog|legacy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
    or p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 4000000
    or p_payload->>'version' is distinct from '1' or p_payload->>'ownerUserId' is distinct from p_owner::text then return false; end if;
  if p_document = 'catalog' then
    if jsonb_typeof(p_payload->'companies') is distinct from 'array' or jsonb_array_length(p_payload->'companies') = 0 then return false; end if;
    return not exists (select 1 from jsonb_array_elements(p_payload->'companies') as c(value)
      where jsonb_typeof(value) <> 'object' or coalesce(value->>'id','') !~ '^(legacy|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
      or jsonb_typeof(value->'name') is distinct from 'string' or jsonb_typeof(value->'archived') is distinct from 'boolean'
      or jsonb_typeof(value->'createdAt') is distinct from 'number')
      and (select count(*) from jsonb_array_elements(p_payload->'companies')) =
        (select count(distinct value->>'id') from jsonb_array_elements(p_payload->'companies') as c(value))
      and exists (select 1 from jsonb_array_elements(p_payload->'companies') as c(value)
        where value->>'id' = p_payload->>'selected' and value->>'archived' = 'false');
  end if;
  if jsonb_typeof(p_payload->'config') is distinct from 'object' or p_payload->'config'->>'businessId' is distinct from v_business
    or jsonb_typeof(p_payload->'config'->'services') is distinct from 'array'
    or jsonb_typeof(p_payload->'config'->'plantillaItems') is distinct from 'array'
    or jsonb_typeof(p_payload->'config'->'completedSteps') is distinct from 'array'
    or jsonb_typeof(p_payload->'reservations') is distinct from 'array'
    or jsonb_typeof(p_payload->'bookings') is distinct from 'array'
    or jsonb_typeof(p_payload->'entries') is distinct from 'array' then return false; end if;
  if p_payload->'plan' is not null and p_payload->'plan' <> 'null'::jsonb and
    (p_payload->'plan'->>'id' is distinct from v_plan or p_payload->'plan'->>'businessId' is distinct from v_business
      or jsonb_typeof(p_payload->'plan'->'elements') is distinct from 'array') then return false; end if;
  return not exists (select 1 from jsonb_array_elements(p_payload->'bookings') as b(value)
    where value->>'businessId' is distinct from v_business or value->>'customerId' is distinct from p_owner::text)
    and not exists (select 1 from jsonb_array_elements(p_payload->'reservations') as r(value)
      where value->>'planId' is distinct from v_plan or (value ? 'customerId' and value->>'customerId' is distinct from p_owner::text))
    and not exists (select 1 from jsonb_array_elements(p_payload->'entries') as e(value)
      where (value ? 'ownerUserId' and value->>'ownerUserId' is distinct from p_owner::text)
        or (value ? 'businessId' and value->>'businessId' is distinct from v_business));
end $$;

create table public.go_owner_business_documents (
  owner_id uuid not null references auth.users(id) on delete cascade,
  document_key text not null,
  revision bigint not null default 1 check (revision > 0),
  payload jsonb not null,
  previous_payload jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner_id, document_key),
  check (public.go_owner_business_document_valid(owner_id, document_key, payload))
);
alter table public.go_owner_business_documents enable row level security;
revoke all on public.go_owner_business_documents from public, anon;
grant select, insert, update on public.go_owner_business_documents to authenticated;
create policy go_owner_business_read on public.go_owner_business_documents for select to authenticated
  using (owner_id = (select auth.uid()) and exists (select 1 from public.admin_memberships m
    where m.user_id = (select auth.uid()) and m.active and m.level = 'owner'));
create policy go_owner_business_insert on public.go_owner_business_documents for insert to authenticated
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.admin_memberships m
    where m.user_id = (select auth.uid()) and m.active and m.level = 'owner'));
create policy go_owner_business_update on public.go_owner_business_documents for update to authenticated
  using (owner_id = (select auth.uid()) and exists (select 1 from public.admin_memberships m
    where m.user_id = (select auth.uid()) and m.active and m.level = 'owner'))
  with check (owner_id = (select auth.uid()) and exists (select 1 from public.admin_memberships m
    where m.user_id = (select auth.uid()) and m.active and m.level = 'owner'));

create function public.go_owner_business_save(p_document text, p_expected bigint, p_payload jsonb)
returns bigint language plpgsql security invoker set search_path = public, pg_temp as $$
declare v_user uuid := auth.uid(); v_revision bigint;
begin
  if v_user is null or not exists (select 1 from public.admin_memberships where user_id = v_user and active and level = 'owner') then
    raise exception 'Owner authorization required' using errcode = '42501'; end if;
  if p_expected is null or p_expected < 0 or not public.go_owner_business_document_valid(v_user, p_document, p_payload) then
    raise exception 'Invalid company document' using errcode = '22023'; end if;
  if p_expected = 0 then
    insert into public.go_owner_business_documents(owner_id, document_key, payload) values (v_user, p_document, p_payload)
      on conflict do nothing returning revision into v_revision;
  else
    update public.go_owner_business_documents set payload = p_payload, previous_payload = payload,
      revision = revision + 1, updated_at = now()
      where owner_id = v_user and document_key = p_document and revision = p_expected returning revision into v_revision;
  end if;
  if v_revision is null then
    select revision into v_revision from public.go_owner_business_documents
      where owner_id = v_user and document_key = p_document and payload = p_payload and revision = p_expected + 1;
  end if;
  if v_revision is null then raise exception 'Company changed on another device' using errcode = '40001'; end if;
  return v_revision;
end $$;
revoke all on function public.go_owner_business_document_valid(uuid,text,jsonb) from public, anon;
revoke all on function public.go_owner_business_save(text,bigint,jsonb) from public, anon;
grant execute on function public.go_owner_business_document_valid(uuid,text,jsonb) to authenticated;
grant execute on function public.go_owner_business_save(text,bigint,jsonb) to authenticated;
