-- GO Imprimir stage 1. Additive schema only; never run against production
-- without explicit authorization. No catalogue, business or printer is seeded.
begin;
create schema go_print_private;
revoke all on schema go_print_private from public, anon, authenticated;
grant usage on schema go_print_private to authenticated, service_role;

create function go_print_private.can_manage(p_business_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and not coalesce((auth.jwt()->>'is_anonymous')::boolean, false)
    and exists(select 1 from public.businesses b
      where b.id=p_business_id and b.owner_id=(select auth.uid()) and b.verified=true);
$$;
revoke all on function go_print_private.can_manage(uuid) from public, anon;
grant execute on function go_print_private.can_manage(uuid) to authenticated, service_role;

create table public.print_shops (
  business_id uuid primary key references public.businesses(id) on delete restrict,
  slug text not null unique check (char_length(slug)<=80 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  enabled boolean not null default false, timezone text not null,
  min_lead_minutes integer not null check (min_lead_minutes between 0 and 10080),
  max_advance_days integer not null check (max_advance_days between 1 and 90),
  max_copies integer not null check (max_copies between 1 and 1000),
  max_files integer not null default 5 check (max_files between 1 and 5),
  max_file_bytes integer not null default 20971520 check (max_file_bytes between 1 and 20971520),
  max_order_bytes integer not null default 52428800 check (max_order_bytes between max_file_bytes and 52428800),
  retention_days integer not null default 7 check (retention_days between 1 and 30),
  check (min_lead_minutes < max_advance_days*1440)
);
create table public.print_options (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.print_shops(business_id) on delete restrict,
  label text not null check (char_length(trim(label)) between 1 and 200),
  options jsonb not null check (jsonb_typeof(options)='object'
    and options ?& array['paper_size','paper_type','color_mode','sides']
    and (options - array['paper_size','paper_type','color_mode','sides'])='{}'::jsonb
    and jsonb_typeof(options->'paper_size')='string' and char_length(trim(options->>'paper_size')) between 1 and 40
    and jsonb_typeof(options->'paper_type')='string' and char_length(trim(options->>'paper_type')) between 1 and 100
    and options->>'color_mode' in ('black_white','color') and options->>'sides' in ('single','double')),
  active boolean not null default false,
  unit_price_minor bigint check (unit_price_minor between 0 and 9007199254740991),
  currency text not null check (currency ~ '^[A-Z]{3}$'), unique (id,business_id)
);
create index print_options_business_idx on public.print_options(business_id);
create table public.print_capacity_slots (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.print_shops(business_id) on delete restrict,
  starts_at timestamptz not null, ends_at timestamptz not null,
  enabled boolean not null default false,
  max_orders integer not null check (max_orders between 1 and 10000),
  max_units integer not null check (max_units between 1 and 10000000),
  reserved_orders integer not null default 0 check (reserved_orders between 0 and max_orders),
  reserved_units integer not null default 0 check (reserved_units between 0 and max_units),
  check (ends_at>starts_at), unique (id,business_id)
);
create index print_capacity_business_time_idx on public.print_capacity_slots(business_id,starts_at);
create table public.print_drawers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.print_shops(business_id) on delete restrict,
  number integer not null check (number between 1 and 9999), enabled boolean not null default false,
  unique (id,business_id), unique (business_id,number)
);
create table public.print_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.print_shops(business_id) on delete restrict,
  customer_id uuid not null references auth.users(id) on delete restrict,
  print_option_id uuid not null, copies integer not null check (copies between 1 and 1000),
  options_snapshot jsonb not null,
  language text not null check (language in ('es','en')),
  payment_method text not null default 'in_store' check (payment_method='in_store'),
  status text not null default 'recibido' check (status in ('recibido','pendiente_revision','propuesta_alternativa',
    'aceptado','en_produccion','preparado','entregado','rechazado','cancelado')),
  status_reason text check (char_length(trim(status_reason)) between 1 and 1000),
  requested_deadline_at timestamptz not null, confirmed_deadline_at timestamptz, proposed_deadline_at timestamptz,
  quote_status text not null default 'requires_confirmation' check (quote_status in ('requires_confirmation','quoted','agreed')),
  price_minor bigint check (price_minor between 0 and 9007199254740991), currency text not null check (currency ~ '^[A-Z]{3}$'),
  customer_approved_at timestamptz,
  capacity_slot_id uuid, reserved_units integer not null default 0 check (reserved_units between 0 and 10000000),
  drawer_id uuid, version integer not null default 1 check (version>0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id,business_id), foreign key (print_option_id,business_id) references public.print_options(id,business_id),
  foreign key (capacity_slot_id,business_id) references public.print_capacity_slots(id,business_id),
  foreign key (drawer_id,business_id) references public.print_drawers(id,business_id),
  check (requested_deadline_at>created_at and updated_at>=created_at),
  check ((quote_status='requires_confirmation')=(price_minor is null)),
  check ((quote_status='agreed')=(customer_approved_at is not null)),
  check (status not in ('aceptado','en_produccion','preparado','entregado') or
    (confirmed_deadline_at is not null and capacity_slot_id is not null and reserved_units>0 and quote_status='agreed')),
  check (status not in ('preparado','entregado') or drawer_id is not null),
  check (status in ('preparado','entregado') or drawer_id is null),
  check (status not in ('recibido','pendiente_revision','propuesta_alternativa','rechazado') or
    (capacity_slot_id is null and reserved_units=0 and confirmed_deadline_at is null))
);
create index print_orders_business_status_idx on public.print_orders(business_id,status,created_at desc);
create index print_orders_customer_idx on public.print_orders(customer_id,business_id,created_at desc);
create index print_orders_option_idx on public.print_orders(business_id,print_option_id);
create index print_orders_slot_idx on public.print_orders(business_id,capacity_slot_id);
create unique index print_drawer_occupancy_idx on public.print_orders(business_id,drawer_id) where status='preparado';
create table public.print_documents (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, order_id uuid not null,
  original_name text not null check (char_length(trim(original_name)) between 1 and 200
    and original_name not in ('.','..') and original_name !~ '[[:cntrl:]/\\]'),
  mime_type text not null check (mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes integer not null check (size_bytes between 1 and 20971520),
  storage_key text not null unique check (char_length(storage_key)<=500
    and storage_key like business_id::text||'/'||order_id::text||'/'||id::text||'/%'
    and storage_key !~ '(^|/)\.\.?(/|$)|[[:cntrl:]\\]'),
  status text not null default 'quarantined' check (status in ('quarantined','validated','rejected','deleted')),
  sha256 text check (sha256 ~ '^[a-f0-9]{64}$'), page_count integer check (page_count between 1 and 10000),
  validated_at timestamptz, expires_at timestamptz not null,
  unique (id,business_id), foreign key (order_id,business_id) references public.print_orders(id,business_id) on delete cascade,
  check (status<>'validated' or (sha256 is not null and page_count is not null and validated_at is not null)),
  check (validated_at is null or expires_at>validated_at)
);
create index print_documents_order_idx on public.print_documents(business_id,order_id);
create index print_documents_expiry_idx on public.print_documents(expires_at) where status<>'deleted';
create table public.print_order_events (
  id uuid primary key default gen_random_uuid(), business_id uuid not null, order_id uuid not null,
  from_status text, to_status text not null, actor_id uuid references auth.users(id) on delete set null,
  occurred_at timestamptz not null default now(), reason text check (char_length(reason)<=1000),
  foreign key (order_id,business_id) references public.print_orders(id,business_id) on delete cascade,
  check (from_status is null or from_status in ('recibido','pendiente_revision','propuesta_alternativa','aceptado','en_produccion','preparado','entregado','rechazado','cancelado')),
  check (to_status in ('recibido','pendiente_revision','propuesta_alternativa','aceptado','en_produccion','preparado','entregado','rechazado','cancelado'))
);
create index print_order_events_order_idx on public.print_order_events(business_id,order_id,occurred_at);
-- Hashes are private even from the order's customer; no raw pickup or tracking token is stored.
create table go_print_private.order_secrets (
  business_id uuid not null, order_id uuid primary key,
  tracking_token_hash text not null unique check (tracking_token_hash ~ '^[a-f0-9]{64}$'),
  pickup_code_hash text not null check (pickup_code_hash ~ '^[a-f0-9]{64}$'),
  foreign key (order_id,business_id) references public.print_orders(id,business_id) on delete cascade
);

create function go_print_private.guard_shop() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then
    raise exception 'Invalid IANA timezone' using errcode='22023';
  end if;
  return new;
end;
$$;
create trigger print_shop_guard before insert or update on public.print_shops for each row execute function go_print_private.guard_shop();

create function go_print_private.guard_slot() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='UPDATE' and (new.id,new.business_id) is distinct from (old.id,old.business_id) then
    raise exception 'Slot identity is immutable' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.starts_at,new.ends_at,new.enabled) is not distinct from (old.starts_at,old.ends_at,old.enabled) then return new; end if;
  if tg_op='UPDATE' and old.reserved_orders>0 then raise exception 'Reserved slots cannot be rescheduled' using errcode='23514'; end if;
  -- Serialize schedule edits per shop; disjoint windows carry the aggregate
  -- capacity of the establishment, without guessing the number of printers.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.business_id::text,1));
  if new.enabled and exists(select 1 from public.print_capacity_slots s where s.business_id=new.business_id and s.id<>new.id
    and s.enabled and s.starts_at<new.ends_at and new.starts_at<s.ends_at) then
    raise exception 'Overlapping capacity slots' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger print_slot_guard before insert or update on public.print_capacity_slots for each row execute function go_print_private.guard_slot();

