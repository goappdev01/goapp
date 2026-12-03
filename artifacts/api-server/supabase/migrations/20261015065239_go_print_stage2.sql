-- GO Imprimir stage 2. PREPARED ONLY: no production execution authorized.
begin;
do $$ begin
  if not exists(select 1 from pg_roles where rolname='go_print_backend') then
    create role go_print_backend nologin noinherit nobypassrls;
  end if;
  if exists(select 1 from pg_roles where rolname='go_print_backend' and (rolsuper or rolbypassrls or rolcanlogin or rolinherit)) then
    raise exception 'Unexpected privileges on go_print_backend';
  end if;
end; $$;
grant usage on schema public,auth,go_print_private to go_print_backend;
grant execute on function go_print_private.can_manage(uuid) to go_print_backend;
-- Invited customers have a random order-local principal, never an Auth account.
-- Real GO users retain a database-enforced Auth foreign key.
alter table public.print_orders drop constraint print_orders_customer_id_fkey;
alter table public.print_orders add column customer_kind text not null default 'authenticated'
  check (customer_kind in ('authenticated','guest'));
alter table public.print_orders add column authenticated_customer_id uuid generated always as
  (case when customer_kind='authenticated' then customer_id else null end) stored references auth.users(id) on delete restrict;
create policy print_guest_identity_guard on public.print_orders as restrictive for select to authenticated
  using (customer_kind='authenticated' or (select go_print_private.can_manage(business_id)));
alter table go_print_private.order_secrets add column upload_token_hash text
  check (upload_token_hash ~ '^[a-f0-9]{64}$');
create unique index print_pickup_business_idx on go_print_private.order_secrets(business_id,pickup_code_hash);

create table go_print_private.document_receipts (
  business_id uuid not null, order_id uuid not null, document_id uuid primary key,
  lease_id uuid, lease_until timestamptz, uploaded_at timestamptz,
  analysis_reason text check (char_length(analysis_reason)<=100),
  foreign key (document_id,business_id) references public.print_documents(id,business_id),
  foreign key (order_id,business_id) references public.print_orders(id,business_id),
  check ((lease_id is null)=(lease_until is null))
);
create index print_receipts_order_idx on go_print_private.document_receipts(business_id,order_id);
create table go_print_private.file_objects (
  business_id uuid not null, order_id uuid not null, document_id uuid not null,
  storage_key text primary key, lease_id uuid not null,
  status text not null default 'reserved' check (status in ('reserved','stored','delete_pending','deleted')),
  expires_at timestamptz not null, created_at timestamptz not null default now(),
  cleanup_lease uuid, cleanup_until timestamptz, attempts integer not null default 0 check (attempts>=0),
  foreign key (document_id,business_id) references public.print_documents(id,business_id),
  foreign key (order_id,business_id) references public.print_orders(id,business_id)
);
create index print_file_objects_due_idx on go_print_private.file_objects(business_id,expires_at) where status<>'deleted';
create table go_print_private.operations (
  id uuid primary key default gen_random_uuid(), business_id uuid not null,
  order_id uuid not null, document_id uuid,
  actor_id uuid, actor_kind text not null check (actor_kind in ('staff','customer','guest','worker')),
  operation text not null check (operation ~ '^[a-z_]{1,50}$'), result text not null check (result ~ '^[A-Z_]{1,100}$'),
  occurred_at timestamptz not null default now(),
  foreign key (order_id,business_id) references public.print_orders(id,business_id),
  foreign key (document_id,business_id) references public.print_documents(id,business_id)
);
create index print_operations_order_idx on go_print_private.operations(business_id,order_id,occurred_at);

create function go_print_private.catalog_business(p_slug text) returns uuid language sql stable security definer set search_path='' as $$
  -- Intentionally public catalogue facts only; EXECUTE is server-only. No
  -- customer identity, token or private business data is returned to guests.
  select s.business_id from public.print_shops s join public.businesses b on b.id=s.business_id
    where s.slug=p_slug and s.enabled and b.verified;
$$;
revoke all on function go_print_private.catalog_business(text) from public,anon,authenticated,service_role;
grant execute on function go_print_private.catalog_business(text) to go_print_backend;
create function go_print_private.receiving_enabled(p_business_id uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.businesses b join public.print_shops s on s.business_id=b.id
    where b.id=p_business_id and b.verified and s.enabled);
$$;
revoke all on function go_print_private.receiving_enabled(uuid) from public,anon,authenticated,service_role;
grant execute on function go_print_private.receiving_enabled(uuid) to go_print_backend;

