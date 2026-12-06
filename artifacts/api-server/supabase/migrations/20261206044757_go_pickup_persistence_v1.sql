-- PROPOSAL #932/#935/#936. Authorized for isolated PostgreSQL tests ONLY.
-- No public RPC, runtime activation, existing-row rewrite or deletion.
-- A managed SQL operator receives only the new restricted NOLOGIN role. Parent
-- deletion hooks minimise pickup history; they do not authorize any deletion.
-- Native adapter reuses pickupService.ts and the canonical catalogue. Central
-- application and DEV activation remain subject to the owner's approval.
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
 if to_regprocedure('go_catalog_private.editor_items(jsonb)') is null
  or to_regprocedure('go_catalog_private.editor_quote(uuid,uuid[],uuid[],text[],timestamp with time zone,uuid,integer,text,integer)') is null
  or to_regprocedure('go_catalog_private.editor_rule_pass(uuid,jsonb,timestamp with time zone,uuid,integer,integer,text,integer)') is null
  or to_regclass('go_catalog_private.editor_structures') is null
  or to_regclass('go_catalog_private.associations') is null
 then raise exception 'PICKUP_CANONICAL_CATALOG_DEPENDENCY_MISSING';end if;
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
-- The existing trusted SQL operator owns the new schema and is the existing
-- server login. On managed non-superuser PostgreSQL, grant only the narrow role
-- to that operator; never to authenticated/anon/authenticator or a GO account.
do $$begin
 if not exists(select 1 from pg_catalog.pg_roles where rolname=current_user and rolsuper)
 then execute format('grant go_pickup_executor to %I',current_user);end if;
end;$$;
create schema go_pickup_private;
revoke all on schema go_pickup_private from public, anon, authenticated, service_role;
grant usage on schema go_pickup_private to go_pickup_executor;
-- Auth remains platform-owned: only guarded existing helpers resolve the caller.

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
 return array(select id from public.businesses where owner_id=auth.uid() order by id);
