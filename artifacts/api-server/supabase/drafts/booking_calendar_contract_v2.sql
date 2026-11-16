-- REVIEW ONLY. Minimal, repeatable repair if timezone_v1 replaced the source
-- contract. No engine rewrites, new identity links, approvals or data changes.
-- Before applying: inspect the deployed schema with booking_live_preflight.sql,
-- restore a verified backup in isolation, capture the predecessor function and
-- its ACL, and obtain explicit approval for this exact SQL. See review notes.
begin;
do $$ begin
 if to_regclass('go_booking_timeline_private.calendar_business_links') is null
  or to_regclass('go_booking_timeline_private.calendar_booking_sources') is null
  or to_regprocedure('public.go_booking_calendar_business(text)') is null then
  raise exception 'Booking source prerequisites absent; do not apply the draft chain blindly';
 end if;
end; $$;
create or replace function public.go_booking_calendar_business(p_source_id text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare company public.businesses;
begin
 if auth.uid() is null then raise exception using errcode='42501',message='AUTHENTICATION_REQUIRED';end if;
 if p_source_id is null or length(p_source_id) not between 1 and 256 then raise exception using errcode='PT422',message='BOOKING_INVALID_COMMAND';end if;
 select b.* into company from public.businesses b
 where b.verified and b.owner_id=auth.uid() and (b.id::text=lower(p_source_id) or exists(
  select 1 from go_booking_timeline_private.calendar_business_links l
  where l.business_id=b.id and l.owner_id=auth.uid() and l.source_id=p_source_id));
 if not found then raise exception using errcode='PT404',message='BOOKING_CALENDAR_BUSINESS_NOT_LINKED';end if;
 return jsonb_build_object('businessId',company.id,'sourceId',p_source_id,'name',company.name,'timezone',company.timezone,
  'bookingAuthority',exists(select 1 from go_booking_timeline_private.calendar_business_links l where l.business_id=company.id and l.owner_id=auth.uid()),
  'serviceLinks',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'sourceId',coalesce(s.ui_metadata->>'calendarSourceServiceId',case when company.id::text=lower(p_source_id) then s.id::text end)) order by s.id),'[]')
   from public.services s where s.business_id=company.id),
  'staffLinks',(select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'sourceId',coalesce(s.ui_metadata->>'calendarSourceStaffId',case when company.id::text=lower(p_source_id) then s.id::text end)) order by s.id),'[]')
   from public.staff s where s.business_id=company.id),
  'bookingLinks',(select coalesce(jsonb_agg(jsonb_build_object('id',s.booking_id,'sourceId',s.source_id) order by s.booking_id),'[]')
   from go_booking_timeline_private.calendar_booking_sources s where s.business_id=company.id),
  'bookingLinksComplete',true);
end; $$;
revoke all on function public.go_booking_calendar_business(text) from public,anon,authenticated;
grant execute on function public.go_booking_calendar_business(text) to authenticated;
notify pgrst,'reload schema';
commit;
