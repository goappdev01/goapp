-- REVIEW ONLY. Requires booking_calendar_exceptions_v1. No data rewrite.
-- Blocks bypass of the timezone RPC through direct authenticated table updates.
-- Apply only after schema preflight, verified restore and exact SQL approval.
begin;
create or replace function go_booking_timeline_private.guard_business_timezone()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.timezone is not distinct from old.timezone then return new;end if;
 perform pg_advisory_xact_lock(hashtextextended('go-booking:'||old.id::text,0));
 if auth.uid() is not null and (old.owner_id<>auth.uid() or not old.verified) then
  raise exception using errcode='42501',message='BOOKING_FORBIDDEN';end if;
 if not exists(select 1 from pg_catalog.pg_timezone_names where name=new.timezone) then
  raise exception using errcode='PT422',message='BOOKING_INVALID_TIMEZONE';end if;
 if exists(select 1 from public.bookings b where b.business_id=old.id)
  or exists(select 1 from public.booking_calendar_exceptions e where e.business_id=old.id and e.active) then
  raise exception using errcode='PT409',message='BOOKING_TIMEZONE_HAS_COMMITMENTS';end if;
 -- Keep the same wall-clock hours; only businesses without commitments reach
 -- this branch. The public RPC and direct table updates share this invariant.
 update public.availability set timezone=new.timezone where business_id=old.id and timezone=old.timezone;
 update public.business_settings set payload=jsonb_set(payload,'{timezone}',to_jsonb(new.timezone),true)
  where business_id=old.id and payload->>'timezone' is distinct from new.timezone;
 return new;
end; $$;
revoke all on function go_booking_timeline_private.guard_business_timezone() from public,anon,authenticated;
create or replace trigger booking_calendar_timezone_guard before update of timezone on public.businesses
 for each row execute function go_booking_timeline_private.guard_business_timezone();
commit;