-- API transactions SET LOCAL ROLE and SET LOCAL go_print.business_id. Even a
-- missing WHERE predicate cannot cross tenants. No Auth/admin grants are added.
do $$ declare target text; begin
  foreach target in array array['print_shops','print_options','print_capacity_slots','print_drawers','print_orders','print_documents','print_order_events'] loop
    execute format('grant select on public.%I to go_print_backend',target);
    execute format('create policy print_backend_scope on public.%I for all to go_print_backend using (business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid) with check (business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid)',target);
  end loop;
  foreach target in array array['order_secrets','document_receipts','file_objects','operations'] loop
    execute format('alter table go_print_private.%I enable row level security',target);
    execute format('alter table go_print_private.%I force row level security',target);
    execute format('revoke all on go_print_private.%I from public,anon,authenticated,service_role',target);
    execute format('grant select,insert on go_print_private.%I to go_print_backend',target);
    execute format('create policy print_backend_scope on go_print_private.%I for all to go_print_backend using (business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid) with check (business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid)',target);
  end loop;
end; $$;
grant insert,update on public.print_orders,public.print_documents to go_print_backend;
grant insert on public.print_order_events to go_print_backend;
grant update on public.print_capacity_slots to go_print_backend;
-- PostgreSQL requires an UPDATE grant to acquire SELECT ... FOR UPDATE on a
-- drawer. This single-column grant supports the preparation lock, not a UI API.
grant update(enabled) on public.print_drawers to go_print_backend;
grant update on go_print_private.document_receipts,go_print_private.file_objects to go_print_backend;

-- A locked upload lease may replace a QUARANTINED object's path. Each attempt
-- has an independent key, so an expired uploader cannot overwrite a later one.
create or replace function go_print_private.guard_document() returns trigger language plpgsql security invoker set search_path='' as $$
declare target public.print_orders; shop public.print_shops; file_count integer; byte_count bigint;
begin
  select * into strict target from public.print_orders where id=new.order_id and business_id=new.business_id for update;
  select * into strict shop from public.print_shops where business_id=new.business_id;
  if tg_op='INSERT' and (new.status<>'quarantined' or new.sha256 is not null or new.page_count is not null or new.validated_at is not null) then
    raise exception 'Documents must enter quarantine' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.id,new.business_id,new.order_id,new.original_name,new.mime_type,new.size_bytes,new.expires_at)
    is distinct from (old.id,old.business_id,old.order_id,old.original_name,old.mime_type,old.size_bytes,old.expires_at) then
    raise exception 'Document identity is immutable' using errcode='23514';
  end if;
  if tg_op='UPDATE' and new.storage_key<>old.storage_key and not (old.status='quarantined' and new.status='quarantined') then
    raise exception 'Validated file paths are immutable' using errcode='23514';
  end if;
  if tg_op='UPDATE' and old.status in ('rejected','deleted') and new.status<>old.status and new.status<>'deleted' then
    raise exception 'Rejected documents cannot be validated' using errcode='23514';
  end if;
  if target.status not in ('recibido','pendiente_revision','propuesta_alternativa') and
    not (tg_op='UPDATE' and new.status='deleted' and (target.status in ('entregado','rechazado','cancelado') or new.expires_at<=now())) then
    raise exception 'Accepted documents are immutable' using errcode='23514';
  end if;
  if new.size_bytes>shop.max_file_bytes or new.expires_at>target.created_at+make_interval(days=>shop.retention_days)
    or (new.status<>'deleted' and new.expires_at<=now()) or new.validated_at>now() then
    raise exception 'Invalid document limit or expiry' using errcode='23514';
  end if;
  select count(*),coalesce(sum(size_bytes),0) into file_count,byte_count from public.print_documents
    where business_id=new.business_id and order_id=new.order_id and id<>new.id;
  if file_count+1>shop.max_files or byte_count+new.size_bytes>shop.max_order_bytes then
    raise exception 'Order upload limit exceeded' using errcode='23514';
  end if;
  return new;
end;
$$;

-- Fix INSERT's verified-business check for the non-privileged scoped role.
-- The helper reveals one boolean and is not callable by public clients.
do $$ declare definition text; begin
  select pg_get_functiondef('go_print_private.guard_order()'::regprocedure) into definition;
  definition := replace(definition,
    'not exists(select 1 from public.businesses where id=new.business_id and verified)',
    'not go_print_private.receiving_enabled(new.business_id)');
  if position('not go_print_private.receiving_enabled(new.business_id)' in definition)=0 then
    raise exception 'Unexpected stage-1 guard definition';
  end if;
  definition := replace(definition,'if active_new and not active_old then',
    'if active_new and not active_old then
      if exists(select 1 from public.print_documents d join public.print_capacity_slots s on s.id=new.capacity_slot_id and s.business_id=new.business_id
        where d.order_id=new.id and d.business_id=new.business_id and d.expires_at<s.ends_at) then
        raise exception ''Document expires before production'' using errcode=''23514'';
      end if;');
  execute definition;
end; $$;
commit;
