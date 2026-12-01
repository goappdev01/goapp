-- Reuse the existing floor JSON, booking table ID and capacity selector. No business or booking data is rewritten.
create function go_restaurant_private.valid_capacity(p_value text)
returns boolean language sql immutable set search_path = '' as $$
  select case when p_value ~ '^[1-9][0-9]{0,9}$' then p_value::numeric <= 2147483647 else false end;
$$;
create function go_restaurant_private.valid_groups(p_config jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare item jsonb;
begin
  if p_config->>'sectorId' is distinct from 'restauracion' or not (p_config ? 'plantillaItems') then return true; end if;
  if jsonb_typeof(p_config->'plantillaItems') is distinct from 'array' then return false; end if;
  for item in select value from jsonb_array_elements(p_config->'plantillaItems') loop
    if item ? 'capacity' and (jsonb_typeof(item->'capacity') is distinct from 'number'
      or not go_restaurant_private.valid_capacity(item->>'capacity')) then return false; end if;
    if item ? 'zone' and (jsonb_typeof(item->'zone') is distinct from 'string' or length(btrim(item->>'zone')) not between 1 and 160) then return false; end if;
  end loop;
  return true;
end $$;
create function go_restaurant_private.valid_resources(p_plan jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare item jsonb; ids text[] := '{}';
begin
  if p_plan is null or p_plan = 'null'::jsonb then return true; end if;
  if jsonb_typeof(p_plan->'elements') is distinct from 'array' then return false; end if;
  for item in select value from jsonb_array_elements(p_plan->'elements') loop
    if coalesce(item->>'id','')='' or item->>'id'=any(ids) then return false; end if;
    ids := array_append(ids,item->>'id');
    if (item->>'type'='mesa' and coalesce(item->>'demoArchived','false')<>'true' or item->>'reservable'='true')
      and not go_restaurant_private.valid_capacity(item->>'capacity') then return false; end if;
    if item ? 'zone' and (jsonb_typeof(item->'zone') is distinct from 'string' or length(btrim(item->>'zone')) not between 1 and 160) then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function go_restaurant_private.valid_capacity(text), go_restaurant_private.valid_groups(jsonb), go_restaurant_private.valid_resources(jsonb) from public, anon;
grant execute on function go_restaurant_private.valid_capacity(text), go_restaurant_private.valid_groups(jsonb), go_restaurant_private.valid_resources(jsonb) to authenticated;
-- NOT VALID preserves older documents; every subsequent insert/update is checked.
alter table public.go_owner_business_documents add constraint go_owner_restaurant_groups_valid
  check (go_restaurant_private.valid_groups(payload->'config') and
    (payload->'config'->>'sectorId' is distinct from 'restauracion' or go_restaurant_private.valid_resources(payload->'plan'))) not valid;

create or replace function go_restaurant_private.table_for(p_business uuid,p_party integer,p_start timestamptz,p_end timestamptz,p_exclude uuid default null)
returns text language plpgsql stable security definer set search_path='' as $$
declare chosen text; room_limit integer; occupied integer; plan jsonb;
begin
 if auth.uid() is null or not exists(select 1 from public.businesses b where b.id=p_business
   and (b.owner_id=auth.uid() or b.verified and b.booking_enabled
     or exists(select 1 from public.bookings x where x.business_id=p_business and x.customer_id=auth.uid()))) then
  raise exception using errcode='42501',message='RESTAURANT_ACCESS_REQUIRED';end if;
 if p_party is null or p_party not between 1 and 40 or p_end<=p_start then
  raise exception using errcode='22023',message='RESTAURANT_INVALID_PARTY_SIZE';end if;
 select s.payload->'floorPlan' into plan from public.business_settings s where s.business_id=p_business;
 if jsonb_typeof(plan->'elements') is distinct from 'array' then
  raise exception using errcode='PT422',message='RESTAURANT_TABLES_UNCONFIGURED';end if;
 if (plan->>'occupancyLimit') ~ '^[0-9]{1,4}$' then room_limit:=(plan->>'occupancyLimit')::integer;end if;
 if room_limit is not null then
  select coalesce(sum(b.party_size),0) into occupied from public.bookings b
   where b.business_id=p_business and b.id is distinct from p_exclude
    and b.status in ('PENDING','CONFIRMED') and b.starts_at<p_end and b.ends_at>p_start;
  if occupied+p_party>room_limit then return null;end if;
 end if;
 select e->>'id' into chosen from jsonb_array_elements(plan->'elements') e
  where e->>'type' in ('mesa','zona','silla','butaca','sala','plaza','habitacion','custom')
   and e->>'reservable'='true' and e->>'status'='disponible' and coalesce(e->>'demoArchived','false')<>'true'
   and case when go_restaurant_private.valid_capacity(e->>'capacity') then (e->>'capacity')::integer else 0 end >= p_party
   and not exists(select 1 from public.bookings b where b.business_id=p_business
    and b.id is distinct from p_exclude and b.restaurant_table_id=e->>'id'
    and b.status in ('PENDING','CONFIRMED') and b.starts_at<p_end and b.ends_at>p_start)
  order by case when go_restaurant_private.valid_capacity(e->>'capacity') then (e->>'capacity')::integer else 0 end,e->>'id' limit 1;
 return chosen;
end $$;

create or replace function go_restaurant_private.guard_plan() returns trigger
language plpgsql security definer set search_path='' as $$
declare b record; table_after jsonb; item jsonb; ids text[]:='{}'; cap integer;
begin
 if not exists(select 1 from public.businesses x where x.id=new.business_id
   and x.ui_metadata->>'category'='restaurante') then return new;end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||new.business_id::text,0));
 if not go_restaurant_private.valid_groups(new.payload) then raise exception using errcode='22023',message='RESTAURANT_INVALID_GROUP_CAPACITY';end if;
 if new.payload ? 'floorPlan' then
  if jsonb_typeof(new.payload->'floorPlan'->'elements') is distinct from 'array'
   or jsonb_array_length(new.payload->'floorPlan'->'elements')>200
   or new.payload->'floorPlan'->>'businessId' is distinct from new.business_id::text then
   raise exception using errcode='22023',message='RESTAURANT_INVALID_FLOOR_PLAN';end if;
  if new.payload->'floorPlan' ? 'occupancyLimit' and
   ((new.payload->'floorPlan'->>'occupancyLimit')!~'^[0-9]{1,4}$'
    or (new.payload->'floorPlan'->>'occupancyLimit')::integer<1) then
   raise exception using errcode='22023',message='RESTAURANT_INVALID_AFORO';end if;
  for item in select value from jsonb_array_elements(new.payload->'floorPlan'->'elements') loop
   if coalesce(item->>'id','')='' or length(item->>'id')>100 or item->>'id'=any(ids) then
    raise exception using errcode='22023',message='RESTAURANT_INVALID_TABLE';end if;
   ids:=array_append(ids,item->>'id');
   if (item->>'type'='mesa' or item->>'reservable'='true') and not go_restaurant_private.valid_capacity(item->>'capacity') then
    raise exception using errcode='22023',message='RESTAURANT_INVALID_TABLE';end if;
   if item ? 'zone' and (jsonb_typeof(item->'zone') is distinct from 'string' or length(btrim(item->>'zone')) not between 1 and 160) then
    raise exception using errcode='22023',message='RESTAURANT_INVALID_TABLE_ZONE';end if;
  end loop;
  if new.payload->'floorPlan' ? 'occupancyLimit' then
   cap:=(new.payload->'floorPlan'->>'occupancyLimit')::integer;
   for b in select starts_at,ends_at from public.bookings where business_id=new.business_id
    and status in ('PENDING','CONFIRMED') and ends_at>now() loop
    if cap < (select coalesce(sum(party_size),0) from public.bookings x
      where x.business_id=new.business_id and x.status in ('PENDING','CONFIRMED')
       and x.starts_at<b.ends_at and x.ends_at>b.starts_at) then
     raise exception using errcode='PT409',message='RESTAURANT_AFORO_IN_USE';end if;
   end loop;
  end if;
 end if;
 for b in select distinct restaurant_table_id,party_size from public.bookings
  where business_id=new.business_id and status in ('PENDING','CONFIRMED')
   and ends_at>now() and restaurant_table_id is not null loop
  select value into table_after from jsonb_array_elements(coalesce(new.payload->'floorPlan'->'elements','[]'::jsonb))
   where value->>'id'=b.restaurant_table_id;
  if table_after is null or table_after->>'reservable' is distinct from 'true'
   or table_after->>'status' is distinct from 'disponible' or coalesce(table_after->>'demoArchived','false')='true'
   or not go_restaurant_private.valid_capacity(table_after->>'capacity')
   or (table_after->>'capacity')::integer<b.party_size then
   raise exception using errcode='PT409',message='RESTAURANT_TABLE_IN_USE';end if;
 end loop;
 if tg_op='UPDATE' and old.payload->'floorPlan' ? 'persistenceRevision'
   and new.payload->'floorPlan' is distinct from old.payload->'floorPlan'
   and (coalesce(new.payload->'floorPlan'->>'persistenceRevision','0')::bigint
     <> (old.payload->'floorPlan'->>'persistenceRevision')::bigint + 1) then
  raise exception using errcode='PT409',message='RESTAURANT_PLAN_CHANGED';end if;
 return new;
end; $$;
