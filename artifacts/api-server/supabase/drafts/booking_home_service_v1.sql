-- Review draft. Depends on the canonical timeline, calendar exceptions and voluntary catalogue.
begin;

create schema go_booking_home_private;
revoke all on schema go_booking_home_private from public, anon, authenticated;
grant usage on schema go_booking_home_private to authenticated;

create table go_booking_home_private.settings (
 business_id uuid primary key references public.businesses(id),
 rules jsonb not null,
 revision integer not null default 1,
 updated_by uuid not null,
 updated_at timestamptz not null default now()
);
alter table go_booking_home_private.settings enable row level security;
revoke all on go_booking_home_private.settings from public, anon, authenticated;

create function go_booking_home_private.manage(p_business uuid,p_rules jsonb,p_revision integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare saved go_booking_home_private.settings; origin jsonb; band jsonb; rate record;
 services uuid[]; staff_ids uuid[]; previous_end integer:=-1; low integer; high integer;
begin
 perform go_catalog_private.owner(p_business);
 if not exists(select 1 from public.businesses where id=p_business and verified) then
  raise exception using errcode='42501',message='BOOKING_HOME_FORBIDDEN';end if;
 if p_rules is not null then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business::text,0));
 end if;
 select * into saved from go_booking_home_private.settings where business_id=p_business;
 if p_rules is not null then
  if coalesce(saved.revision,0) is distinct from p_revision then
   raise exception using errcode='PT409',message='BOOKING_HOME_STALE';end if;
  if jsonb_typeof(p_rules) is distinct from 'object'
   or (p_rules-array['enabled','origin','serviceIds','staffIds','bands'])<>'{}'::jsonb
   or jsonb_typeof(p_rules->'enabled') is distinct from 'boolean'
   or jsonb_typeof(p_rules->'serviceIds') is distinct from 'array'
   or jsonb_typeof(p_rules->'staffIds') is distinct from 'array'
   or jsonb_typeof(p_rules->'bands') is distinct from 'array' then
    raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_RULES';end if;
  if jsonb_array_length(p_rules->'serviceIds')>128 or jsonb_array_length(p_rules->'staffIds')>128
   or jsonb_array_length(p_rules->'bands')>24 then
    raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_RULES';end if;
  select coalesce(array_agg(value::uuid),'{}') into services from jsonb_array_elements_text(p_rules->'serviceIds');
  select coalesce(array_agg(value::uuid),'{}') into staff_ids from jsonb_array_elements_text(p_rules->'staffIds');
  if cardinality(services)<>(select count(*) from public.services s where s.business_id=p_business and s.id=any(services)
      and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true' and go_catalog_private.kind(s.ui_metadata)='service')
   or cardinality(staff_ids)<>(select count(*) from public.staff s where s.business_id=p_business and s.id=any(staff_ids)
      and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true') then
   raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_SELECTION';end if;
  origin:=nullif(p_rules->'origin','null');
  if origin is not null and (jsonb_typeof(origin)<>'object' or (origin-array['latitude','longitude'])<>'{}'::jsonb
   or jsonb_typeof(origin->'latitude') is distinct from 'number' or jsonb_typeof(origin->'longitude') is distinct from 'number'
   or (origin->>'latitude')::numeric not between -90 and 90 or (origin->>'longitude')::numeric not between -180 and 180) then
    raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_ORIGIN';end if;
  if (p_rules->>'enabled')::boolean and (origin is null or cardinality(services)=0 or cardinality(staff_ids)=0
   or jsonb_array_length(p_rules->'bands')=0) then
    raise exception using errcode='PT422',message='BOOKING_HOME_INCOMPLETE';end if;
  for band in select value from jsonb_array_elements(p_rules->'bands') loop
   if jsonb_typeof(band) is distinct from 'object'
    or (band-array['fromMeters','toMeters','basisPoints','serviceRates'])<>'{}'::jsonb
    or jsonb_typeof(band->'fromMeters') is distinct from 'number' or coalesce(band->>'fromMeters','') !~ '^[0-9]{1,7}$'
    or jsonb_typeof(band->'toMeters') is distinct from 'number' or coalesce(band->>'toMeters','') !~ '^[0-9]{1,7}$'
    or jsonb_typeof(band->'basisPoints') is distinct from 'number' or coalesce(band->>'basisPoints','') !~ '^[0-9]{1,6}$'
    or jsonb_typeof(band->'serviceRates') is distinct from 'object' then
     raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_BAND';end if;
   low:=(band->>'fromMeters')::integer;high:=(band->>'toMeters')::integer;
   if low<previous_end or high<=low or high>5000000 then
    raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_BAND';end if;
   previous_end:=high;
   for rate in select key,value from jsonb_each(band->'serviceRates') loop
    if rate.key::uuid::text<>rate.key or not(rate.key::uuid=any(services)) or jsonb_typeof(rate.value) is distinct from 'number'
     or rate.value::text !~ '^[0-9]{1,6}$' then
     raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_RATE';end if;
   end loop;
  end loop;
  insert into go_booking_home_private.settings(business_id,rules,updated_by)
   values(p_business,p_rules,auth.uid()) on conflict(business_id) do update
   set rules=excluded.rules,revision=settings.revision+1,updated_by=excluded.updated_by,updated_at=now()
   returning * into saved;
 end if;
 return jsonb_build_object('rules',saved.rules,'revision',coalesce(saved.revision,0),'routingAvailable',false,
  'services',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'label',s.name) order by s.name,s.id)
    from public.services s where s.business_id=p_business and s.active
     and coalesce(s.ui_metadata->>'archived','false')<>'true' and go_catalog_private.kind(s.ui_metadata)='service'),'[]'::jsonb),
  'professionals',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'label',s.display_name) order by s.display_name,s.id)
    from public.staff s where s.business_id=p_business and s.active
     and coalesce(s.ui_metadata->>'archived','false')<>'true'),'[]'::jsonb));