create function go_print_private.guard_order() returns trigger language plpgsql security invoker set search_path='' as $$
declare
  shop public.print_shops; option_row public.print_options; units bigint; file_count integer;
  active_old boolean := false; active_new boolean; next_deadline timestamptz;
begin
  select * into strict shop from public.print_shops where business_id=new.business_id;
  if tg_op='INSERT' then
    if new.status<>'recibido' or new.version<>1 or new.quote_status<>'requires_confirmation'
      or new.confirmed_deadline_at is not null or new.proposed_deadline_at is not null
      or new.customer_approved_at is not null or new.capacity_slot_id is not null or new.reserved_units<>0 or new.drawer_id is not null then
      raise exception 'New orders must start unaccepted' using errcode='23514';
    end if;
    if not shop.enabled or not exists(select 1 from public.businesses where id=new.business_id and verified) then
      raise exception 'Print shop is closed' using errcode='23514';
    end if;
    select * into option_row from public.print_options where id=new.print_option_id and business_id=new.business_id and active;
    if not found then raise exception 'Print option unavailable' using errcode='23514'; end if;
    if new.copies>shop.max_copies or new.requested_deadline_at<=now()
      or new.requested_deadline_at<now()+make_interval(mins=>shop.min_lead_minutes)
      or new.requested_deadline_at>now()+make_interval(days=>shop.max_advance_days) then
      raise exception 'Invalid copies or deadline' using errcode='23514';
    end if;
    new.currency := option_row.currency;
    new.options_snapshot := option_row.options;
  else
    if (new.id,new.business_id,new.customer_id,new.print_option_id,new.copies,new.options_snapshot,new.language,new.payment_method,new.requested_deadline_at,new.created_at,new.currency)
      is distinct from (old.id,old.business_id,old.customer_id,old.print_option_id,old.copies,old.options_snapshot,old.language,old.payment_method,old.requested_deadline_at,old.created_at,old.currency) then
      raise exception 'Order identity and requested terms are immutable' using errcode='23514';
    end if;
    if old.status in ('entregado','rechazado','cancelado') then raise exception 'Terminal order is immutable' using errcode='23514'; end if;
    if new.status<>old.status and not (
      (old.status='recibido' and new.status in ('pendiente_revision','rechazado','cancelado')) or
      (old.status='pendiente_revision' and new.status in ('aceptado','propuesta_alternativa','rechazado','cancelado')) or
      (old.status='propuesta_alternativa' and new.status in ('pendiente_revision','aceptado','rechazado','cancelado')) or
      (old.status='aceptado' and new.status in ('en_produccion','cancelado')) or
      (old.status='en_produccion' and new.status='preparado') or
      (old.status='preparado' and new.status='entregado')) then
      raise exception 'Invalid print transition' using errcode='23514';
    end if;
    if old.status in ('aceptado','en_produccion','preparado') and
      (new.price_minor,new.quote_status,new.customer_approved_at,new.confirmed_deadline_at,new.proposed_deadline_at,new.capacity_slot_id,new.reserved_units)
      is distinct from (old.price_minor,old.quote_status,old.customer_approved_at,old.confirmed_deadline_at,old.proposed_deadline_at,old.capacity_slot_id,old.reserved_units) then
      raise exception 'Accepted terms are immutable' using errcode='23514';
    end if;
    active_old := old.status in ('aceptado','en_produccion');
    if (new.price_minor,new.proposed_deadline_at) is distinct from (old.price_minor,old.proposed_deadline_at)
      and (new.quote_status='agreed' or new.customer_approved_at is not null) then
      raise exception 'Changed terms require new customer approval' using errcode='23514';
    end if;
    if new.quote_status='agreed' and old.quote_status<>'agreed' and old.quote_status<>'quoted' then
      raise exception 'Quote must be offered before approval' using errcode='23514';
    end if;
    new.version := old.version+1;
  end if;
  new.updated_at := now();
  if tg_op='UPDATE' and new.status<>old.status and new.status in ('rechazado','propuesta_alternativa') and nullif(trim(new.status_reason),'') is null then
    raise exception 'Reason required' using errcode='23514';
  end if;
  if new.customer_approved_at is not null and (new.customer_approved_at<new.created_at or new.customer_approved_at>now()) then
    raise exception 'Invalid approval timestamp' using errcode='23514';
  end if;
  if new.status='propuesta_alternativa' and (new.proposed_deadline_at is null or new.proposed_deadline_at<=now() or new.quote_status not in ('quoted','agreed')) then
    raise exception 'Alternative terms required' using errcode='23514';
  end if;
  if tg_op='UPDATE' and new.status='aceptado' and old.status<>'aceptado' then
    next_deadline := coalesce(new.proposed_deadline_at,new.requested_deadline_at);
    if new.quote_status<>'agreed' or new.customer_approved_at is null or new.confirmed_deadline_at is distinct from next_deadline
      or next_deadline<=now() then raise exception 'Customer approval required' using errcode='23514'; end if;
    select count(*),coalesce(sum(page_count::bigint*new.copies),0) into file_count,units
      from public.print_documents where business_id=new.business_id and order_id=new.id;
    if file_count<1 or file_count>shop.max_files or units<1 or units>10000000 or units<>new.reserved_units
      or exists(select 1 from public.print_documents where business_id=new.business_id and order_id=new.id
        and (status<>'validated' or expires_at<=now() or validated_at>now())) then
      raise exception 'Validated documents required' using errcode='23514';
    end if;
  end if;
  if tg_op='UPDATE' and new.status in ('en_produccion','preparado') and old.status<>new.status and
    exists(select 1 from public.print_documents where business_id=new.business_id and order_id=new.id
      and (status<>'validated' or expires_at<=now() or validated_at>now())) then
    raise exception 'Validated documents required' using errcode='23514';
  end if;
  active_new := new.status in ('aceptado','en_produccion');
  if active_new and not active_old then
    -- UPDATE obtains the slot row lock. The bounded counters serialize acceptance.
    update public.print_capacity_slots set reserved_orders=reserved_orders+1,reserved_units=reserved_units+new.reserved_units
      where id=new.capacity_slot_id and business_id=new.business_id and enabled
        and starts_at>=now() and ends_at<=new.confirmed_deadline_at
        and reserved_orders<max_orders and reserved_units+new.reserved_units<=max_units;
    if not found then raise exception 'Capacity unavailable' using errcode='23514'; end if;
  elsif active_old and not active_new then
    update public.print_capacity_slots set reserved_orders=reserved_orders-1,reserved_units=reserved_units-old.reserved_units
      where id=old.capacity_slot_id and business_id=old.business_id and reserved_orders>0 and reserved_units>=old.reserved_units;
    if not found then raise exception 'Invalid capacity release' using errcode='23514'; end if;
  end if;
  if new.status='preparado' and not exists(select 1 from public.print_drawers
    where id=new.drawer_id and business_id=new.business_id and enabled) then
    raise exception 'Drawer unavailable' using errcode='23514';
  end if;
  return new;
