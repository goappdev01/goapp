-- PROPOSAL #932/#935/#936. Authorized for isolated PostgreSQL tests ONLY.
-- No public RPC, runtime activation, role membership, existing-table rewrite or deletion.
-- Native transaction adapter reuses pickupService.ts; Nelson must approve its connection
-- and the canonical catalogue/branch mapping before any central application.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
declare object_name text;
begin
 foreach object_name in array array['public.businesses','public.profiles','public.business_settings',
   'public.services','public.availability','public.admin_memberships'] loop
  if to_regclass(object_name) is null then raise exception 'PICKUP_DEPENDENCY_MISSING: %',object_name;end if;
 end loop;
 if to_regprocedure('auth.uid()') is null then raise exception 'PICKUP_AUTH_DEPENDENCY_MISSING';end if;
 if to_regnamespace('go_pickup_private') is not null
   or exists(select 1 from pg_catalog.pg_roles where rolname='go_pickup_executor') then
  raise exception 'PICKUP_OBJECT_COLLISION_REQUIRES_REVIEW';
 end if;
 -- Fail before changing anything when the operator cannot provision this scoped role.
 if not exists(select 1 from pg_catalog.pg_roles where rolname=current_user and (rolsuper or rolcreaterole)) then
  raise exception 'PICKUP_ROLE_PROVISIONING_REQUIRES_OPERATOR';
 end if;
end;
$$;

create role go_pickup_executor nologin noinherit nosuperuser nocreatedb nocreaterole nobypassrls;
create schema go_pickup_private;
revoke all on schema go_pickup_private from public, anon, authenticated, service_role;
grant usage on schema go_pickup_private, auth to go_pickup_executor;
grant execute on function auth.uid() to go_pickup_executor;

create function go_pickup_private.internal_access() returns boolean
language sql stable security definer set search_path = '' as $$
 select auth.uid() is not null and exists(select 1 from public.admin_memberships m
  where m.user_id=auth.uid() and m.active and (m.level='owner'
    or m.permissions @> array['admin.access','development']::text[]));