end;
$$;
create function go_pickup_private.lock_business(b uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
 perform go_pickup_private.assert_context();
 -- Same catalogue/booking lock already used by the shared association motor.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||b::text,0));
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
 row_id uuid primary key default gen_random_uuid(),
 business_id uuid unique references public.businesses(id) on delete set null,
 branch_id uuid check(branch_id is not distinct from business_id),
 revision bigint not null check(revision>0), document jsonb not null,
 check(jsonb_typeof(document)='object' and pg_catalog.octet_length(document::text)<=262144),
 check(document @> jsonb_build_object('businessId',coalesce(business_id::text,'erased'),'branchId',coalesce(branch_id::text,'erased'),'revision',revision,'version',1))
);
create table go_pickup_private.orders (
 id text primary key check(id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
 business_id uuid references public.businesses(id) on delete set null,
 branch_id uuid check(branch_id is not distinct from business_id),
 customer_id uuid references public.profiles(id) on delete set null,
 erased boolean not null default false,
 check(erased or business_id is not null and customer_id is not null),
 revision bigint not null check(revision>0), document jsonb not null,
 status text not null check(status in ('pending','confirmed','preparing','ready','delivered','rejected','cancelled')),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 check(jsonb_typeof(document)='object' and pg_catalog.octet_length(document::text)<=262144),
 check(coalesce(document @> jsonb_build_object('id',id,'businessId',coalesce(business_id::text,'erased'),'branchId',coalesce(branch_id::text,'erased'),
   'customerId',coalesce(customer_id::text,'erased'),'revision',revision,'status',status,'version',1,'payment','at_pickup','currency','EUR')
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
 customer_id uuid references public.profiles(id) on delete set null,
 document jsonb not null,
 check(document @> jsonb_build_object('id',id,'customerId',coalesce(customer_id::text,'erased'))
  and jsonb_typeof(document)='object' and pg_catalog.octet_length(document::text)<=262144)
);
create index pickup_customer_usuals on go_pickup_private.usuals(customer_id,id);
create table go_pickup_private.receipts (
 row_id uuid primary key default gen_random_uuid(),
 actor_id uuid references public.profiles(id) on delete set null,
 request_id text check(request_id ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$'),
 fingerprint text check(fingerprint ~ '^[a-f0-9]{64}$'),
 erased boolean not null default false,
 check(erased or actor_id is not null and request_id is not null and fingerprint is not null),
 result jsonb not null, created_at timestamptz not null default now(),
 unique(actor_id,request_id), check(pg_catalog.octet_length(result::text)<=262144)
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
 if new.erased and current_setting('go.pickup.erasure',true)='1'
  and exists(select 1 from pg_catalog.pg_namespace n join pg_catalog.pg_roles r on r.oid=n.nspowner
    where n.nspname='go_pickup_private' and r.rolname=current_user) then return new;end if;
 if old.erased or new.erased then raise exception using errcode='23514',message='PICKUP_DATA_ERASED';end if;
 if new.id<>old.id or new.business_id<>old.business_id or new.branch_id<>old.branch_id
  or new.customer_id<>old.customer_id or new.document->>'createdAt' is distinct from old.document->>'createdAt'
  or new.revision<>old.revision+1 or new.document->'history'->-1->>'actorId' is distinct from go_pickup_private.assert_context()::text
  or (new.document->'history')-(jsonb_array_length(new.document->'history')-1) is distinct from old.document->'history'
 then raise exception using errcode='23514',message='PICKUP_IDENTITY_OR_HISTORY_CHANGED';end if;
 return new;
end;
$$;
create trigger pickup_identity_history before update on go_pickup_private.orders
 for each row execute function go_pickup_private.order_identity_guard();

-- Parent deletion remains authorized by GO's existing Auth/business permissions.
-- These hooks erase only pickup references in that SAME transaction. They do not
-- delete accounts/companies, cascade-delete orders, cancel bookings or change roles.
create function go_pickup_private.erase_references(kind text,subject uuid) returns void
language plpgsql security definer set search_path='' as $$
declare o record; next_customer uuid;next_business uuid;clean jsonb;clean_lines jsonb;clean_history jsonb;
 previous_flag text:=current_setting('go.pickup.erasure',true);
begin
 if kind not in ('profiles','businesses') or subject is null then raise exception 'PICKUP_ERASURE_SCOPE_INVALID';end if;
 perform pg_catalog.set_config('go.pickup.erasure','1',true);
 for o in select * from go_pickup_private.orders where
   (kind='profiles' and (customer_id=subject or exists(select 1 from jsonb_array_elements(document->'history') h where h->>'actorId'=subject::text)))
   or (kind='businesses' and business_id=subject) order by id for update loop
  next_customer:=case when kind='profiles' and o.customer_id=subject then null else o.customer_id end;
  next_business:=case when kind='businesses' then null else o.business_id end;
  -- Reconstruct a whitelist: notes, preparations, proposals, labels and nested
  -- historical terms may contain personal data. Unknown JSON keys are NOT kept.
  select coalesce(jsonb_agg(jsonb_build_object('id','line-'||n,'title','Producto','quantity',l->'quantity',
   'unit',l->'unit','approximate',l->'approximate','preparation','','estimateMinor',l->'estimateMinor') order by n),'[]')
   into clean_lines from jsonb_array_elements(o.document->'lines') with ordinality x(l,n);
  select coalesce(jsonb_agg(jsonb_build_object('revision',h->'revision','actorId','erased','action',h->'action',
    'at',h->'at','message','') order by n),'[]') into clean_history
   from jsonb_array_elements(o.document->'history') with ordinality x(h,n);
  clean:=jsonb_build_object('version',1,'id',o.id,'businessId',coalesce(next_business::text,'erased'),
   'branchId',coalesce(next_business::text,'erased'),'customerId',coalesce(next_customer::text,'erased'),
   'revision',o.revision+1,'lines',clean_lines,'window',o.document->'window','status',o.status,
   'currency',o.document->'currency','payment','at_pickup','maxBudgetMinor',o.document->'maxBudgetMinor',
   'totalMinor',o.document->'totalMinor','approvedOverBudgetMinor',o.document->'approvedOverBudgetMinor',
   'proposal',null,'notes','','createdAt',o.document->'createdAt','updatedAt',o.document->'updatedAt',
   'history',clean_history,'erased',true);
  update go_pickup_private.orders set customer_id=next_customer,business_id=next_business,branch_id=next_business,
   document=clean,revision=o.revision+1,erased=true where id=o.id;
  update go_pickup_private.receipts set erased=true,fingerprint=null,result='{"erased":true}'
   where result->>'id'=o.id;
  clean:=jsonb_build_object('source','pickup','sourceId',o.id,'businessId',next_business,'customerId',next_customer,
    'status',o.status,'startsAt',o.document->'window'->'startsAt','endsAt',o.document->'window'->'endsAt',
    'visible',false,'completed',o.status='delivered','erased',true);
  update go_pickup_private.outbox set projection=clean where order_id=o.id;
  insert into go_pickup_private.outbox(order_id,revision,projection) values(o.id,o.revision+1,clean);
 end loop;
 if kind='profiles' then
  update go_pickup_private.usuals set customer_id=null,id='erased-'||row_number_value::text,
    document=jsonb_build_object('id','erased-'||row_number_value::text,'customerId','erased')
    from (select id old_id,gen_random_uuid() row_number_value from go_pickup_private.usuals where customer_id=subject) x
    where go_pickup_private.usuals.id=x.old_id;
  -- Keep a deduplication tombstone only for living counterparties; remove all
  -- identifiers and fingerprints belonging to the deleted person.
  update go_pickup_private.receipts set actor_id=null,request_id=null,fingerprint=null,erased=true,result='{"erased":true}' where actor_id=subject;
 else
  update go_pickup_private.configurations set business_id=null,branch_id=null,revision=revision+1,
   document=jsonb_build_object('version',1,'businessId','erased','branchId','erased','revision',revision+1,
    'enabled',false,'categories','[]'::jsonb,'timezone','UTC','freeText',false,'minimumLeadMinutes',0,'windows','[]'::jsonb)
   where business_id=subject;
  update go_pickup_private.usuals set document=jsonb_build_object('id',id,'customerId',coalesce(customer_id::text,'erased'),
    'title','','draft',null,'erased',true) where document->'draft'->>'businessId'=subject::text;
  update go_pickup_private.receipts set fingerprint=null,erased=true,result='{"erased":true}'
   where result->>'businessId'=subject::text or result->'draft'->>'businessId'=subject::text;
 end if;
 perform pg_catalog.set_config('go.pickup.erasure',coalesce(previous_flag,''),true);
end;
$$;
create function go_pickup_private.erase_parent() returns trigger
language plpgsql security definer set search_path='' as $$
begin perform go_pickup_private.erase_references(tg_table_name,old.id);return old;end;
$$;
create trigger go_pickup_profile_erasure before delete on public.profiles
 for each row execute function go_pickup_private.erase_parent();
create trigger go_pickup_business_erasure before delete on public.businesses
 for each row execute function go_pickup_private.erase_parent();

-- SECURITY DEFINER readers and parent-erasure hooks must also work when their
-- owner has no BYPASSRLS. No client/executor can impersonate the schema owner.
create function go_pickup_private.storage_owner_context() returns boolean
language sql stable security invoker set search_path='' as $$
 select exists(select 1 from pg_catalog.pg_namespace n join pg_catalog.pg_roles r on r.oid=n.nspowner
  where n.nspname='go_pickup_private' and r.rolname=current_user)
 and (current_setting('go.pickup.erasure',true)='1' or go_pickup_private.internal_access());
$$;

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
create policy pickup_config_storage on go_pickup_private.configurations for all using(go_pickup_private.storage_owner_context()) with check(go_pickup_private.storage_owner_context());
create policy pickup_order_storage on go_pickup_private.orders for all using(go_pickup_private.storage_owner_context()) with check(go_pickup_private.storage_owner_context());
create policy pickup_usual_storage on go_pickup_private.usuals for all using(go_pickup_private.storage_owner_context()) with check(go_pickup_private.storage_owner_context());
create policy pickup_receipt_storage on go_pickup_private.receipts for all using(go_pickup_private.storage_owner_context()) with check(go_pickup_private.storage_owner_context());
create policy pickup_outbox_storage on go_pickup_private.outbox for all using(go_pickup_private.storage_owner_context()) with check(go_pickup_private.storage_owner_context());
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
 using(go_pickup_private.internal_access() and (customer_id=go_pickup_private.assert_context() or go_pickup_private.manages(business_id)));
create policy pickup_order_insert on go_pickup_private.orders for insert to go_pickup_executor
 with check(go_pickup_private.internal_access() and customer_id=go_pickup_private.assert_context() and go_pickup_private.business_visible(business_id));
create policy pickup_order_update on go_pickup_private.orders for update to go_pickup_executor
 using(go_pickup_private.internal_access() and (customer_id=go_pickup_private.assert_context() or go_pickup_private.manages(business_id)))
 with check(go_pickup_private.internal_access() and (customer_id=go_pickup_private.assert_context() or go_pickup_private.manages(business_id)));
create policy pickup_usuals on go_pickup_private.usuals for all to go_pickup_executor
 using(go_pickup_private.internal_access() and customer_id=go_pickup_private.assert_context())
 with check(go_pickup_private.internal_access() and customer_id=go_pickup_private.assert_context());
create policy pickup_receipts on go_pickup_private.receipts for all to go_pickup_executor
 using(go_pickup_private.internal_access() and actor_id=go_pickup_private.assert_context())
 with check(go_pickup_private.internal_access() and actor_id=go_pickup_private.assert_context());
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
 from go_pickup_private.orders where business_id=b and not erased and status not in ('rejected','cancelled','delivered');
 return result;
end;
$$;

create function go_pickup_private.catalog_sources(bid uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare b record;i record;products jsonb;result jsonb:='[]';
begin
 perform go_pickup_private.assert_context();
 for b in select * from public.businesses where (bid is null or id=bid)
   and go_pickup_private.business_visible(id) order by id loop
  products:='[]';
  for i in select item,raw.ui_metadata from jsonb_array_elements(go_catalog_private.editor_items(
    jsonb_build_object('kind','business','businessId',b.id))) item
   join public.services raw on raw.id::text=item->>'id' and raw.business_id=b.id
   where item->>'kind'='product' and item->>'active'='true' and item->>'private'='false'
    and item->>'currency'='EUR' and coalesce(raw.ui_metadata->>'visible','true')<>'false'
   order by case when jsonb_typeof(raw.ui_metadata->'menuSectionOrder')='number' then (raw.ui_metadata->>'menuSectionOrder')::numeric end,
    case when jsonb_typeof(raw.ui_metadata->'menuItemOrder')='number' then (raw.ui_metadata->>'menuItemOrder')::numeric end,raw.created_at,raw.id loop
   products:=products||jsonb_build_array(jsonb_build_object('id',i.item->'id','businessId',b.id,
    'title',i.item->'name','description',i.item->'description','active',not(i.ui_metadata ? 'stock' or i.ui_metadata ? 'inventory'
      or coalesce(i.ui_metadata->>'stockManaged','false')<>'false'),'unit','unit',
    'priceMinor',case when jsonb_typeof(i.item->'price')='number' then round((i.item->>'price')::numeric*100) else null end,
    'photos',i.item->'photos','category',coalesce(i.ui_metadata->>'menuSection',''),'requiresQuote',
    jsonb_typeof(i.item->'price')='number' or exists(select 1 from go_catalog_private.associations a where a.source_id=(i.item->>'id')::uuid and a.active)
    or exists(select 1 from go_catalog_private.editor_structures e cross join lateral jsonb_array_elements(e.graph->'memberships') m
      where e.scope_key='business:'||b.id::text and m->>'itemId'=i.item->>'id' and m->>'archived'='false')));
  end loop;
  result:=result||jsonb_build_array(jsonb_build_object('id',b.id,'branchId',b.id,'name',b.name,'location',coalesce(b.address,''),
   'timezone',b.timezone,'owned',b.owner_id=auth.uid(),'category',b.ui_metadata->>'category','verified',b.verified,
   'booking_enabled',b.booking_enabled,'products',products,'openingHours',
   (select coalesce(jsonb_agg(jsonb_build_object('weekday',a.weekday,'from',to_char(a.start_time,'HH24:MI'),
    'to',to_char(a.end_time,'HH24:MI')) order by a.weekday,a.start_time,a.id),'[]')
    from public.availability a where a.business_id=b.id and a.staff_id is null and a.active)));
 end loop;
 return result;
end;
$$;
create function go_pickup_private.catalog_quote(b uuid,line jsonb,at_time timestamptz default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare q jsonb;condition jsonb;rules jsonb;quantity integer;
begin
 perform go_pickup_private.assert_context();
 if not go_pickup_private.business_visible(b) then raise exception using errcode='42501',message='PICKUP_FORBIDDEN';end if;
 q:=go_catalog_private.editor_quote(b,array[(line->>'productId')::uuid],
  array(select value::uuid from jsonb_array_elements_text(coalesce(line->'selectedAssociationIds','[]'))),
  array(select value from jsonb_array_elements_text(coalesce(line->'offerMembershipIds','[]'))),at_time,null,null,'pickup',0);
 if q->>'currency'<>'EUR' or exists(select 1 from jsonb_array_elements(q->'lines') x where x->>'kind'<>'product') then
  raise exception using errcode='PT422',message='CATALOG_PICKUP_PRODUCTS_ONLY';end if;
 if at_time is not null then
  quantity:=ceil(replace(line->>'quantity',',','.')::numeric)::integer;
  for condition in select value from jsonb_array_elements(coalesce(q->'editorOfferConditions','[]')) loop
   foreach rules in array array[condition->'groupRestrictions',condition->'subgroupRestrictions',condition->'membershipRestrictions'] loop
    if not go_catalog_private.editor_rule_pass(b,coalesce(rules,'{}'),at_time,null,null,0,'pickup',quantity) then
     raise exception using errcode='PT422',message='CATALOG_OFFER_RESTRICTED';end if;
   end loop;
  end loop;
 end if;
 return q;
end;
$$;
create function go_pickup_private.protocol() returns integer
language plpgsql security definer set search_path='' as $$
begin perform go_pickup_private.assert_context();return 2;end;
$$;

revoke all on all tables in schema go_pickup_private from public,anon,authenticated,service_role;
revoke all on all functions in schema go_pickup_private from public,anon,authenticated,service_role;
grant select,insert,update on go_pickup_private.configurations,go_pickup_private.orders,go_pickup_private.usuals to go_pickup_executor;
grant select,insert on go_pickup_private.receipts,go_pickup_private.outbox to go_pickup_executor;
grant execute on function go_pickup_private.internal_access(),go_pickup_private.manages(uuid),
 go_pickup_private.business_visible(uuid),go_pickup_private.assert_context(),go_pickup_private.owned_businesses(),
 go_pickup_private.lock_business(uuid),go_pickup_private.capacity_claims(uuid),
 go_pickup_private.order_identity_guard(),go_pickup_private.storage_owner_context(),
 go_pickup_private.catalog_sources(uuid),go_pickup_private.catalog_quote(uuid,jsonb,timestamptz),
 go_pickup_private.protocol() to go_pickup_executor;
-- Runtime activation remains separate. No GO user/client role receives this role.
commit;
