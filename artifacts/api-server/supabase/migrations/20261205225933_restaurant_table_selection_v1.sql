-- Versioned restaurant table selection. Apply only to the explicitly authorized environment.
-- Uses the existing bookings, settings, timeline compiler, negotiation and locks.
-- Prerequisites: booking_timeline/phase/gap/calendar, multi-service, restaurant
-- capacity migrations and trusted admin_memberships. Never creates businesses.
begin;
set local lock_timeout='5s';
set local statement_timeout='60s';

do $$ begin
 if to_regclass('public.admin_memberships') is null
  or to_regprocedure('go_restaurant_private.valid_capacity(text)') is null
  or to_regprocedure('go_booking_timeline_private.create_booking(uuid,uuid[],timestamptz,uuid,text,text,public.booking_status,uuid,jsonb,timestamptz)') is null then
  raise exception 'RESTAURANT_TABLE_DEPENDENCIES_REQUIRED';end if;
end $$;

alter table public.bookings add constraint restaurant_service_optional check (
 service_id is not null or coalesce((party_size is not null and restaurant_table_id is not null
  and staff_id is null and timing_snapshot->>'kind'='restaurant-table'
  and timing_snapshot->>'tableId'=restaurant_table_id),false));

-- Keep the existing service branch byte-for-byte; only add the explicit empty
-- service snapshot for a canonical table reservation. NOT NULL alone is no
-- longer sufficient to protect other sectors: the trigger/compiler also checks.
do $$ declare definition text; begin
 select pg_get_constraintdef(oid) into definition from pg_constraint
 where conrelid='public.bookings'::regclass and conname='booking_service_snapshot_shape';
 if definition is null then raise exception 'RESTAURANT_SERVICE_SNAPSHOT_DEPENDENCY_REQUIRED';end if;
 -- Validate the expanded rule against all current rows BEFORE retiring the old
 -- CHECK. Both are active until this succeeds; the transaction holds the lock.
 execute 'alter table public.bookings add constraint booking_service_snapshot_table_v1 check ((service_id is not null and '
  ||substr(definition,7)||') or coalesce((service_id is null and staff_id is null and party_size is not null '
  ||'and restaurant_table_id is not null and service_ids=''{}''::uuid[] and service_details=''[]''::jsonb '
  ||'and total_duration_minutes>0 and total_price is null and currency is null '
  ||'and request_key ~ ''^[a-zA-Z0-9_-]{1,128}$'' and timing_snapshot->>''kind''=''restaurant-table''),false))';
 -- This is the only object removal required for activation: a CHECK rule, not
 -- a table, column, index, function, policy, identity or reservation.
 execute 'alter table public.bookings drop constraint booking_service_snapshot_shape';
 execute 'alter table public.bookings rename constraint booking_service_snapshot_table_v1 to booking_service_snapshot_shape';
end $$;
-- Remove only the column's mandatory-service rule, after both replacement
-- CHECKs are installed. Never remove the column or its values/FK/indexes.
alter table public.bookings alter column service_id drop not null;

create function go_restaurant_private.require_table_admin() returns void
language plpgsql security definer set search_path='' as $$ begin
 if auth.uid() is null or not exists(select 1 from public.admin_memberships
  where user_id=auth.uid() and active and (level='owner' or permissions @> array['admin.access'])) then
  raise exception using errcode='42501',message='RESTAURANT_TABLE_ADMIN_REQUIRED';end if;
end $$;

-- Snapshot the prior compiler under a private, ungranted name; service requests
-- continue through it. Preserve its OID/public signature for existing callers.
do $$ declare definition text; begin
 select pg_get_functiondef('go_booking_timeline_private.plan(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid)'::regprocedure) into definition;
 execute replace(definition,'FUNCTION go_booking_timeline_private.plan(',
  'FUNCTION go_booking_timeline_private.plan_before_restaurant_table_v1(');
end $$;
revoke all on function go_booking_timeline_private.plan_before_restaurant_table_v1(uuid,uuid[],timestamptz,uuid,jsonb,uuid,uuid) from public,anon,authenticated;