exception when invalid_text_representation then
 raise exception using errcode='PT422',message='BOOKING_HOME_INVALID_RULES';
end $$;

-- Internal planning only. Call with independently verified road-route evidence.
-- These arguments are intentionally unavailable to the Data API and mobile.
create function go_booking_home_private.quote(p_business uuid,p_roots uuid[],p_selected uuid[],p_staff uuid,p_start timestamptz,
 p_metres integer,p_outbound_seconds integer,p_return_seconds integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rules jsonb; catalog jsonb; plan jsonb; band jsonb; line jsonb; lines jsonb:='[]'; ids uuid[];
 base numeric; extra numeric; total_extra numeric:=0; points integer; before_minutes integer; after_minutes integer;
 depart_at timestamptz; return_at timestamptz; service uuid; professional public.staff;
begin
 perform go_catalog_private.readable(p_business);
 if p_metres is null or p_metres not between 0 and 5000000 or p_outbound_seconds is null or p_return_seconds is null
  or p_outbound_seconds not between 0 and 86400 or p_return_seconds not between 0 and 86400
  or (p_metres>0 and (p_outbound_seconds=0 or p_return_seconds=0)) then
   raise exception using errcode='PT422',message='BOOKING_HOME_ROUTE_REQUIRED';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business::text,0));
 select s.rules into rules from go_booking_home_private.settings s where business_id=p_business and (s.rules->>'enabled')::boolean;
 if not found or p_staff is null or not(rules->'staffIds' @> jsonb_build_array(p_staff)) then
  raise exception using errcode='PT422',message='BOOKING_HOME_UNAVAILABLE';end if;
 select value into band from jsonb_array_elements(rules->'bands')
  where (p_metres>(value->>'fromMeters')::integer or (p_metres=0 and (value->>'fromMeters')::integer=0))
   and p_metres<=(value->>'toMeters')::integer;
 if not found then raise exception using errcode='PT422',message='BOOKING_HOME_OUTSIDE_COVERAGE';end if;
 catalog:=go_catalog_private.quote(p_business,p_roots,p_selected);
 if catalog->>'ready' is distinct from 'true' or not((rules->'serviceIds') @> (catalog->'serviceIds')) then
  raise exception using errcode='PT422',message='BOOKING_HOME_INCOMPATIBLE_SERVICES';end if;
 select array_agg(value::uuid order by ordinality) into ids from jsonb_array_elements_text(catalog->'serviceIds') with ordinality;
 plan:=go_booking_timeline_private.plan(p_business,ids,p_start,p_staff);
 if jsonb_array_length(coalesce(plan->'resourceIntervals','[]'))>0 then
  raise exception using errcode='PT422',message='BOOKING_HOME_RESOURCE_UNAVAILABLE';end if;
 if (plan->>'staffId')::uuid is distinct from p_staff or exists(select 1 from jsonb_array_elements(plan->'workIntervals') iv
   where (iv->>'staffId')::uuid is distinct from p_staff) then
  raise exception using errcode='PT422',message='BOOKING_HOME_STAFF_UNAVAILABLE';end if;
 before_minutes:=(p_outbound_seconds+59)/60;after_minutes:=(p_return_seconds+59)/60;
 depart_at:=p_start-make_interval(mins=>before_minutes);
 return_at:=(plan->>'endsAt')::timestamptz+make_interval(mins=>after_minutes);
 select * into professional from public.staff where id=p_staff and business_id=p_business and active;
 if not found or depart_at<=now()
  or go_booking_timeline_private.blocked(professional.ui_metadata->'bookingBlocks',depart_at,return_at)
  or exists(select 1 from public.businesses b where b.id=p_business
    and go_booking_timeline_private.blocked(b.ui_metadata->'bookingBlocks',depart_at,return_at))
  or exists(select 1 from public.bookings b where b.business_id=p_business and (b.staff_id=p_staff or b.staff_id is null)
    and b.status in ('PENDING','CONFIRMED') and b.starts_at<return_at and b.ends_at>depart_at)
  or not go_booking_timeline_private.work_free(p_business,p_staff,depart_at,return_at,null) then
   raise exception using errcode='PT409',message='BOOKING_HOME_TRAVEL_UNAVAILABLE';end if;
 foreach service in array ids loop
  if not go_booking_timeline_private.in_shift(p_business,null,service,depart_at,return_at,true)
   or not go_booking_timeline_private.in_shift(p_business,p_staff,service,depart_at,return_at,false) then
    raise exception using errcode='PT409',message='BOOKING_HOME_TRAVEL_UNAVAILABLE';end if;
 end loop;
 for line in select value from jsonb_array_elements(catalog->'lines') loop
  base:=(line->>'charge')::numeric;
  points:=case when line->>'kind'='service' and line->>'included'='false'
   then coalesce((band->'serviceRates'->>(line->>'itemId'))::integer,(band->>'basisPoints')::integer) else 0 end;
  extra:=round(base*points/10000,2);total_extra:=total_extra+extra;
  lines:=lines||jsonb_build_array(line||jsonb_build_object('basePrice',base,'surchargeBasisPoints',points,
    'surcharge',extra,'finalPrice',base+extra));
 end loop;
 return jsonb_build_object('catalogue',catalog,'plan',plan,'distanceMeters',p_metres,'outboundMinutes',before_minutes,
  'returnMinutes',after_minutes,'departAt',depart_at,'returnAt',return_at,'lines',lines,'currency',catalog->'currency',
  'basePrice',catalog->'totalPrice','surcharge',total_extra,'totalPrice',(catalog->>'totalPrice')::numeric+total_extra);
end $$;

create function public.go_booking_home_settings(p_business_id uuid,p_rules jsonb,p_revision integer)
returns jsonb language sql security invoker set search_path='' as $$
 select go_booking_home_private.manage(p_business_id,p_rules,p_revision)
$$;
revoke all on all functions in schema go_booking_home_private from public, anon, authenticated;
revoke all on function public.go_booking_home_settings(uuid,jsonb,integer) from public, anon, authenticated;
grant execute on function go_booking_home_private.manage(uuid,jsonb,integer),
 public.go_booking_home_settings(uuid,jsonb,integer) to authenticated;

commit;
