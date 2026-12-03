-- REVIEW ONLY: rollback for project xiyxziyjpgnqfecbhmqn; requires separate production authorization.
BEGIN;
-- Production rollback preflight for Supabase project xiyxziyjpgnqfecbhmqn.
-- Execute only through the connector targeted to that project after explicit authorization.
-- A booking written with phase policy version 1 needs a separate compatibility decision.
DO $guard$
DECLARE function_count integer; function_digest text;
BEGIN
  IF current_database() <> 'goapp_phase_test_owner_20261115' OR current_user <> 'postgres' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_WRONG_DATABASE_OR_ROLE';
  END IF;
  IF md5(pg_get_functiondef('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)'::regprocedure)) <> '51355ffd2ebd5713712868fe81e39b47'
    OR md5(pg_get_functiondef('go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean)'::regprocedure)) <> '716eb053fd827b18fb75ce18dbd1e412'
    OR md5(pg_get_functiondef('go_booking_timeline_private.shift(jsonb,timestamptz)'::regprocedure)) <> 'a0a7906a6c422306c28127a4daf9b71d'
    OR md5(pg_get_functiondef('go_booking_timeline_private.lock_configuration()'::regprocedure)) <> 'a5763fc5f7e580fd3e18933d687ed770' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_MIGRATED_FUNCTIONS_CHANGED';
  END IF;
  SELECT count(*), md5(string_agg(n.nspname || '.' || p.proname || ':' ||
      md5(pg_get_functiondef(p.oid)), ',' ORDER BY n.nspname,p.proname))
  INTO function_count, function_digest
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE (n.nspname = 'public' AND p.proname IN
      ('go_booking_professional_capacity','go_booking_phase_policy_version',
       'go_booking_gap_policy_version','go_booking_day_analysis'))
     OR (n.nspname = 'go_booking_timeline_private' AND p.proname IN
      ('validate_service_timing','effective_timing','snapshot_waits','released_waits',
       'valid_ordinary_remainders','professional_capacity','valid_gap','minimum_service',
       'validate_gap_policy','available_segments','occupied','gap_start_windows',
       'gap_start_possible','gap_admission','day_analysis'));
  IF function_count <> 19 OR function_digest <> 'c375f1d204e0db6cadbcec09640da0b5' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_NEW_FUNCTIONS_CHANGED';
  END IF;
  IF public.go_booking_gap_policy_version() <> 1 OR public.go_booking_phase_policy_version() <> 1 THEN
    RAISE EXCEPTION 'BOOKING_PHASE_POLICY_NOT_ACTIVE';
  END IF;
  IF EXISTS (SELECT 1 FROM public.bookings
      WHERE timing_snapshot ->> 'phasePolicyVersion' = '1') THEN
    RAISE EXCEPTION 'BOOKING_PHASE_POST_MIGRATION_BOOKINGS_REQUIRE_REVIEW';
  END IF;
END
$guard$;

