begin;

-- Service-free restaurant bookings keep their selected table, party size,
-- duration and restaurant terms. Preview changes through the same canonical
-- planner used by the existing transactional negotiation function.
create or replace function go_booking_change_private.availability(
 p_booking_id uuid,p_service_ids uuid[],p_date_iso date,
 p_staff_id uuid default null,p_days integer default 1,
 p_dates_only boolean default false,p_step_minutes integer default 15)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 saved public.bookings;
 company public.businesses;
 tick timestamptz;
 stop_at timestamptz;
 plan jsonb;
 slots jsonb:='[]';
 dates jsonb:='[]';
 day text;
 last_day text;
 offered boolean;
 table_change boolean;
 previous_valid boolean:=false;
 truncated boolean:=false;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='AUTHENTICATION_REQUIRED';end if;
 select * into saved from public.bookings where id=p_booking_id;
 if not found then raise exception using errcode='PT404',message='BOOKING_NOT_FOUND';end if;
 select * into company from public.businesses where id=saved.business_id;
 if saved.status not in ('PENDING','CONFIRMED') or not company.verified or not company.booking_enabled
  or (saved.customer_id is distinct from auth.uid() and company.owner_id is distinct from auth.uid()) then
  raise exception using errcode='PT404',message='BOOKING_NOT_FOUND';end if;
 table_change:=p_service_ids is not null and cardinality(p_service_ids)=0;
 if p_date_iso is null or p_days not between 1 and 31 or p_step_minutes not between 1 and 60
  or p_service_ids is null or (not table_change and cardinality(p_service_ids) not between 1 and 32) then
  raise exception using errcode='22023',message='BOOKING_INVALID_RANGE';end if;
 if table_change and (saved.service_id is not null or saved.staff_id is not null
  or saved.restaurant_table_id is null or saved.party_size is null
  or saved.timing_snapshot->>'kind' is distinct from 'restaurant-table'
  or saved.timing_snapshot->>'tableId' is distinct from saved.restaurant_table_id
  or case when coalesce(saved.timing_snapshot->>'partySize','') ~ '^[0-9]{1,2}$'
    then (saved.timing_snapshot->>'partySize')::integer is distinct from saved.party_size else true end
  or p_staff_id is not null) then
  raise exception using errcode='22023',message='BOOKING_INVALID_RANGE';
 end if;
 tick:=p_date_iso::timestamp at time zone company.timezone;
 stop_at:=(p_date_iso+p_days)::timestamp at time zone company.timezone;
 while tick<stop_at loop
  offered:=false;
  begin
   plan:=go_booking_timeline_private.plan(saved.business_id,p_service_ids,tick,p_staff_id,
    case when table_change then saved.timing_snapshot else null end,saved.id,saved.customer_id);
   if table_change then
    -- The planner owns the table and occupancy check for a service-free row.
    -- Require the original table/party to remain in the returned plan.
    offered:=plan->>'kind'='restaurant-table'
      and plan->>'tableId'=saved.restaurant_table_id
      and case when coalesce(plan->>'partySize','') ~ '^[0-9]{1,2}$'
        then (plan->>'partySize')::integer=saved.party_size else false end;
   elsif saved.party_size is null
      or go_restaurant_private.table_for(saved.business_id,saved.party_size,tick,(plan->>'endsAt')::timestamptz,saved.id) is not null then
    offered:=true;
   end if;
   if offered then
    day:=to_char(tick at time zone company.timezone,'YYYY-MM-DD');
    if last_day is distinct from day then dates:=dates||jsonb_build_array(day);last_day:=day;end if;
    if p_dates_only then tick:=((tick at time zone company.timezone)::date+1)::timestamp at time zone company.timezone;continue;end if;
    if not previous_valid or p_step_minutes=1
      or extract(minute from tick at time zone company.timezone)::integer%p_step_minutes=0
      or tick=saved.starts_at then
     slots:=slots||jsonb_build_array(plan);
    end if;
    if jsonb_array_length(slots)>=5000 then truncated:=true;tick:=tick+interval '1 minute';exit;end if;
   end if;
  exception when exclusion_violation then null;
   when sqlstate 'PT422' then
    if sqlerrm not in ('BOOKING_OUTSIDE_AVAILABILITY','BOOKING_STAFF_UNAVAILABLE','BOOKING_RESOURCE_UNAVAILABLE',
     'BOOKING_NO_ASSIGNED_SERVICES','BOOKING_GAP_NOT_MULTIPLE') then raise;end if;
  end;
  previous_valid:=offered;
  tick:=tick+interval '1 minute';
 end loop;
 return jsonb_build_object('version',1,'gapPolicyVersion',1,'phasePolicyVersion',1,'timezone',company.timezone,
  'slots',slots,'availableDates',dates,'truncated',truncated,'nextFrom',case when truncated then tick else null end);
end $$;

commit;