$$;
create function go_pickup_private.manages(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select go_pickup_private.internal_access() and exists(select 1 from public.businesses x
  where x.id=b and x.owner_id=auth.uid());
$$;
create function go_pickup_private.assert_context() returns uuid
language plpgsql security definer set search_path = '' as $$
declare u uuid:=auth.uid();
begin
 -- Freeze the live grant for this transaction; a concurrent revocation waits, then
 -- the next operation sees the revoked row. No user_metadata/roles from the body.
 perform 1 from public.admin_memberships m where m.user_id=u and m.active
  and (m.level='owner' or m.permissions @> array['admin.access','development']::text[]) for share;
 if not found then raise exception using errcode='42501',message='PICKUP_FORBIDDEN';end if;
 return u;
end;
$$;
create function go_pickup_private.owned_businesses() returns uuid[]
language plpgsql security definer set search_path = '' as $$
begin
 perform go_pickup_private.assert_context();
 return array(select id from public.businesses where owner_id=auth.uid() order by id for share);
end;
$$;
create function go_pickup_private.lock_business(b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 perform go_pickup_private.assert_context();
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-pickup-business:'||b::text,0));
 perform 1 from public.businesses x where x.id=b
  and (x.owner_id=auth.uid() or x.verified and x.booking_enabled) for share;
 if not found then raise exception using errcode='42501',message='PICKUP_BUSINESS_UNAVAILABLE';end if;
 -- Catalogue edits, ownership and opening-hour updates cannot race a checked save.
 perform 1 from public.business_settings s where s.business_id=b for share;
 perform 1 from public.services s where s.business_id=b order by s.id for share;
 perform 1 from public.availability a where a.business_id=b order by a.id for share;
end;
$$;

-- V1 proposal: business is an existing single establishment; no synthetic branch
-- record is created. branch_id MUST equal business_id until an agreed branch table exists.
create table go_pickup_private.configurations (
 business_id uuid primary key references public.businesses(id) on delete restrict,
 branch_id uuid not null check(branch_id=business_id),
 revision bigint not null check(revision>0), document jsonb not null,
 check(jsonb_typeof(document)='object' and pg_catalog.octet_length(document::text)<=262144),
 check(document @> jsonb_build_object('businessId',business_id::text,'branchId',branch_id::text,'revision',revision,'version',1))
);
create table go_pickup_private.orders (
 id text primary key check(id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
 business_id uuid not null references public.businesses(id) on delete restrict,
 branch_id uuid not null check(branch_id=business_id),
 customer_id uuid not null references public.profiles(id) on delete restrict,
 revision bigint not null check(revision>0), document jsonb not null,
 status text not null check(status in ('pending','confirmed','preparing','ready','delivered','rejected','cancelled')),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 check(jsonb_typeof(document)='object' and pg_catalog.octet_length(document::text)<=262144),
 check(coalesce(document @> jsonb_build_object('id',id,'businessId',business_id::text,'branchId',branch_id::text,
   'customerId',customer_id::text,'revision',revision,'status',status,'version',1,'payment','at_pickup','currency','EUR')
  and jsonb_typeof(document->'lines')='array'
  and jsonb_typeof(document->'history')='array'
  and (document->'window'->>'startsAt')::timestamptz=starts_at
  and (document->'window'->>'endsAt')::timestamptz=ends_at,false))
);
create index pickup_customer_orders on go_pickup_private.orders(customer_id,id);
create index pickup_business_orders on go_pickup_private.orders(business_id,branch_id,id);
create index pickup_active_capacity on go_pickup_private.orders(business_id,branch_id,starts_at)
 where status not in ('rejected','cancelled','delivered');
create table go_pickup_private.usuals (
 id text primary key check(id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
 customer_id uuid not null references public.profiles(id) on delete restrict,
 document jsonb not null,
 check(document @> jsonb_build_object('id',id,'customerId',customer_id::text)
  and jsonb_typeof(document)='object' and pg_catalog.octet_length(document::text)<=262144)
);
create index pickup_customer_usuals on go_pickup_private.usuals(customer_id,id);
create table go_pickup_private.receipts (
 actor_id uuid not null references public.profiles(id) on delete restrict,
 request_id text not null check(request_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
 fingerprint text not null check(fingerprint ~ '^[a-f0-9]{64}$'),
 result jsonb not null, created_at timestamptz not null default now(),
 primary key(actor_id,request_id), check(pg_catalog.octet_length(result::text)<=262144)
);
create table go_pickup_private.outbox (
 order_id text not null references go_pickup_private.orders(id) on delete restrict,
 revision bigint not null check(revision>0), projection jsonb not null,
 created_at timestamptz not null default now(), primary key(order_id,revision),
 check(projection @> jsonb_build_object('sourceId',order_id,'source','pickup')
  and pg_catalog.octet_length(projection::text)<=16384)
);

create function go_pickup_private.order_identity_guard() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
 if new.id<>old.id or new.business_id<>old.business_id or new.branch_id<>old.branch_id
  or new.customer_id<>old.customer_id or new.document->>'createdAt' is distinct from old.document->>'createdAt'
  or new.revision<>old.revision+1 or new.document->'history'->-1->>'actorId' is distinct from auth.uid()::text
  or (new.document->'history')-(jsonb_array_length(new.document->'history')-1) is distinct from old.document->'history'
 then raise exception using errcode='23514',message='PICKUP_IDENTITY_OR_HISTORY_CHANGED';end if;
 return new;
end;
$$;
create trigger pickup_identity_history before update on go_pickup_private.orders
 for each row execute function go_pickup_private.order_identity_guard();

alter table go_pickup_private.configurations enable row level security;
alter table go_pickup_private.configurations force row level security;
alter table go_pickup_private.orders enable row level security;
alter table go_pickup_private.orders force row level security;
alter table go_pickup_private.usuals enable row level security;
alter table go_pickup_private.usuals force row level security;
alter table go_pickup_private.receipts enable row level security;
alter table go_pickup_private.receipts force row level security;
alter table go_pickup_private.outbox enable row level security;
alter table go_pickup_private.outbox force row level security;
-- No grants on businesses are added; visibility uses a narrowly guarded helper.
create function go_pickup_private.business_visible(b uuid) returns boolean
language sql stable security definer set search_path = '' as $$
 select go_pickup_private.internal_access() and exists(select 1 from public.businesses x
  where x.id=b and (x.owner_id=auth.uid() or x.verified and x.booking_enabled));
$$;
create policy pickup_config_read on go_pickup_private.configurations for select to go_pickup_executor
 using(go_pickup_private.business_visible(business_id));
create policy pickup_config_insert on go_pickup_private.configurations for insert to go_pickup_executor
 with check(go_pickup_private.manages(business_id));
create policy pickup_config_update on go_pickup_private.configurations for update to go_pickup_executor
 using(go_pickup_private.manages(business_id)) with check(go_pickup_private.manages(business_id));
create policy pickup_order_read on go_pickup_private.orders for select to go_pickup_executor
 using(go_pickup_private.internal_access() and (customer_id=auth.uid() or go_pickup_private.manages(business_id)));
create policy pickup_order_insert on go_pickup_private.orders for insert to go_pickup_executor
 with check(go_pickup_private.internal_access() and customer_id=auth.uid() and go_pickup_private.business_visible(business_id));
create policy pickup_order_update on go_pickup_private.orders for update to go_pickup_executor
 using(go_pickup_private.internal_access() and (customer_id=auth.uid() or go_pickup_private.manages(business_id)))
 with check(go_pickup_private.internal_access() and (customer_id=auth.uid() or go_pickup_private.manages(business_id)));
create policy pickup_usuals on go_pickup_private.usuals for all to go_pickup_executor
 using(go_pickup_private.internal_access() and customer_id=auth.uid())
 with check(go_pickup_private.internal_access() and customer_id=auth.uid());
create policy pickup_receipts on go_pickup_private.receipts for all to go_pickup_executor
 using(go_pickup_private.internal_access() and actor_id=auth.uid())
 with check(go_pickup_private.internal_access() and actor_id=auth.uid());
create policy pickup_outbox_read on go_pickup_private.outbox for select to go_pickup_executor
 using(go_pickup_private.internal_access() and exists(select 1 from go_pickup_private.orders o where o.id=order_id));
create policy pickup_outbox_insert on go_pickup_private.outbox for insert to go_pickup_executor
 with check(go_pickup_private.internal_access() and exists(select 1 from go_pickup_private.orders o where o.id=order_id));

-- Capacity is business-wide, but customer reads must never return other people's
-- lines, notes, prices, identities or messages. This is the only aggregate bypass.
create function go_pickup_private.capacity_claims(b uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
 if not go_pickup_private.business_visible(b) then raise exception using errcode='42501',message='PICKUP_FORBIDDEN';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'businessId',business_id,'branchId',branch_id,
  'status',status,'window',document->'window') order by id),'[]') into result
 from go_pickup_private.orders where business_id=b and status not in ('rejected','cancelled','delivered');
 return result;
end;
$$;

revoke all on all tables in schema go_pickup_private from public,anon,authenticated,service_role;
revoke all on all functions in schema go_pickup_private from public,anon,authenticated,service_role;
grant select,insert,update on go_pickup_private.configurations,go_pickup_private.orders,go_pickup_private.usuals to go_pickup_executor;
grant select,insert on go_pickup_private.receipts,go_pickup_private.outbox to go_pickup_executor;
grant execute on function go_pickup_private.internal_access(),go_pickup_private.manages(uuid),
 go_pickup_private.business_visible(uuid),go_pickup_private.assert_context(),go_pickup_private.owned_businesses(),
 go_pickup_private.lock_business(uuid),go_pickup_private.capacity_claims(uuid),
 go_pickup_private.order_identity_guard() to go_pickup_executor;
-- No GRANT go_pickup_executor TO ... here. Activation is an independently reviewed
-- server-only role membership/connection decision, not a public JWT permission.
commit;