create or replace function go_booking_timeline_private.plan(p_business uuid,p_services uuid[],p_start timestamptz,
 p_staff uuid default null,p_frozen jsonb default null,p_exclude uuid default null,p_customer uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare company public.businesses;saved public.bookings;policy jsonb;terms jsonb;room jsonb;table_id text;
 duration integer;buffer integer;finish timestamptz;latest timestamptz;shift jsonb;shift_start timestamptz;shift_end timestamptz;shift_day date;
 settings jsonb;
 found_shift boolean:=false;result jsonb;requested_party integer;occupied integer;limit_people integer;
begin
 if coalesce(cardinality(p_services),0)>0 then
  return go_booking_timeline_private.plan_before_restaurant_table_v1(p_business,p_services,p_start,p_staff,p_frozen,p_exclude,p_customer);
 end if;
 if auth.uid() is null then raise exception using errcode='42501',message='AUTHENTICATION_REQUIRED';end if;
 select * into company from public.businesses where id=p_business;
 if not found or company.ui_metadata->>'category' is distinct from 'restaurante'
  or not company.verified or not company.booking_enabled then
  raise exception using errcode='PT422',message='RESTAURANT_BOOKING_UNAVAILABLE';end if;
 if p_staff is not null then raise exception using errcode='22023',message='RESTAURANT_PROFESSIONAL_NOT_APPLICABLE';end if;
 if p_customer is not null and p_customer<>auth.uid() and company.owner_id<>auth.uid() then
  raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business::text,0));
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking-customer:'||coalesce(p_customer,auth.uid())::text,0));
 if p_exclude is not null then
  select * into saved from public.bookings where id=p_exclude and business_id=p_business
   and (customer_id=auth.uid() or company.owner_id=auth.uid());
  if not found or saved.service_id is not null or saved.customer_id<>coalesce(p_customer,auth.uid())
   or p_frozen is distinct from saved.timing_snapshot then
   raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
  table_id:=saved.restaurant_table_id;requested_party:=saved.party_size;terms:=saved.timing_snapshot->'restaurantTerms';
 elsif p_frozen is not null then raise exception using errcode='42501',message='BOOKING_FORBIDDEN';
 else
  perform go_restaurant_private.require_table_admin();
  table_id:=nullif(current_setting('go.restaurant_table_id',true),'');
  begin requested_party:=nullif(current_setting('go.restaurant_party_size',true),'')::integer;
  exception when invalid_text_representation then raise exception using errcode='22023',message='RESTAURANT_INVALID_PARTY_SIZE';end;
 end if;
 if p_start is null or not isfinite(p_start) or p_start<=now() or date_trunc('minute',p_start)<>p_start then
  raise exception using errcode='PT422',message='BOOKING_INVALID_INTERVAL';end if;
 if requested_party is null or requested_party not between 1 and 40 or table_id is null or length(table_id)>100 then
  raise exception using errcode='22023',message='RESTAURANT_TABLE_SELECTION_REQUIRED';end if;
 select payload into settings from public.business_settings where business_id=p_business;
 policy:=settings->'restaurantBooking';
 if p_frozen is null and coalesce(settings->>'paymentPolicy','0')<>'0' then
  raise exception using errcode='PT422',message='RESTAURANT_PAYMENT_REQUIRES_CONFIGURATION';end if;
 if terms is null then terms:=policy;end if;
 if terms->>'version' is distinct from '1' or coalesce(terms->>'durationMinutes','')!~'^[0-9]{1,4}$'
  or (terms->>'durationMinutes')::integer not between 1 and 1440
  or coalesce(terms->>'bufferMinutes','0')!~'^[0-9]{1,3}$'
  or coalesce(terms->>'bufferMinutes','0')::integer not between 0 and 240 then
  raise exception using errcode='PT422',message='RESTAURANT_DURATION_UNCONFIGURED';end if;
 duration:=(terms->>'durationMinutes')::integer;buffer:=coalesce(terms->>'bufferMinutes','0')::integer;
 finish:=p_start+make_interval(mins=>duration);
 if not go_booking_timeline_private.in_shift(p_business,null,null,p_start,finish,true) then
  raise exception using errcode='PT422',message='BOOKING_OUTSIDE_AVAILABILITY';end if;
 -- Optional seating rules are internal; they never become customer services.
 if terms ? 'shifts' then
  if jsonb_typeof(terms->'shifts')<>'array' then raise exception using errcode='22023',message='RESTAURANT_INVALID_SHIFTS';end if;
  for shift in select value from jsonb_array_elements(terms->'shifts') loop
   if coalesce(shift->>'from','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$'
    or coalesce(shift->>'to','')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then
    raise exception using errcode='22023',message='RESTAURANT_INVALID_SHIFTS';end if;
   if shift->>'from'=shift->>'to' then raise exception using errcode='22023',message='RESTAURANT_INVALID_SHIFTS';end if;
   for shift_day in select (p_start at time zone company.timezone)::date-1 union all select (p_start at time zone company.timezone)::date loop
    shift_start:=(shift_day+(shift->>'from')::time) at time zone company.timezone;
    shift_end:=((shift_day+case when (shift->>'to')::time<(shift->>'from')::time then 1 else 0 end)+(shift->>'to')::time) at time zone company.timezone;
    if p_start>=shift_start and finish+make_interval(mins=>buffer)<=shift_end then
     latest:=finish;found_shift:=true;exit;end if;
   end loop;
   if found_shift then exit;end if;
  end loop;
  if jsonb_array_length(terms->'shifts')>0 and not found_shift then
   raise exception using errcode='PT422',message='BOOKING_OUTSIDE_AVAILABILITY';end if;
 end if;
 select e into room from public.business_settings s cross join lateral jsonb_array_elements(s.payload->'floorPlan'->'elements') e
  where s.business_id=p_business and e->>'id'=table_id;
 if room is null or room->>'reservable' is distinct from 'true' or room->>'status' is distinct from 'disponible'
  or coalesce(room->>'demoArchived','false')='true' or room->>'type' not in ('mesa','zona','silla','butaca','sala','plaza','habitacion','custom')
  or not go_restaurant_private.valid_capacity(room->>'capacity') then
  raise exception using errcode='PT422',message='RESTAURANT_TABLE_UNAVAILABLE';end if;
 if (room->>'capacity')::integer<requested_party then raise exception using errcode='PT422',message='RESTAURANT_TABLE_CAPACITY';end if;
 if exists(select 1 from public.bookings b where business_id=p_business and id is distinct from p_exclude
  and status in ('PENDING','CONFIRMED') and (restaurant_table_id=table_id or restaurant_table_id is null)
  and starts_at<finish+make_interval(mins=>buffer)
  and ends_at+make_interval(mins=>coalesce((timing_snapshot->'restaurantTerms'->>'bufferMinutes')::integer,0))>p_start) then
  raise exception using errcode='PT409',message='RESTAURANT_TABLE_UNAVAILABLE';end if;
 select (payload->'floorPlan'->>'occupancyLimit')::integer into limit_people from public.business_settings
  where business_id=p_business and (payload->'floorPlan'->>'occupancyLimit')~'^[0-9]{1,4}$';
 select coalesce(sum(party_size),0) into occupied from public.bookings where business_id=p_business
  and id is distinct from p_exclude and status in ('PENDING','CONFIRMED') and starts_at<finish and ends_at>p_start;
 if limit_people is not null and occupied+requested_party>limit_people then
  raise exception using errcode='PT409',message='RESTAURANT_CAPACITY_UNAVAILABLE';end if;
 result:=jsonb_build_object('version',1,'kind','restaurant-table','phasePolicyVersion',1,'tableId',table_id,
  'partySize',requested_party,'restaurantTerms',terms,'latestDeparture',latest,'staffId',null,
  'approvalRequired',case when p_frozen is null then coalesce(settings->>'approvalPolicy','0')='1' else coalesce((p_frozen->>'approvalRequired')::boolean,false) end,
  'startsAt',p_start,'endsAt',finish,'timezone',company.timezone,'totalClientMinutes',duration,'totalDurationMinutes',duration,
  'workMinutes',duration,'waitMinutes',0,'resourcesConfigured',true,'serviceIds','[]'::jsonb,'serviceDetails','[]'::jsonb,
  'totalPrice',null,'currency',null,'phases','[]'::jsonb,'workIntervals','[]'::jsonb,'resourceIntervals','[]'::jsonb);
 return result;
end $$;

-- Keep the existing guard function, OID and ACL untouched. Only the new
-- service-free shape uses this additional guard.
create function go_restaurant_private.guard_table_booking_v1() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.timing_snapshot->>'kind' is distinct from 'restaurant-table' or new.staff_id is not null
  or not go_restaurant_private.is_restaurant(new.business_id) then
  raise exception using errcode='22023',message='RESTAURANT_BOOKING_ONLY';end if;
 if tg_op='UPDATE' and (new.party_size is distinct from old.party_size or new.restaurant_table_id is distinct from old.restaurant_table_id) then
  raise exception using errcode='42501',message='RESTAURANT_CAPACITY_SERVER_OWNED';end if;
 new.party_size:=(new.timing_snapshot->>'partySize')::integer;
 new.restaurant_table_id:=new.timing_snapshot->>'tableId';
 return new;
end $$;
-- Triggers cannot call another trigger function. Keep the legacy trigger and
-- route only service-free rows to the new guard, preserving existing sectors.
create or replace trigger zzz_restaurant_booking before insert or update on public.bookings
 for each row when (new.service_id is not null) execute function go_restaurant_private.guard_booking();
create trigger zzz_restaurant_table_booking before insert or update on public.bookings
 for each row when (new.service_id is null) execute function go_restaurant_private.guard_table_booking_v1();

-- Existing receipts must include reservations without a joined service.
do $$ declare definition text;begin
 select pg_get_functiondef('go_reservation_negotiation.receipt(uuid)'::regprocedure) into definition;
 if position('join public.services s on s.id=r.service_id' in definition)=0 then
  raise exception 'RESTAURANT_RECEIPT_DEPENDENCY_CHANGED';end if;
 execute replace(definition,'join public.services s on s.id=r.service_id','left join public.services s on s.id=r.service_id');
end $$;

create function public.go_restaurant_tables(p_business_id uuid,p_date_iso date,p_party_size integer,p_starts_at timestamptz default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare company public.businesses;floor jsonb;out_tables jsonb:='[]';slots jsonb:='[]';row jsonb;plan jsonb;
 tick timestamptz;stop_at timestamptz;old_table text:=current_setting('go.restaurant_table_id',true);old_party text:=current_setting('go.restaurant_party_size',true);reason text;
begin
 perform go_restaurant_private.require_table_admin();
 select * into company from public.businesses where id=p_business_id;
 if not found or company.ui_metadata->>'category' is distinct from 'restaurante' or not company.verified or not company.booking_enabled then
  raise exception using errcode='PT422',message='RESTAURANT_BOOKING_UNAVAILABLE';end if;
 if p_party_size is null or p_party_size not between 1 and 40 or p_date_iso is null
  or p_date_iso<(now() at time zone company.timezone)::date then
  raise exception using errcode='22023',message='RESTAURANT_INVALID_RANGE';end if;
 if p_starts_at is not null and (p_starts_at at time zone company.timezone)::date<>p_date_iso then
  raise exception using errcode='22023',message='RESTAURANT_INVALID_RANGE';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('go-booking:'||p_business_id::text,0));
 select payload->'floorPlan' into floor from public.business_settings where business_id=p_business_id;
 if jsonb_typeof(floor->'elements') is distinct from 'array' then
  raise exception using errcode='PT422',message='RESTAURANT_TABLES_UNCONFIGURED';end if;
 perform set_config('go.restaurant_party_size',p_party_size::text,true);
 tick:=coalesce(p_starts_at,p_date_iso::timestamp at time zone company.timezone);
 stop_at:=case when p_starts_at is null then (p_date_iso+1)::timestamp at time zone company.timezone else tick+interval '1 minute' end;
 while tick<stop_at loop
  for row in select value from jsonb_array_elements(floor->'elements') loop
   plan:=null;reason:=null;
   perform set_config('go.restaurant_table_id',row->>'id',true);
   begin plan:=go_booking_timeline_private.plan(p_business_id,'{}'::uuid[],tick);
   exception when sqlstate 'PT409' or sqlstate 'PT422' then
    reason:=sqlerrm;
    if reason in ('RESTAURANT_DURATION_UNCONFIGURED','RESTAURANT_BOOKING_UNAVAILABLE','RESTAURANT_PAYMENT_REQUIRES_CONFIGURATION') then raise;end if;
   end;
   if p_starts_at is not null then
    -- Public geometry only: never disclose owner metadata, customer or bookings.
    out_tables:=out_tables||jsonb_build_array(jsonb_build_object('id',row->>'id','type',row->>'type',
     'label',row->>'label','number',row->>'number','capacity',row->'capacity','zone',row->>'zone',
     'x',row->'x','y',row->'y','width',row->'width','height',row->'height',
     'available',plan is not null,'reason',reason,'plan',plan));
   elsif plan is not null then slots:=slots||jsonb_build_array(jsonb_build_object('startsAt',tick,'endsAt',plan->'endsAt'));exit;end if;
  end loop;
  tick:=tick+interval '15 minutes';
 end loop;
 perform set_config('go.restaurant_table_id',coalesce(old_table,''),true);perform set_config('go.restaurant_party_size',coalesce(old_party,''),true);
 return jsonb_build_object('version',1,'timezone',company.timezone,'slots',slots,'tables',out_tables);
end $$;

create function public.go_create_restaurant_table_booking(p_business_id uuid,p_party_size integer,p_table_id text,p_starts_at timestamptz,
 p_request_key text,p_expected_plan jsonb,p_notes text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare result jsonb;old_table text:=current_setting('go.restaurant_table_id',true);old_party text:=current_setting('go.restaurant_party_size',true);
begin
 perform go_restaurant_private.require_table_admin();
 if p_expected_plan is null or p_expected_plan->>'kind' is distinct from 'restaurant-table'
  or p_expected_plan->>'tableId' is distinct from p_table_id
  or (p_expected_plan->>'partySize')::integer is distinct from p_party_size then
  raise exception using errcode='22023',message='RESTAURANT_TABLE_SELECTION_REQUIRED';end if;
 perform set_config('go.restaurant_party_size',p_party_size::text,true);perform set_config('go.restaurant_table_id',p_table_id,true);
 result:=go_booking_timeline_private.create_booking(p_business_id,'{}'::uuid[],p_starts_at,null,p_request_key,p_notes,
  case when p_expected_plan->>'approvalRequired'='true' then 'PENDING'::public.booking_status else 'CONFIRMED'::public.booking_status end,
  null,p_expected_plan,(p_expected_plan->>'endsAt')::timestamptz);
 perform set_config('go.restaurant_table_id',coalesce(old_table,''),true);perform set_config('go.restaurant_party_size',coalesce(old_party,''),true);
 return result;
end $$;

revoke all on function go_restaurant_private.require_table_admin(),go_restaurant_private.guard_table_booking_v1(),
 public.go_restaurant_tables(uuid,date,integer,timestamptz),public.go_create_restaurant_table_booking(uuid,integer,text,timestamptz,text,jsonb,text)
 from public,anon,authenticated;
grant execute on function go_restaurant_private.require_table_admin(),public.go_restaurant_tables(uuid,date,integer,timestamptz),
 public.go_create_restaurant_table_booking(uuid,integer,text,timestamptz,text,jsonb,text) to authenticated;
notify pgrst,'reload schema';
commit;