end;
$$;
create trigger print_order_guard before insert or update on public.print_orders for each row execute function go_print_private.guard_order();

create function go_print_private.guard_document() returns trigger language plpgsql security invoker set search_path='' as $$
declare target public.print_orders; shop public.print_shops; file_count integer; byte_count bigint;
begin
  -- Serializes concurrent uploads for one order, including total byte/count limits.
  select * into strict target from public.print_orders where id=new.order_id and business_id=new.business_id for update;
  select * into strict shop from public.print_shops where business_id=new.business_id;
  if tg_op='INSERT' and (new.status<>'quarantined' or new.sha256 is not null or new.page_count is not null or new.validated_at is not null) then
    raise exception 'Documents must enter quarantine' using errcode='23514';
  end if;
  if tg_op='UPDATE' and (new.id,new.business_id,new.order_id,new.original_name,new.mime_type,new.size_bytes,new.storage_key,new.expires_at)
    is distinct from (old.id,old.business_id,old.order_id,old.original_name,old.mime_type,old.size_bytes,old.storage_key,old.expires_at) then
    raise exception 'Document identity is immutable' using errcode='23514';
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
create trigger print_document_guard before insert or update on public.print_documents for each row execute function go_print_private.guard_document();

create function go_print_private.record_event() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='INSERT' then
    insert into public.print_order_events(business_id,order_id,to_status,actor_id,reason) values(new.business_id,new.id,new.status,auth.uid(),new.status_reason);
  elsif new.status<>old.status then
    insert into public.print_order_events(business_id,order_id,from_status,to_status,actor_id,reason)
      values(new.business_id,new.id,old.status,new.status,auth.uid(),new.status_reason);
  end if;
  return new;
