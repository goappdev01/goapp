-- REVIEW ONLY: atomic upgrade of an EXISTING booking_timeline_v1 installation.
-- Generated from canonical source; no booking rows, prices or historical snapshots are rewritten.
-- REVIEW DRAFT. Apply only together with the matching canonical timeline functions.
-- No historical booking is rewritten. Uses existing staff metadata and snapshots.
begin;
-- Production preflight for Supabase project xiyxziyjpgnqfecbhmqn.
-- Execute only through the connector targeted to that project after explicit authorization.
DO $guard$
DECLARE mismatches integer;
BEGIN
  IF current_database() <> 'goapp_phase_prod_guard_20261115' OR current_user <> 'postgres'
     OR current_setting('server_version_num')::integer < 170000 THEN
    RAISE EXCEPTION 'BOOKING_PHASE_WRONG_DATABASE_OR_ROLE';
  END IF;
  IF (SELECT pg_get_userbyid(nspowner) FROM pg_namespace
      WHERE nspname = 'go_booking_timeline_private') IS DISTINCT FROM 'postgres' THEN
    RAISE EXCEPTION 'BOOKING_PHASE_SCHEMA_OWNER_CHANGED';
  END IF;
  SELECT count(*) INTO mismatches
  FROM (VALUES
    ('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)', '3b92ab7cdae2a8873e687119ebbec454', '{postgres=X/postgres,authenticated=X/postgres}', true),
    ('go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean)', 'c5cfb2be9b6b4ff86ac87e44d02599d9', '{postgres=X/postgres,authenticated=X/postgres}', true),
    ('go_booking_timeline_private.shift(jsonb,timestamptz)', 'df36f60a9e3747aaaf057cf2659c714d', '{postgres=X/postgres}', false),
    ('go_booking_timeline_private.lock_configuration()', '9c0c3f90af4cadd9ee05d5c12a12459e', '{postgres=X/postgres}', true)
  ) AS expected(signature, definition_md5, acl, definer)
  LEFT JOIN pg_proc p ON p.oid = to_regprocedure(expected.signature)
  WHERE p.oid IS NULL OR md5(pg_get_functiondef(p.oid)) IS DISTINCT FROM expected.definition_md5
    OR pg_get_userbyid(p.proowner) IS DISTINCT FROM 'postgres'
    OR p.proacl::text IS DISTINCT FROM expected.acl
    OR p.prosecdef IS DISTINCT FROM expected.definer;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_BASELINE_FUNCTIONS_CHANGED'; END IF;
  SELECT count(*) INTO mismatches
  FROM (VALUES
    ('availability', 'a34bff65133a62c40d14efb74bac30e8'),
    ('bookings', '074598dca570d86afe096a661cdef0b0'),
    ('businesses', 'f736c82e15646e6ee9021fc2d087b9c7'),
    ('services', '4fb3eab8a04d9d120f321100d276c8c8'),
    ('staff', '4b6d0c664a2bfaae7cc4692f9dd763ff')
  ) AS expected(table_name, columns_md5)
  LEFT JOIN (
    SELECT c.relname AS table_name,
      md5(string_agg(a.attname || ':' || format_type(a.atttypid,a.atttypmod) || ':' ||
        a.attnotnull::text || ':' || coalesce(pg_get_expr(ad.adbin,ad.adrelid),''), ',' ORDER BY a.attnum)) AS columns_md5
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
    LEFT JOIN pg_attrdef ad ON ad.adrelid = c.oid AND ad.adnum = a.attnum
    WHERE n.nspname = 'public' AND c.relname IN ('availability','bookings','businesses','services','staff')
    GROUP BY c.relname
  ) actual USING (table_name)
  WHERE actual.columns_md5 IS DISTINCT FROM expected.columns_md5;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_TABLE_LAYOUT_CHANGED'; END IF;
  SELECT count(*) INTO mismatches
  FROM (VALUES
    ('availability', '86557485a034c3f2e25a50955c27932a'),
    ('businesses', '245f19450a4011e68e506baf90436ad7'),
    ('services', '44a69d85ef3247d6257a6ac23c046601'),
    ('staff', '8040a198fd6972e3041a5f9b68b634a0')
  ) AS expected(table_name, trigger_md5)
  LEFT JOIN (
    SELECT c.relname AS table_name, md5(pg_get_triggerdef(t.oid)) AS trigger_md5
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE t.tgfoid = 'go_booking_timeline_private.lock_configuration()'::regprocedure
      AND NOT t.tgisinternal AND t.tgname = 'a_go_timeline_config'
  ) actual USING (table_name)
  WHERE actual.trigger_md5 IS DISTINCT FROM expected.trigger_md5;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_TRIGGER_LAYOUT_CHANGED'; END IF;
  SELECT count(*) INTO mismatches FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE (n.nspname = 'public' AND p.proname IN
      ('go_booking_professional_capacity','go_booking_phase_policy_version',
       'go_booking_gap_policy_version','go_booking_day_analysis'))
     OR (n.nspname = 'go_booking_timeline_private' AND p.proname IN
      ('validate_service_timing','effective_timing','snapshot_waits','released_waits',
       'valid_ordinary_remainders','professional_capacity','valid_gap','minimum_service',
       'validate_gap_policy','available_segments','occupied','gap_start_windows',
       'gap_start_possible','gap_admission','day_analysis'));
  IF mismatches <> 0 THEN RAISE EXCEPTION 'BOOKING_PHASE_NEW_FUNCTION_COLLISION'; END IF;
END
$guard$;


-- REVIEW DRAFT: install atomically with the matching canonical timeline/gap functions.
-- No historical booking or payment is rewritten.

