-- REVIEW ONLY. Reverses only the new guard; changes no business/booking rows.
-- Use only if preflight proved this named trigger/function absent beforehand.
-- Existing objects must instead be restored from their captured definitions.
begin;
drop trigger if exists booking_calendar_timezone_guard on public.businesses;
drop function if exists go_booking_timeline_private.guard_business_timezone();
commit;