end;
$$;
create trigger print_order_event after insert or update on public.print_orders for each row execute function go_print_private.record_event();
revoke all on function go_print_private.guard_shop(),go_print_private.guard_slot(),go_print_private.guard_order(),go_print_private.guard_document(),go_print_private.record_event() from public, anon, authenticated;

-- Stage 1 intentionally grants no direct client order/document/event mutations.
-- Stage 2 must implement authenticated scoped commands, validation and CAS versioning.
do $$ declare target text; begin
  foreach target in array array['print_shops','print_options','print_capacity_slots','print_drawers','print_orders','print_documents','print_order_events'] loop
    execute format('alter table public.%I enable row level security',target);
    execute format('alter table public.%I force row level security',target);
    execute format('revoke all on public.%I from public,anon,authenticated,service_role',target);
    execute format('grant select on public.%I to authenticated',target);
    execute format('grant select,insert,update,delete on public.%I to service_role',target);
  end loop;
end; $$;
alter table go_print_private.order_secrets enable row level security;
alter table go_print_private.order_secrets force row level security;
revoke all on go_print_private.order_secrets from public,anon,authenticated;
grant select,insert,update,delete on go_print_private.order_secrets to service_role;
create policy print_shops_owner on public.print_shops for select to authenticated using ((select go_print_private.can_manage(business_id)));
create policy print_options_owner on public.print_options for select to authenticated using ((select go_print_private.can_manage(business_id)));
create policy print_capacity_owner on public.print_capacity_slots for select to authenticated using ((select go_print_private.can_manage(business_id)));
create policy print_drawers_owner on public.print_drawers for select to authenticated using ((select go_print_private.can_manage(business_id)));
create policy print_orders_read on public.print_orders for select to authenticated
  using (customer_id=(select auth.uid()) or (select go_print_private.can_manage(business_id)));