create or replace function go_booking_timeline_private.validate_service_timing(p_business uuid,p_timing jsonb,p_minutes integer,p_overrides boolean default true)
returns void language plpgsql stable set search_path='' as $$
declare phase jsonb;entry record;ids text[]:='{}';total integer:=0;occupied boolean:=false;
begin
 if p_timing is null then return;end if;
 if jsonb_typeof(p_timing)<>'object' or p_timing->>'version' is distinct from '1' or coalesce(p_timing->>'mode','') not in ('simple','phases')
  or jsonb_typeof(p_timing->'resourcesConfigured') is distinct from 'boolean' then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
 if p_timing->>'mode'='phases' and p_timing->>'resourcesConfigured'<>'true' then raise exception using errcode='PT422',message='BOOKING_RESOURCE_CONFIGURATION_REQUIRED';end if;
 if p_timing ? 'phases' then
  if jsonb_typeof(p_timing->'phases')<>'array' or jsonb_array_length(p_timing->'phases') not between 1 and 32 then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
  for phase in select value from jsonb_array_elements(p_timing->'phases') loop
   if nullif(phase->>'id','') is null or phase->>'id'=any(ids) or length(phase->>'id')>128
    or coalesce(phase->>'kind','') not in ('work','wait') or jsonb_typeof(phase->'durationMinutes') is distinct from 'number'
    or (phase->>'durationMinutes')!~'^[0-9]+$' or (phase->>'durationMinutes')::numeric not between 1 and 1440
    or phase ? 'name' and jsonb_typeof(phase->'name') is distinct from 'string'
    or length(coalesce(phase->>'name',''))>120
    or phase ? 'releaseProfessional' and jsonb_typeof(phase->'releaseProfessional') is distinct from 'boolean'
    or phase->>'kind'='work' and phase->>'releaseProfessional'='true'
    or jsonb_typeof(phase->'resources') is distinct from 'array' then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
   if phase->>'kind'='work' or phase->>'releaseProfessional' is distinct from 'true' then occupied:=true;end if;
   ids:=array_append(ids,phase->>'id');total:=total+(phase->>'durationMinutes')::integer;
  end loop;
  if not occupied or total<>p_minutes or total>1440 or p_timing->>'mode'='simple' and (jsonb_array_length(p_timing->'phases')<>1 or p_timing->'phases'->0->>'kind'<>'work') then
   raise exception using errcode='PT422',message='BOOKING_TIMING_TOTAL_MISMATCH';end if;
 elsif p_timing->>'mode'<>'simple' then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
 if p_timing ? 'professionalTimings' then
  if not p_overrides or jsonb_typeof(p_timing->'professionalTimings')<>'object' or (select count(*) from jsonb_object_keys(p_timing->'professionalTimings'))>100 then
   raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end if;
  for entry in select * from jsonb_each(p_timing->'professionalTimings') loop
   if entry.key!~'^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' or not exists(select 1 from public.staff s where s.id=entry.key::uuid and s.business_id=p_business)
    or jsonb_typeof(entry.value->'durationMinutes') is distinct from 'number' or (entry.value->>'durationMinutes')!~'^[0-9]+$'
    or (entry.value->>'durationMinutes')::numeric not between 1 and 1440 then raise exception using errcode='PT422',message='BOOKING_INVALID_PROFESSIONAL_TIMING';end if;
   perform go_booking_timeline_private.validate_service_timing(p_business,entry.value,(entry.value->>'durationMinutes')::integer,false);
  end loop;
 end if;
end; $$;

create or replace function go_booking_timeline_private.effective_timing(p_timing jsonb,p_staff uuid,p_minutes integer)
returns jsonb language sql immutable set search_path='' as $$
 select coalesce(p_timing->'professionalTimings'->(p_staff::text),p_timing,jsonb_build_object('version',1,'mode','simple','resourcesConfigured',false))
  ||jsonb_build_object('durationMinutes',coalesce((p_timing->'professionalTimings'->(p_staff::text)->>'durationMinutes')::integer,p_minutes));
$$;

-- A historical snapshot is immutable. Before explicit release flags existed,
-- wait phases were deliberately free. Infer only from its server-owned receipt.
create or replace function go_booking_timeline_private.snapshot_waits(p_snapshot jsonb,p_staff uuid default null)
returns jsonb language plpgsql immutable set search_path='' as $$
declare phase jsonb;worker uuid;rows jsonb:='[]';
begin
 if p_snapshot->>'phasePolicyVersion'='1' then return coalesce(p_snapshot->'releasedWaitIntervals','[]');end if;
 for phase in select value from jsonb_array_elements(coalesce(p_snapshot->'phases','[]')) where value->>'kind'='wait' loop
  select (w->>'staffId')::uuid into worker from jsonb_array_elements(p_snapshot->'workIntervals') w
   where (w->>'endsAt')::timestamptz<=(phase->>'startsAt')::timestamptz order by (w->>'endsAt')::timestamptz desc limit 1;
  worker:=coalesce(worker,p_staff,(p_snapshot->>'staffId')::uuid);
  if not exists(select 1 from jsonb_array_elements(p_snapshot->'workIntervals') w
   where (w->>'staffId')::uuid is not distinct from worker and (w->>'startsAt')::timestamptz<(phase->>'endsAt')::timestamptz and (w->>'endsAt')::timestamptz>(phase->>'startsAt')::timestamptz) then
   rows:=rows||jsonb_build_array(jsonb_build_object('startsAt',phase->'startsAt','endsAt',phase->'endsAt','staffId',worker,'serviceId',phase->'serviceId','phaseId',phase->'id','historical',true));
  end if;
 end loop;
 return rows;
end; $$;

create or replace function go_booking_timeline_private.released_waits(p_business uuid,p_staff uuid,p_from timestamptz,p_to timestamptz,p_exclude uuid default null)
returns tstzmultirange language sql stable set search_path='' as $$
 select coalesce(range_agg(tstzrange((w->>'startsAt')::timestamptz,(w->>'endsAt')::timestamptz,'[)')),'{}'::tstzmultirange)
 from public.bookings b cross join lateral jsonb_array_elements(go_booking_timeline_private.snapshot_waits(b.timing_snapshot,b.staff_id)) w
 where b.business_id=p_business and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED')
  and b.starts_at<p_to and b.ends_at>p_from and (w->>'staffId')::uuid is not distinct from p_staff
  and (w->>'startsAt')::timestamptz<p_to and (w->>'endsAt')::timestamptz>p_from;
$$;

-- One modulo policy. Only the proven wait-origin portions are subtracted.
create or replace function go_booking_timeline_private.valid_ordinary_remainders(p_gaps tstzmultirange,p_released tstzmultirange,p_minimum integer)
returns boolean language plpgsql immutable set search_path='' as $$
begin
 return (select coalesce(bool_and(go_booking_timeline_private.valid_gap(extract(epoch from(upper(r)-lower(r)))/60,p_minimum)),true)
 from unnest(p_gaps-p_released) r);