CREATE OR REPLACE FUNCTION go_booking_timeline_private.shift(p_plan jsonb, p_start timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO ''
AS $function$
declare result jsonb:=p_plan; key text; rows jsonb; item jsonb; delta interval;
begin
 delta:=p_start-(p_plan->>'startsAt')::timestamptz;
 foreach key in array array['phases','workIntervals','resourceIntervals'] loop
  rows:='[]';
  for item in select value from jsonb_array_elements(coalesce(p_plan->key,'[]')) loop
   rows:=rows||jsonb_build_array(item||jsonb_build_object(
    'startsAt',(item->>'startsAt')::timestamptz+delta,'endsAt',(item->>'endsAt')::timestamptz+delta));
  end loop;
  result:=jsonb_set(result,array[key],rows);
 end loop;
 return result||jsonb_build_object('startsAt',p_start,'endsAt',(p_plan->>'endsAt')::timestamptz+delta);
end; $function$;


CREATE OR REPLACE FUNCTION go_booking_timeline_private.plan(p_business uuid, p_services uuid[], p_start timestamp with time zone, p_staff uuid DEFAULT NULL::uuid, p_frozen jsonb DEFAULT NULL::jsonb, p_exclude uuid DEFAULT NULL::uuid, p_customer uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 business public.businesses; service public.services; professional public.staff;
 selected uuid; timing jsonb; phase jsonb; phases jsonb:='[]'; work jsonb:='[]'; resources jsonb:='[]';
 demands jsonb; demand jsonb; resource jsonb; resource_key text; quantity integer; capacity integer;
 phase_minutes integer; offset_minutes integer:=0; work_minutes integer:=0; wait_minutes integer:=0;
 a timestamptz; z timestamptz; assigned uuid; wanted uuid; default_staff uuid; candidate record; phase_key text; seen text[]:='{}';
 details jsonb:='[]'; money text; amount numeric:=0; known_price boolean:=true;
 configured boolean:=true; assigned_ok boolean; candidate_ok boolean; result jsonb; iv jsonb; other jsonb; tick timestamptz; used numeric;
 frozen_booking public.bookings;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='AUTHENTICATION_REQUIRED';end if;
 if p_customer is not null and p_customer<>auth.uid() and not exists(select 1 from public.businesses b
  where b.id=p_business and b.verified and b.owner_id=auth.uid()) then
  raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 if p_exclude is not null then
  select * into frozen_booking from public.bookings b where b.id=p_exclude and b.business_id=p_business
   and (b.customer_id=auth.uid() or exists(select 1 from public.businesses company
    where company.id=b.business_id and company.verified and company.owner_id=auth.uid()));
  if not found or coalesce(p_customer,auth.uid())<>frozen_booking.customer_id then
   raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
  if p_frozen is distinct from coalesce(frozen_booking.timing_snapshot,go_booking_timeline_private.legacy(frozen_booking)) then
   raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 elsif p_frozen is not null then
  raise exception using errcode='42501',message='BOOKING_FORBIDDEN';
 end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking-customer:'||coalesce(p_customer,auth.uid())::text,0));
 select * into business from public.businesses where id=p_business;
 if not found or not business.verified or not business.booking_enabled then
  raise exception using errcode='PT422',message='BOOKING_BUSINESS_UNAVAILABLE';end if;
 if p_start is null or not isfinite(p_start) or p_start<=now()
  or (date_trunc('minute',p_start)<>p_start and not coalesce((p_frozen->>'legacy')::boolean,false)) then
  raise exception using errcode='PT422',message='BOOKING_INVALID_INTERVAL';end if;
 if p_services is null or cardinality(p_services) not between 1 and 32 or array_ndims(p_services)<>1
  or array_lower(p_services,1)<>1 or (select count(distinct s) from unnest(p_services) s)<>cardinality(p_services) then
  raise exception using errcode='PT422',message='BOOKING_INVALID_SERVICES';end if;
 if p_frozen is null then
  foreach selected in array p_services loop
   select * into service from public.services s where s.id=selected and s.business_id=p_business
    and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true' and coalesce(s.ui_metadata->>'visible','true')<>'false';
   if not found then raise exception using errcode='PT422',message='BOOKING_SERVICE_UNAVAILABLE';end if;
   if money is not null and money<>service.currency then raise exception using errcode='PT422',message='BOOKING_MIXED_CURRENCY';end if;
   money:=service.currency;if service.price is null then known_price:=false;else amount:=amount+service.price;end if;
   timing:=service.ui_metadata->'timing';
   if timing is null then timing:=jsonb_build_object('version',1,'mode','simple','resourcesConfigured',false);end if;
   if jsonb_typeof(timing)<>'object' or timing->>'version' is distinct from '1' or coalesce(timing->>'mode','') not in ('simple','phases')
    or jsonb_typeof(timing->'resourcesConfigured') is distinct from 'boolean' then
    raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
   configured:=configured and (timing->>'resourcesConfigured')::boolean;
   if timing->>'mode'='simple' then
    if timing ? 'phases' then
     demands:=timing->'phases';
     if jsonb_typeof(demands) is distinct from 'array' or jsonb_array_length(demands)<>1
      or demands->0->>'kind' is distinct from 'work'
      or demands->0->'durationMinutes' is distinct from to_jsonb(service.duration_minutes) then
      raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
    else
     demands:=jsonb_build_array(jsonb_build_object('id','simple','name',service.name,'kind','work',
      'durationMinutes',service.duration_minutes,'resources','[]'::jsonb));
    end if;
   else
    if (timing->>'resourcesConfigured') is distinct from 'true' then
     raise exception using errcode='PT422',message='BOOKING_RESOURCE_CONFIGURATION_REQUIRED';end if;
    demands:=timing->'phases';
    if jsonb_typeof(demands) is distinct from 'array' or jsonb_array_length(demands) not between 1 and 64 then
     raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
   end if;
   seen:='{}';phase_minutes:=offset_minutes;
   for phase in select value from jsonb_array_elements(demands) loop
    if jsonb_typeof(phase)<>'object' or jsonb_typeof(phase->'id') is distinct from 'string'
     or nullif(phase->>'id','') is null or phase->>'id'=any(seen)
     or jsonb_typeof(phase->'name') is distinct from 'string'
     or nullif(phase->>'name','') is null or coalesce(phase->>'kind','') not in ('work','wait')
     or jsonb_typeof(phase->'durationMinutes') is distinct from 'number'
     or (phase->>'durationMinutes')!~'^[0-9]+$' or (phase->>'durationMinutes')::numeric not between 1 and 1440
     or jsonb_typeof(coalesce(phase->'resources','[]'))<>'array' then
     raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
    seen:=array_append(seen,phase->>'id');
    phase:=phase||jsonb_build_object('serviceId',selected,'offsetMinutes',offset_minutes);
    offset_minutes:=offset_minutes+(phase->>'durationMinutes')::integer;
    if offset_minutes>10080 then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
    phases:=phases||jsonb_build_array(phase);
   end loop;
   details:=details||jsonb_build_array(jsonb_build_object('id',service.id,'title',service.name,
    'durationMinutes',offset_minutes-phase_minutes,'price',service.price,'currency',service.currency,'priceKnown',service.price is not null));
  end loop;
  result:=jsonb_build_object('version',1,'timezone',business.timezone,'serviceIds',to_jsonb(p_services),
   'startsAt',p_start,'endsAt',p_start+offset_minutes*interval '1 minute','totalClientMinutes',offset_minutes,
   'totalDurationMinutes',offset_minutes,'resourcesConfigured',configured,'phases',phases,'serviceDetails',details,
   'totalPrice',case when known_price then amount else null end,'currency',money);
 else
  result:=go_booking_timeline_private.shift(p_frozen,p_start);phases:=result->'phases';
  offset_minutes:=ceil(extract(epoch from((result->>'endsAt')::timestamptz-p_start))/60);
 end if;
 -- Unknown historical resources are conservative, in BOTH insertion orders.
 -- No catalogue-based chair allocation is invented for an existing receipt.
 if not coalesce((result->>'resourcesConfigured')::boolean,false) and exists(
  select 1 from public.bookings b cross join lateral jsonb_array_elements(coalesce(b.timing_snapshot->'resourceIntervals','[]')) r
  where b.business_id=p_business and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED')
  and (r->>'startsAt')::timestamptz<(result->>'endsAt')::timestamptz and (r->>'endsAt')::timestamptz>p_start) then
  raise exception using errcode='23P01',message='BOOKING_RESOURCE_CONFLICT';end if;
 z:=(result->>'endsAt')::timestamptz;
 foreach selected in array p_services loop
  perform 1 from public.services s where s.id=selected and s.business_id=p_business and s.active
   and coalesce(s.ui_metadata->>'archived','false')<>'true' and coalesce(s.ui_metadata->>'visible','true')<>'false';
  if not found then raise exception using errcode='PT422',message='BOOKING_SERVICE_UNAVAILABLE';end if;
 end loop;
 if exists(select 1 from public.bookings b where b.customer_id=coalesce(p_customer,auth.uid())
  and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED') and b.starts_at<z and b.ends_at>p_start) then
  raise exception using errcode='23P01',message='BOOKING_CUSTOMER_CONFLICT';end if;
 if not go_booking_timeline_private.in_shift(p_business,null,null,p_start,z,true)
  or go_booking_timeline_private.blocked(business.ui_metadata->'bookingBlocks',p_start,z) then
  raise exception using errcode='PT422',message='BOOKING_OUTSIDE_AVAILABILITY';end if;
 -- No preference means ONE qualified default professional for every implicit
 -- work phase. Only explicit per-phase staffId can request a staff handoff.
 if p_frozen is null and p_staff is null and exists(select 1 from jsonb_array_elements(result->'phases') p
  where p->>'kind'='work' and nullif(p->>'staffId','') is null) then
  assigned_ok:=false;
  for candidate in
   select s.id from public.staff s where s.business_id=p_business and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true'
   union all select null::uuid where not exists(select 1 from public.staff s where s.business_id=p_business and s.active)
   order by 1 nulls last
  loop
   candidate_ok:=true;
   if candidate.id is not null then select * into professional from public.staff where id=candidate.id;end if;
   for other in select value from jsonb_array_elements(result->'phases') p
    where p->>'kind'='work' and nullif(p->>'staffId','') is null
   loop
    selected:=(other->>'serviceId')::uuid;
    a:=p_start+(other->>'offsetMinutes')::integer*interval '1 minute';
    z:=a+(other->>'durationMinutes')::integer*interval '1 minute';
    if candidate.id is not null then
     if professional.ui_metadata ? 'serviceIds' and (jsonb_typeof(professional.ui_metadata->'serviceIds')<>'array'
      or (jsonb_array_length(professional.ui_metadata->'serviceIds')>0
      and not(professional.ui_metadata->'serviceIds' @> jsonb_build_array(selected::text)))) then candidate_ok:=false;exit;end if;
     if not go_booking_timeline_private.in_shift(p_business,candidate.id,selected,a,z,false)
      or go_booking_timeline_private.blocked(professional.ui_metadata->'bookingBlocks',a,z) then candidate_ok:=false;exit;end if;
    end if;
    if not go_booking_timeline_private.in_shift(p_business,null,selected,a,z,true)
     or not go_booking_timeline_private.work_free(p_business,candidate.id,a,z,p_exclude) then candidate_ok:=false;exit;end if;
   end loop;
   if candidate_ok then default_staff:=candidate.id;assigned_ok:=true;exit;end if;
  end loop;
  if not assigned_ok then raise exception using errcode='23P01',message='BOOKING_CONFLICT';end if;
 end if;
 -- Legacy rows remain full-span and keep historical duration and identity.
 if coalesce((result->>'legacy')::boolean,false) then
  work:=result->'workIntervals';
 else
  phases:='[]';
  for phase in select value from jsonb_array_elements(result->'phases') loop
   selected:=(phase->>'serviceId')::uuid;
   a:=p_start+(phase->>'offsetMinutes')::integer*interval '1 minute';
   z:=a+(phase->>'durationMinutes')::integer*interval '1 minute';
   assigned:=null;assigned_ok:=false;
   if phase->>'kind'='work' then
    begin wanted:=coalesce(nullif(phase->>'staffId','')::uuid,p_staff,default_staff);
    exception when invalid_text_representation then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end;
    for candidate in
     select s.id from public.staff s where s.business_id=p_business and s.active
      and coalesce(s.ui_metadata->>'archived','false')<>'true' and (wanted is null or s.id=wanted)
      and not(p_frozen is not null and phase ? 'staffId' and phase->>'staffId' is null)
     union all select null::uuid where wanted is null and ((p_frozen is not null and phase ? 'staffId' and phase->>'staffId' is null)
      or not exists(select 1 from public.staff s where s.business_id=p_business and s.active))
     order by 1 nulls last
    loop
     if candidate.id is not null then
      select * into professional from public.staff where id=candidate.id;
      if professional.ui_metadata ? 'serviceIds' and (jsonb_typeof(professional.ui_metadata->'serviceIds')<>'array'
       or (jsonb_array_length(professional.ui_metadata->'serviceIds')>0
       and not(professional.ui_metadata->'serviceIds' @> jsonb_build_array(selected::text)))) then continue;end if;
      if not go_booking_timeline_private.in_shift(p_business,candidate.id,selected,a,z,false)
       or go_booking_timeline_private.blocked(professional.ui_metadata->'bookingBlocks',a,z) then continue;end if;
     end if;
     if not go_booking_timeline_private.in_shift(p_business,null,selected,a,z,true)
      or not go_booking_timeline_private.work_free(p_business,candidate.id,a,z,p_exclude) then continue;end if;
     assigned:=candidate.id;assigned_ok:=true;exit;
    end loop;
    if not assigned_ok then raise exception using errcode='23P01',message='BOOKING_CONFLICT';end if;
    work_minutes:=work_minutes+(phase->>'durationMinutes')::integer;
    work:=work||jsonb_build_array(jsonb_build_object('startsAt',a,'endsAt',z,'staffId',assigned,'serviceId',selected));
   else
    if nullif(phase->>'staffId','') is not null then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
    wait_minutes:=wait_minutes+(phase->>'durationMinutes')::integer;
   end if;
   phases:=phases||jsonb_build_array(phase||jsonb_build_object('startsAt',a,'endsAt',z,'staffId',assigned));
   seen:='{}';
   for demand in select value from jsonb_array_elements(coalesce(phase->'resources','[]')) loop
    resource_key:=demand->>'resourceId';
    if nullif(resource_key,'') is null or resource_key=any(seen)
     or jsonb_typeof(demand->'quantity') is distinct from 'number' or (demand->>'quantity')!~'^[0-9]+$'
     or (demand->>'quantity')::numeric not between 1 and 1000 or coalesce(demand->>'occupancy','') not in ('phase','booking') then
     raise exception using errcode='PT422',message='BOOKING_INVALID_RESOURCES';end if;
    seen:=array_append(seen,resource_key);
    resources:=resources||jsonb_build_array(jsonb_build_object('resourceId',resource_key,'quantity',(demand->>'quantity')::integer,
     'startsAt',case when demand->>'occupancy'='booking' then p_start else a end,
     'endsAt',case when demand->>'occupancy'='booking' then (result->>'endsAt')::timestamptz else z end));
   end loop;
  end loop;
  -- A booking-wide requirement repeated on multiple phases consumes max(q),
  -- never one extra chair per phase. Distinct simultaneous requirements add.
  select coalesce(jsonb_agg(x),'[]') into resources from (
   select jsonb_build_object('resourceId',r->>'resourceId','quantity',max((r->>'quantity')::integer),
    'startsAt',(r->>'startsAt')::timestamptz,'endsAt',(r->>'endsAt')::timestamptz) x
   from jsonb_array_elements(resources) r group by r->>'resourceId',(r->>'startsAt')::timestamptz,(r->>'endsAt')::timestamptz) q;
  result:=result||jsonb_build_object('phases',phases,'workIntervals',work,'resourceIntervals',resources,
   'workMinutes',work_minutes,'waitMinutes',wait_minutes,'staffId',work->0->'staffId');
 end if;
 -- Frozen and legacy intervals share exactly the same final checker.
 for iv in select value from jsonb_array_elements(work) loop
  a:=(iv->>'startsAt')::timestamptz;z:=(iv->>'endsAt')::timestamptz;assigned:=(iv->>'staffId')::uuid;
  if not go_booking_timeline_private.in_shift(p_business,null,(iv->>'serviceId')::uuid,a,z,true) then
   raise exception using errcode='PT422',message='BOOKING_OUTSIDE_AVAILABILITY';end if;
  if not go_booking_timeline_private.work_free(p_business,assigned,a,z,p_exclude) then
   raise exception using errcode='23P01',message='BOOKING_CONFLICT';end if;
  if assigned is not null then
   select * into professional from public.staff s where s.id=assigned and s.business_id=p_business and s.active
    and coalesce(s.ui_metadata->>'archived','false')<>'true';
   if not found or not go_booking_timeline_private.in_shift(p_business,assigned,(iv->>'serviceId')::uuid,a,z,false)
    or go_booking_timeline_private.blocked(professional.ui_metadata->'bookingBlocks',a,z) then
    raise exception using errcode='PT422',message='BOOKING_STAFF_UNAVAILABLE';end if;
   if professional.ui_metadata ? 'serviceIds' and (jsonb_typeof(professional.ui_metadata->'serviceIds')<>'array'
    or (jsonb_array_length(professional.ui_metadata->'serviceIds')>0 and not(professional.ui_metadata->'serviceIds'
    @> jsonb_build_array(iv->>'serviceId')))) then raise exception using errcode='PT422',message='BOOKING_STAFF_UNAVAILABLE';end if;
  end if;
 end loop;
 for iv in select value from jsonb_array_elements(coalesce(result->'resourceIntervals','[]')) loop
  resource_key:=iv->>'resourceId';capacity:=null;
  if exists(select 1 from public.bookings b where b.business_id=p_business and b.id is distinct from p_exclude
   and b.status in ('PENDING','CONFIRMED') and not coalesce((b.timing_snapshot->>'resourcesConfigured')::boolean,false)
   and b.starts_at<(iv->>'endsAt')::timestamptz and b.ends_at>(iv->>'startsAt')::timestamptz) then
   raise exception using errcode='23P01',message='BOOKING_RESOURCE_CONFLICT';end if;
  if jsonb_typeof(business.ui_metadata->'bookingResources') is distinct from 'array' then
   raise exception using errcode='PT422',message='BOOKING_RESOURCES_NOT_CONFIGURED';end if;
  select value into resource from jsonb_array_elements(business.ui_metadata->'bookingResources') where value->>'id'=resource_key;
  if not found or coalesce(resource->>'active','true')<>'true' or jsonb_typeof(resource->'capacity') is distinct from 'number'
   or (resource->>'capacity')!~'^[0-9]+$'
   or (resource->>'capacity')::numeric not between 1 and 1000 then
   raise exception using errcode='PT422',message='BOOKING_RESOURCE_UNAVAILABLE';end if;
  if (select count(*) from jsonb_array_elements(business.ui_metadata->'bookingResources') r where r->>'id'=resource_key)<>1 then
   raise exception using errcode='PT422',message='BOOKING_INVALID_RESOURCES';end if;
  capacity:=(resource->>'capacity')::integer;a:=(iv->>'startsAt')::timestamptz;z:=(iv->>'endsAt')::timestamptz;
  -- Demand changes only at an interval boundary, not at every elapsed minute.
  -- Test the initial occupation and every start/end event inside [a,z).
  for tick in select distinct boundary from (
   select a boundary
   union all
   select edge.boundary from public.bookings b
    cross join lateral jsonb_array_elements(coalesce(b.timing_snapshot->'resourceIntervals','[]')) r
    cross join lateral (values((r->>'startsAt')::timestamptz),((r->>'endsAt')::timestamptz)) edge(boundary)
    where b.business_id=p_business and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED')
    and r->>'resourceId'=resource_key and edge.boundary>a and edge.boundary<z
   union all
   select edge.boundary from jsonb_array_elements(result->'resourceIntervals') r
    cross join lateral (values((r->>'startsAt')::timestamptz),((r->>'endsAt')::timestamptz)) edge(boundary)
    where r->>'resourceId'=resource_key and edge.boundary>a and edge.boundary<z
  ) boundaries loop
   select coalesce(sum((r->>'quantity')::numeric),0) into used from public.bookings b
    cross join lateral jsonb_array_elements(coalesce(b.timing_snapshot->'resourceIntervals','[]')) r
    where b.business_id=p_business and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED')
    and r->>'resourceId'=resource_key and (r->>'startsAt')::timestamptz<=tick and (r->>'endsAt')::timestamptz>tick;
   select used+coalesce(sum((r->>'quantity')::numeric),0) into used from jsonb_array_elements(result->'resourceIntervals') r
    where r->>'resourceId'=resource_key and (r->>'startsAt')::timestamptz<=tick and (r->>'endsAt')::timestamptz>tick;
   if used>capacity then raise exception using errcode='23P01',message='BOOKING_RESOURCE_CONFLICT';end if;
  end loop;
 end loop;
 return result;
end; $function$;


CREATE OR REPLACE FUNCTION go_booking_timeline_private.availability(p_business_id uuid, p_service_ids uuid[], p_from timestamp with time zone, p_to timestamp with time zone, p_staff_id uuid, p_step_minutes integer, p_date_iso date, p_days integer, p_dates_only boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare zone text;tick timestamptz;stop_at timestamptz;result jsonb;slots jsonb:='[]';dates jsonb:='[]';day text;last_day text;truncated boolean:=false;
 previous_valid boolean:=false;current_valid boolean;
 company_windows tstzmultirange;first_timing jsonb;first_phase jsonb;initial_work boolean:=false;initial_staff uuid;initial_free boolean;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='AUTHENTICATION_REQUIRED';end if;
 select timezone into zone from public.businesses where id=p_business_id and verified and booking_enabled;
 if not found then raise exception using errcode='PT422',message='BOOKING_BUSINESS_UNAVAILABLE';end if;
 if p_step_minutes is null or p_step_minutes not between 1 and 60 or p_days is null or p_days not between 1 and 31 then
  raise exception using errcode='22023',message='BOOKING_INVALID_RANGE';end if;
 tick:=coalesce(p_from,p_date_iso::timestamp at time zone zone);
 stop_at:=coalesce(p_to,(p_date_iso+p_days)::timestamp at time zone zone);
 if tick is null or stop_at is null or not isfinite(tick) or not isfinite(stop_at) or stop_at<=tick or stop_at-tick>interval '32 days'
  or date_trunc('minute',tick)<>tick or date_trunc('minute',stop_at)<>stop_at then
  raise exception using errcode='22023',message='BOOKING_INVALID_RANGE';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business_id::text,0));
 company_windows:=go_booking_timeline_private.shift_windows(p_business_id,null,null,tick,stop_at);
 select s.ui_metadata->'timing' into first_timing from public.services s where s.business_id=p_business_id and s.id=p_service_ids[1];
 initial_staff:=p_staff_id;
 if first_timing is null or (first_timing->>'mode'='simple' and not(first_timing ? 'phases')) then
  initial_work:=true;
 elsif jsonb_typeof(first_timing->'phases')='array' then
  first_phase:=first_timing->'phases'->0;
  if first_phase->>'kind'='work' and jsonb_typeof(first_phase->'durationMinutes')='number'
   and (first_phase->>'durationMinutes')~'^[0-9]+$' then
   initial_work:=(first_phase->>'durationMinutes')::numeric between 1 and 1440;
   begin initial_staff:=coalesce(nullif(first_phase->>'staffId','')::uuid,p_staff_id);
   exception when invalid_text_representation then initial_work:=false;end;
  end if;
 end if;
 while tick<stop_at loop
  current_valid:=false;
  day:=to_char(tick at time zone zone,'YYYY-MM-DD');
  initial_free:=true;
  if tick>now() and company_windows @> tstzrange(tick,tick+interval '1 minute','[)') then
   -- Necessary-condition pruning only. The complete canonical plan still
   -- validates every offered candidate. Initial waits bypass this probe.
   if initial_work then
    if initial_staff is not null then
     initial_free:=go_booking_timeline_private.work_free(p_business_id,initial_staff,tick,tick+interval '1 minute',null);
    else
     select exists(select 1 from public.staff s where s.business_id=p_business_id and s.active
      and coalesce(s.ui_metadata->>'archived','false')<>'true'
      and go_booking_timeline_private.work_free(p_business_id,s.id,tick,tick+interval '1 minute',null))
      or (not exists(select 1 from public.staff s where s.business_id=p_business_id and s.active)
       and go_booking_timeline_private.work_free(p_business_id,null,tick,tick+interval '1 minute',null)) into initial_free;
    end if;
   end if;
   if initial_free then
   begin
    result:=go_booking_timeline_private.plan(p_business_id,p_service_ids,tick,p_staff_id);
    -- Range bounds possible STARTS; a customer visit may end after midnight or
    -- after the requested start-range. The engine validates its complete span.
    if result is not null then
     current_valid:=true;
     if last_day is distinct from day then dates:=dates||jsonb_build_array(day);last_day:=day;end if;
     if not previous_valid or p_step_minutes=1 or extract(minute from tick at time zone zone)::integer%p_step_minutes=0 then
      slots:=slots||jsonb_build_array(result);
     end if;
     if jsonb_array_length(slots)>=5000 then truncated:=true;tick:=tick+interval '1 minute';exit;end if;
     if p_dates_only then tick:=((tick at time zone zone)::date+1)::timestamp at time zone zone;continue;end if;
    end if;
   exception when exclusion_violation then null;
    when sqlstate 'PT422' then
     if sqlerrm not in ('BOOKING_OUTSIDE_AVAILABILITY','BOOKING_STAFF_UNAVAILABLE','BOOKING_RESOURCE_UNAVAILABLE') then raise;end if;
   end;
   end if;
  end if;
  previous_valid:=current_valid;
  tick:=tick+interval '1 minute';
 end loop;
 return jsonb_build_object('version',1,'timezone',zone,'slots',slots,'availableDates',dates,'truncated',truncated,
  'nextFrom',case when truncated then tick else null end);
end; $function$;


CREATE OR REPLACE FUNCTION go_booking_timeline_private.lock_configuration()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare business uuid;resource_key text;resource_before jsonb;resource_after jsonb;
begin
 if tg_table_name='businesses' then business:=coalesce(new.id,old.id);
 else business:=coalesce(new.business_id,old.business_id);end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||business::text,0));
 if tg_table_name='businesses' and tg_op='UPDATE' and (new.ui_metadata->'bookingResources') is distinct from(old.ui_metadata->'bookingResources') then
  for resource_key in select distinct r->>'resourceId' from public.bookings b
   cross join lateral jsonb_array_elements(coalesce(b.timing_snapshot->'resourceIntervals','[]')) r
   where b.business_id=business and b.status in ('PENDING','CONFIRMED') and (r->>'endsAt')::timestamptz>now()
  loop
   if jsonb_typeof(new.ui_metadata->'bookingResources') is distinct from 'array' then
    raise exception using errcode='PT409',message='BOOKING_RESOURCE_IN_USE';end if;
   select value into resource_before from jsonb_array_elements(old.ui_metadata->'bookingResources') where value->>'id'=resource_key;
   select value into resource_after from jsonb_array_elements(new.ui_metadata->'bookingResources') where value->>'id'=resource_key;
   if not found or coalesce(resource_after->>'active','true')<>'true'
    or jsonb_typeof(resource_after->'capacity') is distinct from 'number' or (resource_after->>'capacity')!~'^[0-9]+$'
    or (resource_after->>'capacity')::numeric<coalesce((resource_before->>'capacity')::numeric,1)
    or (select count(*) from jsonb_array_elements(new.ui_metadata->'bookingResources') r where r->>'id'=resource_key)<>1 then
    raise exception using errcode='PT409',message='BOOKING_RESOURCE_IN_USE';end if;
  end loop;
 end if;
 if tg_op='DELETE' then return old;else return new;end if;