create policy print_documents_read on public.print_documents for select to authenticated
  using (exists(select 1 from public.print_orders o where o.id=order_id and o.business_id=print_documents.business_id
    and (o.customer_id=(select auth.uid()) or (select go_print_private.can_manage(o.business_id)))));
create policy print_events_owner on public.print_order_events for select to authenticated using ((select go_print_private.can_manage(business_id)));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('go-print-documents','go-print-documents',false,20971520,array['application/pdf','image/jpeg','image/png']);
-- No authenticated upload/update/delete policy: callers cannot mark an unsafe file valid.
create policy go_print_validated_download on storage.objects for select to authenticated
  using (bucket_id='go-print-documents' and exists(select 1 from public.print_documents d
    join public.print_orders o on (o.id,o.business_id)=(d.order_id,d.business_id)
    where d.storage_key=name and d.status='validated' and d.validated_at<=now() and d.expires_at>now()
    and (o.customer_id=(select auth.uid()) or (select go_print_private.can_manage(o.business_id)))));
-- Permissive policies are OR-combined. These bucket-scoped restrictive guards
-- prevent a pre-existing/general Storage policy from opening GO Print uploads.
create policy go_print_download_guard on storage.objects as restrictive for select to authenticated
  using (bucket_id<>'go-print-documents' or exists(select 1 from public.print_documents d
    join public.print_orders o on (o.id,o.business_id)=(d.order_id,d.business_id)
    where d.storage_key=name and d.status='validated' and d.validated_at<=now() and d.expires_at>now()
    and (o.customer_id=(select auth.uid()) or (select go_print_private.can_manage(o.business_id)))));
create policy go_print_anon_guard on storage.objects as restrictive for all to anon
  using (bucket_id<>'go-print-documents') with check (bucket_id<>'go-print-documents');
create policy go_print_insert_guard on storage.objects as restrictive for insert to authenticated
  with check (bucket_id<>'go-print-documents');
create policy go_print_update_guard on storage.objects as restrictive for update to authenticated
  using (bucket_id<>'go-print-documents') with check (bucket_id<>'go-print-documents');
create policy go_print_delete_guard on storage.objects as restrictive for delete to authenticated
  using (bucket_id<>'go-print-documents');
commit;