end; $$;

-- Actual remaining professional capacity for Calendar. A freed professional
-- is not a promise that every service's physical resources are available.
create or replace function go_booking_timeline_private.professional_capacity(p_business uuid,p_staff uuid,p_date date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare zone text;a timestamptz;z timestamptz;available tstzmultirange;busy tstzmultirange;r tstzrange;w jsonb;b record;rows jsonb:='[]';
begin
 if auth.uid() is null then raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business::text,0));
 -- Recheck ownership after waiting for concurrent company/configuration writes.
 select timezone into zone from public.businesses where id=p_business and verified and owner_id=auth.uid();
 if auth.uid() is null or not found or not exists(select 1 from public.staff s where s.id=p_staff and s.business_id=p_business and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true') then
  raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 if p_date is null then raise exception using errcode='PT422',message='BOOKING_INVALID_RANGE';end if;
 a:=p_date::timestamp at time zone zone;z:=(p_date+1)::timestamp at time zone zone;
 available:=go_booking_timeline_private.available_segments(p_business,p_staff,a,z)*tstzmultirange(tstzrange(a,z,'[)'));
 busy:=go_booking_timeline_private.occupied(p_business,p_staff,a,z);
 for b in select id,timing_snapshot,staff_id from public.bookings where business_id=p_business and status in ('PENDING','CONFIRMED') and starts_at<z and ends_at>a loop
  for w in select value from jsonb_array_elements(go_booking_timeline_private.snapshot_waits(b.timing_snapshot,b.staff_id)) where (value->>'staffId')::uuid=p_staff loop
   for r in select unnest((tstzmultirange(tstzrange((w->>'startsAt')::timestamptz,(w->>'endsAt')::timestamptz,'[)'))*available)-busy) loop
    rows:=rows||jsonb_build_array(jsonb_build_object('bookingId',b.id,'phaseId',w->'phaseId','startsAt',lower(r),'endsAt',upper(r),'staffId',p_staff));
   end loop;
  end loop;
 end loop;
 return jsonb_build_object('version',1,'phasePolicyVersion',1,'timezone',zone,'dateISO',p_date,'releasedCapacity',rows,'resourceValidationRequired',true);
end; $$;
create or replace function public.go_booking_professional_capacity(p_business_id uuid,p_staff_id uuid,p_date_iso date)
returns jsonb language sql security invoker set search_path='' as $$
 select go_booking_timeline_private.professional_capacity(p_business_id,p_staff_id,p_date_iso);
$$;
create or replace function public.go_booking_phase_policy_version()
returns integer language sql stable security invoker set search_path='' as $$
 select case when position('''phasePolicyVersion'',1' in pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)')))>0
 and position('valid_ordinary_remainders' in pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure('go_booking_timeline_private.gap_admission(uuid,timestamptz,jsonb,uuid)')))>0 then 1 else 0 end;
$$;
revoke all on function go_booking_timeline_private.validate_service_timing(uuid,jsonb,integer,boolean),go_booking_timeline_private.effective_timing(jsonb,uuid,integer),
 go_booking_timeline_private.snapshot_waits(jsonb,uuid),go_booking_timeline_private.released_waits(uuid,uuid,timestamptz,timestamptz,uuid),
 go_booking_timeline_private.valid_ordinary_remainders(tstzmultirange,tstzmultirange,integer),go_booking_timeline_private.professional_capacity(uuid,uuid,date)
 from public,anon,authenticated;
revoke all on function public.go_booking_professional_capacity(uuid,uuid,date),public.go_booking_phase_policy_version() from public,anon,authenticated;
grant execute on function public.go_booking_professional_capacity(uuid,uuid,date),public.go_booking_phase_policy_version(),go_booking_timeline_private.professional_capacity(uuid,uuid,date) to authenticated;

create or replace function go_booking_timeline_private.shift(p_plan jsonb,p_start timestamptz)
returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb:=p_plan; key text; rows jsonb; item jsonb; delta interval;
begin
 delta:=p_start-(p_plan->>'startsAt')::timestamptz;
 foreach key in array array['phases','workIntervals','resourceIntervals','releasedWaitIntervals'] loop
  rows:='[]';
  for item in select value from jsonb_array_elements(coalesce(p_plan->key,'[]')) loop
   rows:=rows||jsonb_build_array(item||jsonb_build_object(
    'startsAt',(item->>'startsAt')::timestamptz+delta,'endsAt',(item->>'endsAt')::timestamptz+delta));
  end loop;
  result:=jsonb_set(result,array[key],rows);
 end loop;
 return result||jsonb_build_object('startsAt',p_start,'endsAt',(p_plan->>'endsAt')::timestamptz+delta);
end; $$;


create or replace function go_booking_timeline_private.valid_gap(p_minutes numeric,p_minimum integer)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_minimum>0 and p_minutes>=0 and mod(p_minutes,nullif(p_minimum,0))=0,false);
$$;

create or replace function go_booking_timeline_private.minimum_service(p_business uuid,p_staff uuid)
returns integer language sql stable set search_path='' as $$
 select min((go_booking_timeline_private.effective_timing(s.ui_metadata->'timing',p_staff,s.duration_minutes)->>'durationMinutes')::integer) from public.services s
 where s.business_id=p_business and s.active and s.duration_minutes>0
 and coalesce(s.ui_metadata->>'archived','false')<>'true'
 and coalesce(s.ui_metadata->>'visible','true')<>'false'
 and coalesce(s.ui_metadata->>'reservable','true')<>'false'
 and coalesce(s.ui_metadata->>'catalogKind','service')<>'product'
 and (p_staff is null or exists(select 1 from public.staff p where p.id=p_staff and p.business_id=p_business and p.active
   and coalesce(p.ui_metadata->>'archived','false')<>'true'
   and jsonb_typeof(p.ui_metadata->'serviceIds')='array'
   and p.ui_metadata->'serviceIds' @> jsonb_build_array(s.id::text)));
$$;

create or replace function go_booking_timeline_private.validate_gap_policy(p_policy jsonb)
returns jsonb language plpgsql immutable set search_path='' as $$
begin
 if p_policy is null then return jsonb_build_object('allowLastMinuteGaps',false,'lastMinuteMinutes',1440);end if;
 if jsonb_typeof(p_policy)<>'object' or jsonb_typeof(p_policy->'allowLastMinuteGaps') is distinct from 'boolean'
 or jsonb_typeof(p_policy->'lastMinuteMinutes') is distinct from 'number'
 or (p_policy->>'lastMinuteMinutes')!~'^[0-9]+$'
 or (p_policy->>'lastMinuteMinutes')::numeric not between 1 and 525600 then
  raise exception using errcode='PT422',message='BOOKING_INVALID_GAP_POLICY';end if;
 return p_policy;
end; $$;

-- Subtract closed ranges before considering any booking residual. Real gaps
-- remain disjoint, including split shifts, absences and overnight/DST windows.
create or replace function go_booking_timeline_private.available_segments(p_business uuid,p_staff uuid,p_from timestamptz,p_to timestamptz)
returns tstzmultirange language plpgsql stable set search_path='' as $$
declare windows tstzmultirange;blocks jsonb;closed tstzmultirange;has_staff boolean;
begin
 windows:=go_booking_timeline_private.shift_windows(p_business,null,null,p_from,p_to);
 if p_staff is not null then
  select exists(select 1 from public.availability a where a.business_id=p_business and a.staff_id=p_staff
    and a.active and coalesce(a.ui_metadata->>'archived','false')<>'true') into has_staff;
  if has_staff then windows:=windows*go_booking_timeline_private.shift_windows(p_business,p_staff,null,p_from,p_to);end if;
 end if;
 select coalesce(b.ui_metadata->'bookingBlocks','[]')||coalesce(s.ui_metadata->'bookingBlocks','[]') into blocks
 from public.businesses b left join public.staff s on s.business_id=b.id and s.id=p_staff where b.id=p_business;
 perform go_booking_timeline_private.blocked(blocks,p_from,p_to);
 select coalesce(range_agg(tstzrange((b->>'startsAt')::timestamptz,(b->>'endsAt')::timestamptz,'[)')),'{}'::tstzmultirange)
 into closed from jsonb_array_elements(blocks) b;
 return windows-closed;
end; $$;

-- Sole projection of persisted professional occupation for both placement and
-- day analysis. Legacy appointments occupy their committed full duration.
create or replace function go_booking_timeline_private.occupied(p_business uuid,p_staff uuid,p_from timestamptz,p_to timestamptz,p_exclude uuid default null,p_analysis boolean default false)
returns tstzmultirange language sql stable set search_path='' as $$
 select coalesce(range_agg(tstzrange((w->>'startsAt')::timestamptz,(w->>'endsAt')::timestamptz,'[)')),'{}'::tstzmultirange)
 from public.bookings b cross join lateral jsonb_array_elements(coalesce(b.timing_snapshot,go_booking_timeline_private.legacy(b))->'workIntervals') w
 where b.business_id=p_business and b.id is distinct from p_exclude
 and (b.status in ('PENDING','CONFIRMED') or p_analysis and b.status in ('COMPLETED','NO_SHOW'))
 and b.starts_at<p_to and b.ends_at>p_from
 and (p_staff is null or w->>'staffId' is null or w->>'staffId'=p_staff::text)
 and (w->>'startsAt')::timestamptz<p_to and (w->>'endsAt')::timestamptz>p_from;
$$;

-- Necessary conditions for enumerating starts, cached once per locked availability
-- query. These helpers NEVER admit a booking: every surviving start calls plan.
create or replace function go_booking_timeline_private.gap_start_windows(p_business uuid,p_staff uuid,p_from timestamptz,p_to timestamptz)
returns jsonb language plpgsql stable set search_path='' as $$
declare professional record;minimum integer;policy jsonb;windows tstzmultirange;free tstzmultirange;
 a timestamptz:=p_from-interval '8 days';z timestamptz:=p_to+interval '8 days';r tstzrange;rows jsonb:='[]';released tstzmultirange;
begin
 for professional in select s.id,s.ui_metadata from public.staff s where s.business_id=p_business and s.active
   and coalesce(s.ui_metadata->>'archived','false')<>'true' and (p_staff is null or s.id=p_staff)
   union all select null,'{}'::jsonb where p_staff is null and not exists(select 1 from public.staff s where s.business_id=p_business and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true') loop
  minimum:=go_booking_timeline_private.minimum_service(p_business,professional.id);if minimum is null then continue;end if;
  policy:=go_booking_timeline_private.validate_gap_policy(professional.ui_metadata->'gapPolicy');
  windows:=go_booking_timeline_private.available_segments(p_business,professional.id,a,z);
  free:=windows-go_booking_timeline_private.occupied(p_business,professional.id,a,z);
  released:=go_booking_timeline_private.released_waits(p_business,professional.id,a,z);
  for r in select unnest(free) loop
   if upper(r)<=p_from or lower(r)>=p_to then continue;end if;
   rows:=rows||jsonb_build_array(jsonb_build_object('startsAt',lower(r),'endsAt',upper(r),'minimumMinutes',minimum,'policy',policy,'released',coalesce((select jsonb_agg(jsonb_build_array(lower(x),upper(x))) from unnest(released*tstzmultirange(r)) x),'[]'),
    'leftBounded',lower(r)<>a or not(go_booking_timeline_private.available_segments(p_business,professional.id,a-interval '1 minute',a) @> tstzrange(a-interval '1 minute',a,'[)')),
    'rightBounded',upper(r)<>z or not(go_booking_timeline_private.available_segments(p_business,professional.id,z,z+interval '1 minute') @> tstzrange(z,z+interval '1 minute','[)'))));
  end loop;
 end loop;
 return rows;
end; $$;

create or replace function go_booking_timeline_private.gap_start_possible(p_windows jsonb,p_start timestamptz,p_continuous_minutes integer default null)
returns boolean language plpgsql volatile set search_path='' as $$
declare w jsonb;a timestamptz;z timestamptz;finish timestamptz;policy jsonb;flexible boolean;released tstzmultirange;
begin
 for w in select value from jsonb_array_elements(p_windows) loop
  a:=(w->>'startsAt')::timestamptz;z:=(w->>'endsAt')::timestamptz;
  finish:=p_start+coalesce(p_continuous_minutes,1)*interval '1 minute';
  if p_start<a or finish>z then continue;end if;
  policy:=w->'policy';flexible:=(policy->>'allowLastMinuteGaps')::boolean
   and p_start-clock_timestamp()<=(policy->>'lastMinuteMinutes')::integer*interval '1 minute';
  if flexible then return true;end if;
  select coalesce(range_agg(tstzrange((x->>0)::timestamptz,(x->>1)::timestamptz,'[)')),'{}'::tstzmultirange) into released from jsonb_array_elements(coalesce(w->'released','[]')) x;
  if (w->>'leftBounded')::boolean and not go_booking_timeline_private.valid_ordinary_remainders(tstzmultirange(tstzrange(a,p_start,'[)')),released,(w->>'minimumMinutes')::integer) then continue;end if;
  if p_continuous_minutes is not null and (w->>'rightBounded')::boolean
   and not go_booking_timeline_private.valid_ordinary_remainders(tstzmultirange(tstzrange(finish,z,'[)')),released,(w->>'minimumMinutes')::integer) then continue;end if;
  return true;
 end loop;
 return false;
end; $$;


create or replace function go_booking_timeline_private.gap_admission(p_business uuid,p_start timestamptz,p_plan jsonb,p_exclude uuid default null)
returns jsonb language plpgsql volatile set search_path='' as $$
declare professional record;minimum integer;policy jsonb;windows tstzmultirange;segment tstzrange;
 inserted tstzmultirange;existing tstzmultirange;combined tstzmultirange;gap tstzrange;released tstzmultirange;proposed_waits tstzmultirange;recovered boolean;
 invalid boolean;flexible boolean;minutes numeric;rows jsonb:='[]';at timestamptz:=clock_timestamp();left_neighbor timestamptz;right_neighbor timestamptz;
begin
 if p_start<=at then raise exception using errcode='PT422',message='BOOKING_INVALID_INTERVAL';end if;
 for professional in select distinct (w->>'staffId')::uuid id from jsonb_array_elements(p_plan->'workIntervals') w order by 1 loop
  minimum:=go_booking_timeline_private.minimum_service(p_business,professional.id);
  if minimum is null then raise exception using errcode='PT422',message='BOOKING_NO_ASSIGNED_SERVICES';end if;
  select go_booking_timeline_private.validate_gap_policy(s.ui_metadata->'gapPolicy') into policy
   from public.staff s where s.id=professional.id and s.business_id=p_business;
  policy:=coalesce(policy,jsonb_build_object('allowLastMinuteGaps',false,'lastMinuteMinutes',1440));
  flexible:=(policy->>'allowLastMinuteGaps')::boolean and p_start-at<=((policy->>'lastMinuteMinutes')::integer*interval '1 minute');
  select range_agg(tstzrange((w->>'startsAt')::timestamptz,(w->>'endsAt')::timestamptz,'[)')) into inserted
   from jsonb_array_elements(p_plan->'workIntervals') w where (w->>'staffId')::uuid is not distinct from professional.id;
  -- A date range is NOT a working-day boundary. Include the nearest real work
  -- endpoints on both sides, then let shifts/breaks split the actual segments.
  select max((w->>'endsAt')::timestamptz) filter(where (w->>'endsAt')::timestamptz<=lower(range_merge(inserted))),
    min((w->>'startsAt')::timestamptz) filter(where (w->>'startsAt')::timestamptz>=upper(range_merge(inserted)))
   into left_neighbor,right_neighbor from public.bookings b
   cross join lateral jsonb_array_elements(coalesce(b.timing_snapshot,go_booking_timeline_private.legacy(b))->'workIntervals') w
   where b.business_id=p_business and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED')
     and (professional.id is null or w->>'staffId' is null or w->>'staffId'=professional.id::text);
  windows:=go_booking_timeline_private.available_segments(p_business,professional.id,
    least(lower(range_merge(inserted)),coalesce(left_neighbor,lower(range_merge(inserted))))-interval '8 days',
    greatest(upper(range_merge(inserted)),coalesce(right_neighbor,upper(range_merge(inserted))))+interval '8 days');
  released:=go_booking_timeline_private.released_waits(p_business,professional.id,lower(range_merge(windows)),upper(range_merge(windows)),p_exclude);
  select coalesce(range_agg(tstzrange((w->>'startsAt')::timestamptz,(w->>'endsAt')::timestamptz,'[)')),'{}'::tstzmultirange) into proposed_waits from jsonb_array_elements(go_booking_timeline_private.snapshot_waits(p_plan,(p_plan->>'staffId')::uuid)) w where (w->>'staffId')::uuid is not distinct from professional.id;
  recovered:=inserted&&released;released:=released+proposed_waits;
  invalid:=false;
  for segment in select unnest(windows) loop
   if not inserted&&tstzmultirange(segment) then continue;end if;
   existing:=go_booking_timeline_private.occupied(p_business,professional.id,lower(segment),upper(segment),p_exclude)*tstzmultirange(segment);
   combined:=existing+(inserted*tstzmultirange(segment));
   for gap in select unnest(tstzmultirange(segment)-combined) loop
    -- Check residuals up to REAL opening/closing/break boundaries as well.
    -- Never invent padding or treat a finite query horizon as a real closure.
    if lower(gap)=lower(segment) and go_booking_timeline_private.available_segments(p_business,professional.id,lower(gap)-interval '1 minute',lower(gap))
      @> tstzrange(lower(gap)-interval '1 minute',lower(gap),'[)') then continue;end if;
    if upper(gap)=upper(segment) and go_booking_timeline_private.available_segments(p_business,professional.id,upper(gap),upper(gap)+interval '1 minute')
      @> tstzrange(upper(gap),upper(gap)+interval '1 minute','[)') then continue;end if;
    -- Ignore old gaps untouched by this placement, even when incompatible.
    if not exists(select 1 from unnest(inserted) n where upper(n)=lower(gap) or lower(n)=upper(gap)) then continue;end if;
    minutes:=extract(epoch from(upper(gap)-lower(gap)))/60;
    if not go_booking_timeline_private.valid_ordinary_remainders(tstzmultirange(gap),released,minimum) then invalid:=true;end if;
   end loop;
  end loop;
  if invalid and not flexible then raise exception using errcode='PT422',message='BOOKING_GAP_NOT_MULTIPLE';end if;
  rows:=rows||jsonb_build_array(jsonb_build_object('staffId',professional.id,'minimumMinutes',minimum,
    'exceptionUsed',invalid,'releasedWaitUsed',recovered,'lastMinuteMinutes',(policy->>'lastMinuteMinutes')::integer,
    'authorizedBy',policy->'authorizedBy','authorizedAt',policy->'authorizedAt'));
 end loop;
 if jsonb_array_length(rows)=0 then raise exception using errcode='PT422',message='BOOKING_NO_ASSIGNED_SERVICES';end if;
 return jsonb_build_object('version',1,'professionals',rows);
end; $$;

create or replace function go_booking_timeline_private.day_analysis(p_business uuid,p_date date)
returns jsonb language plpgsql security definer set search_path='' as $$
declare company public.businesses;professional record;windows tstzmultirange;busy tstzmultirange;free tstzmultirange;
 bounds tstzrange;minimum integer;gap tstzrange;gaps jsonb;rows jsonb:='[]';ordinary integer;exceptional integer;legacy integer;
 available numeric;occupied numeric;last_end timestamptz;finished boolean:=true;zone text;a timestamptz;z timestamptz;
begin
 select * into company from public.businesses where id=p_business and verified and owner_id=auth.uid();
 if auth.uid() is null or not found then raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 zone:=company.timezone;a:=p_date::timestamp at time zone zone;z:=(p_date+1)::timestamp at time zone zone;
 if p_date is null or p_date>(clock_timestamp() at time zone zone)::date then raise exception using errcode='PT422',message='BOOKING_INVALID_RANGE';end if;
 for professional in select s.id,s.display_name from public.staff s where s.business_id=p_business and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true' loop
  windows:=go_booking_timeline_private.available_segments(p_business,professional.id,a,z)*tstzmultirange(tstzrange(a,z,'[)'));
  busy:=go_booking_timeline_private.occupied(p_business,professional.id,a,z,null,true)*windows;
  free:=windows-busy;minimum:=go_booking_timeline_private.minimum_service(p_business,professional.id);gaps:='[]';
  select coalesce(sum(extract(epoch from(upper(r)-lower(r)))/60),0),max(upper(r)) into available,last_end from unnest(windows) r;
  select coalesce(sum(extract(epoch from(upper(r)-lower(r)))/60),0) into occupied from unnest(busy) r;
  if last_end>clock_timestamp() then finished:=false;end if;
  for gap in select unnest(free) loop
   gaps:=gaps||jsonb_build_array(jsonb_build_object('startsAt',lower(gap),'endsAt',upper(gap),'minutes',extract(epoch from(upper(gap)-lower(gap)))/60));
  end loop;
  select count(*) filter(where b.timing_snapshot->'gapPolicy'->>'version'='1' and not coalesce((policy->>'exceptionUsed')::boolean,false)),
    count(*) filter(where coalesce((policy->>'exceptionUsed')::boolean,false)),
    count(*) filter(where b.timing_snapshot->'gapPolicy' is null)
   into ordinary,exceptional,legacy from public.bookings b
   left join lateral (select value policy from jsonb_array_elements(b.timing_snapshot->'gapPolicy'->'professionals') r
     where r->>'staffId'=professional.id::text) p on true
   where b.business_id=p_business and b.starts_at>=a and b.starts_at<z and b.status::text not in ('CANCELLED','REJECTED','EXPIRED')
   and (b.staff_id=professional.id or exists(select 1 from jsonb_array_elements(b.timing_snapshot->'workIntervals') w where w->>'staffId'=professional.id::text));
  rows:=rows||jsonb_build_array(jsonb_build_object('staffId',professional.id,'name',professional.display_name,'minimumMinutes',minimum,
    'ordinaryBookings',ordinary,'exceptionBookings',exceptional,'legacyBookings',legacy,'availableMinutes',available,'occupiedMinutes',occupied,
    'freeMinutes',available-occupied,'remainingGaps',gaps,
    'recommendation',case when available>occupied then 'REVIEW_FUTURE_AVAILABILITY' else 'KEEP_AUTHORIZED_RULES' end));
 end loop;
 return jsonb_build_object('version',1,'dateISO',p_date,'timezone',zone,'finished',finished and clock_timestamp()>=a,'professionals',rows,
   'basis','scheduled-occupation','estimatedOpportunities',true,'automaticConfigurationChanges',false);
end; $$;

create or replace function public.go_booking_gap_policy_version()
returns integer language sql stable security invoker set search_path='' as $$
 -- Installing helpers alone must NOT advertise an upgraded booking authority.
 select case when position('go_booking_timeline_private.gap_admission(p_business,p_start,result,p_exclude)'
   in pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)')))>0
  and position('''gapPolicyVersion'',1' in pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure('go_booking_timeline_private.availability(uuid,uuid[],timestamptz,timestamptz,uuid,integer,date,integer,boolean)')))>0
  and position('validate_gap_policy' in pg_catalog.pg_get_functiondef(pg_catalog.to_regprocedure('go_booking_timeline_private.lock_configuration()')))>0
 then 1 else 0 end;
$$;
revoke all on function public.go_booking_gap_policy_version() from public,anon,authenticated;
grant execute on function public.go_booking_gap_policy_version() to authenticated;

create or replace function public.go_booking_day_analysis(p_business_id uuid,p_date_iso date)
returns jsonb language sql security invoker set search_path='' as $$
 select go_booking_timeline_private.day_analysis(p_business_id,p_date_iso);
$$;
revoke all on function go_booking_timeline_private.valid_gap(numeric,integer),
 go_booking_timeline_private.minimum_service(uuid,uuid),go_booking_timeline_private.validate_gap_policy(jsonb),
 go_booking_timeline_private.available_segments(uuid,uuid,timestamptz,timestamptz),
 go_booking_timeline_private.occupied(uuid,uuid,timestamptz,timestamptz,uuid,boolean),
 go_booking_timeline_private.gap_start_windows(uuid,uuid,timestamptz,timestamptz),
 go_booking_timeline_private.gap_start_possible(jsonb,timestamptz,integer),
 go_booking_timeline_private.gap_admission(uuid,timestamptz,jsonb,uuid),go_booking_timeline_private.day_analysis(uuid,date)
 from public,anon,authenticated;
revoke all on function public.go_booking_day_analysis(uuid,date) from public,anon,authenticated;
grant execute on function public.go_booking_day_analysis(uuid,date),go_booking_timeline_private.day_analysis(uuid,date) to authenticated;
create or replace function go_booking_timeline_private.plan(p_business uuid,p_services uuid[],p_start timestamptz,
 p_staff uuid default null,p_frozen jsonb default null,p_exclude uuid default null,p_customer uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 business public.businesses; service public.services; professional public.staff;
 selected uuid; timing jsonb; phase jsonb; phases jsonb:='[]'; work jsonb:='[]'; resources jsonb:='[]';
 demands jsonb; demand jsonb; resource jsonb; resource_key text; quantity integer; capacity integer;
 phase_minutes integer; offset_minutes integer:=0; work_minutes integer:=0; wait_minutes integer:=0; released_minutes integer:=0;released jsonb:='[]';previous_staff uuid;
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
 -- Select a real professional before constructing their full overridden sequence.
 if p_frozen is null and p_staff is null and exists(select 1 from public.staff s where s.business_id=p_business and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true') then
  for candidate in select s.id from public.staff s where s.business_id=p_business and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true' order by s.id loop
   begin return go_booking_timeline_private.plan(p_business,p_services,p_start,candidate.id,null,p_exclude,p_customer);
   exception when exclusion_violation then null;
    when sqlstate 'PT422' then if sqlerrm not in ('BOOKING_STAFF_UNAVAILABLE','BOOKING_OUTSIDE_AVAILABILITY','BOOKING_RESOURCE_UNAVAILABLE','BOOKING_NO_ASSIGNED_SERVICES','BOOKING_GAP_NOT_MULTIPLE') then raise;end if;
   end;
  end loop;
  raise exception using errcode='PT422',message='BOOKING_STAFF_UNAVAILABLE';
 end if;
 if p_frozen is null then
  foreach selected in array p_services loop
   select * into service from public.services s where s.id=selected and s.business_id=p_business
    and s.active and coalesce(s.ui_metadata->>'archived','false')<>'true' and coalesce(s.ui_metadata->>'visible','true')<>'false'
    and coalesce(s.ui_metadata->>'reservable','true')<>'false' and coalesce(s.ui_metadata->>'catalogKind','service')<>'product';
   if not found then raise exception using errcode='PT422',message='BOOKING_SERVICE_UNAVAILABLE';end if;
   if money is not null and money<>service.currency then raise exception using errcode='PT422',message='BOOKING_MIXED_CURRENCY';end if;
   money:=service.currency;if service.price is null then known_price:=false;else amount:=amount+service.price;end if;
   perform go_booking_timeline_private.validate_service_timing(p_business,service.ui_metadata->'timing',service.duration_minutes);
   timing:=go_booking_timeline_private.effective_timing(service.ui_metadata->'timing',p_staff,service.duration_minutes);
   service.duration_minutes:=(timing->>'durationMinutes')::integer;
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
     or phase ? 'name' and jsonb_typeof(phase->'name') is distinct from 'string'
     or coalesce(phase->>'kind','') not in ('work','wait')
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
   and coalesce(s.ui_metadata->>'archived','false')<>'true' and coalesce(s.ui_metadata->>'visible','true')<>'false'
    and coalesce(s.ui_metadata->>'reservable','true')<>'false' and coalesce(s.ui_metadata->>'catalogKind','service')<>'product';
  if not found then raise exception using errcode='PT422',message='BOOKING_SERVICE_UNAVAILABLE';end if;
 end loop;
 if exists(select 1 from public.bookings b where b.customer_id=coalesce(p_customer,auth.uid())
  and b.id is distinct from p_exclude and b.status in ('PENDING','CONFIRMED') and b.starts_at<z and b.ends_at>p_start) then
  raise exception using errcode='23P01',message='BOOKING_CUSTOMER_CONFLICT';end if;
 if not go_booking_timeline_private.in_shift(p_business,null,null,p_start,z,true)
  or go_booking_timeline_private.blocked(business.ui_metadata->'bookingBlocks',p_start,z) then
  raise exception using errcode='PT422',message='BOOKING_OUTSIDE_AVAILABILITY';end if;
 -- Legacy rows remain full-span and keep historical duration and identity.
 if p_frozen is not null or coalesce((result->>'legacy')::boolean,false) then
  work:=result->'workIntervals';
 else
  phases:='[]';
  for phase in select value from jsonb_array_elements(result->'phases') loop
   selected:=(phase->>'serviceId')::uuid;
   a:=p_start+(phase->>'offsetMinutes')::integer*interval '1 minute';
   z:=a+(phase->>'durationMinutes')::integer*interval '1 minute';
   assigned:=null;assigned_ok:=false;
   if phase->>'kind'='work' or phase->>'releaseProfessional' is distinct from 'true' then
    begin wanted:=coalesce(nullif(phase->>'staffId','')::uuid,case when phase->>'kind'='wait' then previous_staff end,p_staff,previous_staff,default_staff);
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
    if phase->>'kind'='work' then work_minutes:=work_minutes+(phase->>'durationMinutes')::integer;
    else wait_minutes:=wait_minutes+(phase->>'durationMinutes')::integer;end if;
    work:=work||jsonb_build_array(jsonb_build_object('startsAt',a,'endsAt',z,'staffId',assigned,'serviceId',selected,'kind',phase->>'kind'));
    previous_staff:=assigned;
   else
    begin assigned:=coalesce(nullif(phase->>'staffId','')::uuid,previous_staff,p_staff,default_staff);
    exception when invalid_text_representation then raise exception using errcode='PT422',message='BOOKING_INVALID_TIMING';end;
    if assigned is not null and not exists(select 1 from public.staff s where s.id=assigned and s.business_id=p_business and s.active and s.ui_metadata->'serviceIds' @> jsonb_build_array(selected::text)) then raise exception using errcode='PT422',message='BOOKING_STAFF_UNAVAILABLE';end if;
    wait_minutes:=wait_minutes+(phase->>'durationMinutes')::integer;released_minutes:=released_minutes+(phase->>'durationMinutes')::integer;
    released:=released||jsonb_build_array(jsonb_build_object('startsAt',a,'endsAt',z,'staffId',assigned,'serviceId',selected,'phaseId',phase->>'id'));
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
   'workMinutes',work_minutes,'waitMinutes',wait_minutes,'releasedWaitMinutes',released_minutes,'occupiedMinutes',work_minutes+wait_minutes-released_minutes,
   'phasePolicyVersion',1,'releasedWaitIntervals',released,'staffId',work->0->'staffId');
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
 if p_frozen is not null then
  released:=go_booking_timeline_private.snapshot_waits(result,(result->>'staffId')::uuid);
  select coalesce(sum(extract(epoch from((w->>'endsAt')::timestamptz-(w->>'startsAt')::timestamptz))/60),0)::integer into released_minutes from jsonb_array_elements(released) w;
  result:=result||jsonb_build_object('releasedWaitIntervals',released,'releasedWaitMinutes',released_minutes,'phasePolicyVersion',1);
 end if;
 result:=result||jsonb_build_object('gapPolicy',go_booking_timeline_private.gap_admission(p_business,p_start,result,p_exclude));
 return result;
end; $$;

create or replace function go_booking_timeline_private.availability(p_business_id uuid,p_service_ids uuid[],p_from timestamptz,p_to timestamptz,
 p_staff_id uuid,p_step_minutes integer,p_date_iso date,p_days integer,p_dates_only boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare zone text;tick timestamptz;stop_at timestamptz;result jsonb;slots jsonb:='[]';dates jsonb:='[]';day text;last_day text;truncated boolean:=false;
 previous_valid boolean:=false;current_valid boolean;
 company_windows tstzmultirange;first_timing jsonb;first_phase jsonb;initial_work boolean:=false;initial_staff uuid;initial_free boolean;gap_windows jsonb;continuous_minutes integer;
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
 select go_booking_timeline_private.effective_timing(s.ui_metadata->'timing',p_staff_id,s.duration_minutes) into first_timing from public.services s where s.business_id=p_business_id and s.id=p_service_ids[1];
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
 -- Automatic assignment may use a different initial phase in its override.
 -- Bypass only this cheap probe; the complete plan still validates every slot.
 if p_staff_id is null and first_timing ? 'professionalTimings' then initial_work:=false;end if;
 if initial_work then
  gap_windows:=go_booking_timeline_private.gap_start_windows(p_business_id,initial_staff,tick,stop_at);
  -- Only plain continuous services can prune BOTH sides using their sum. Phases
  -- retain the full canonical sequence check and prune the initial side only.
  select case when count(*)=cardinality(p_service_ids) and bool_and(s.ui_metadata->'timing' is null)
    then sum(s.duration_minutes)::integer else null end into continuous_minutes
   from public.services s where s.business_id=p_business_id and s.id=any(p_service_ids);
  if continuous_minutes is not null then
   -- If both real residuals must be multiples, their SUM must be one too.
   -- This only discards impossible windows; it never admits a candidate.
   select coalesce(jsonb_agg(w),'[]') into gap_windows from jsonb_array_elements(gap_windows) w
    where (w->'policy'->>'allowLastMinuteGaps')::boolean or coalesce(w->'released','[]')<>'[]'::jsonb
     or not((w->>'leftBounded')::boolean and (w->>'rightBounded')::boolean)
     or go_booking_timeline_private.valid_gap(extract(epoch from((w->>'endsAt')::timestamptz-(w->>'startsAt')::timestamptz))/60-continuous_minutes,(w->>'minimumMinutes')::integer);
  end if;
  if gap_windows='[]'::jsonb then tick:=stop_at;end if;
 end if;
 while tick<stop_at loop
  current_valid:=false;
  day:=to_char(tick at time zone zone,'YYYY-MM-DD');
  initial_free:=true;
  if tick>now() and company_windows @> tstzrange(tick,tick+interval '1 minute','[)') then
   -- Necessary-condition pruning only. The complete canonical plan still
   -- validates every offered candidate. Initial waits bypass this probe.
   if initial_work then
    initial_free:=go_booking_timeline_private.gap_start_possible(gap_windows,tick,continuous_minutes);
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
     if sqlerrm not in ('BOOKING_OUTSIDE_AVAILABILITY','BOOKING_STAFF_UNAVAILABLE','BOOKING_RESOURCE_UNAVAILABLE','BOOKING_NO_ASSIGNED_SERVICES','BOOKING_GAP_NOT_MULTIPLE') then raise;end if;
   end;
   end if;
  end if;
  previous_valid:=current_valid;
  tick:=tick+interval '1 minute';
 end loop;
 return jsonb_build_object('version',1,'gapPolicyVersion',1,'phasePolicyVersion',1,'timezone',zone,'slots',slots,'availableDates',dates,'truncated',truncated,
  'nextFrom',case when truncated then tick else null end);
end; $$;

create or replace function go_booking_timeline_private.lock_configuration() returns trigger
language plpgsql security definer set search_path='' as $$
declare business uuid;resource_key text;resource_before jsonb;resource_after jsonb;
begin
 if tg_table_name='businesses' then business:=coalesce(new.id,old.id);
 else business:=coalesce(new.business_id,old.business_id);end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||business::text,0));
 if tg_table_name='services' and tg_op<>'DELETE' then perform go_booking_timeline_private.validate_service_timing(business,new.ui_metadata->'timing',new.duration_minutes);end if;
 if tg_table_name='staff' and tg_op<>'DELETE' and new.ui_metadata ? 'gapPolicy' then
  perform go_booking_timeline_private.validate_gap_policy(new.ui_metadata->'gapPolicy');
  if tg_op='INSERT' or jsonb_build_array(new.ui_metadata->'gapPolicy'->'allowLastMinuteGaps',new.ui_metadata->'gapPolicy'->'lastMinuteMinutes')
    is distinct from jsonb_build_array(old.ui_metadata->'gapPolicy'->'allowLastMinuteGaps',old.ui_metadata->'gapPolicy'->'lastMinuteMinutes') then
   new.ui_metadata:=jsonb_set(new.ui_metadata,'{gapPolicy}',new.ui_metadata->'gapPolicy'||jsonb_build_object('authorizedBy',auth.uid(),'authorizedAt',clock_timestamp()));
  else
   -- A normal configuration save must not revoke/re-stamp the same authorization.
   new.ui_metadata:=jsonb_set(new.ui_metadata,'{gapPolicy}',old.ui_metadata->'gapPolicy');
  end if;
 end if;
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
end; $$;
notify pgrst, 'reload schema';
commit;