end; $function$;

DROP FUNCTION public.go_booking_professional_capacity(uuid,uuid,date);
DROP FUNCTION public.go_booking_phase_policy_version();
DROP FUNCTION public.go_booking_gap_policy_version();
DROP FUNCTION public.go_booking_day_analysis(uuid,date);
DROP FUNCTION go_booking_timeline_private.professional_capacity(uuid,uuid,date);
DROP FUNCTION go_booking_timeline_private.day_analysis(uuid,date);
DROP FUNCTION go_booking_timeline_private.gap_admission(uuid,timestamptz,jsonb,uuid);
DROP FUNCTION go_booking_timeline_private.gap_start_possible(jsonb,timestamptz,integer);
DROP FUNCTION go_booking_timeline_private.gap_start_windows(uuid,uuid,timestamptz,timestamptz);
DROP FUNCTION go_booking_timeline_private.occupied(uuid,uuid,timestamptz,timestamptz,uuid,boolean);
DROP FUNCTION go_booking_timeline_private.available_segments(uuid,uuid,timestamptz,timestamptz);
DROP FUNCTION go_booking_timeline_private.validate_gap_policy(jsonb);
DROP FUNCTION go_booking_timeline_private.minimum_service(uuid,uuid);
DROP FUNCTION go_booking_timeline_private.valid_ordinary_remainders(tstzmultirange,tstzmultirange,integer);
DROP FUNCTION go_booking_timeline_private.valid_gap(numeric,integer);
DROP FUNCTION go_booking_timeline_private.released_waits(uuid,uuid,timestamptz,timestamptz,uuid);
DROP FUNCTION go_booking_timeline_private.snapshot_waits(jsonb,uuid);
DROP FUNCTION go_booking_timeline_private.effective_timing(jsonb,uuid,integer);
DROP FUNCTION go_booking_timeline_private.validate_service_timing(uuid,jsonb,integer,boolean);
NOTIFY pgrst, 'reload schema';
COMMIT;
