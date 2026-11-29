-- Keep the first detection date stable when an incident is rescheduled or resolved.
-- Existing rows are untouched; the check applies only to future updates.
create function public.go_space_keep_detection_date()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.detected_on is distinct from old.detected_on then
    raise exception 'Incident detection date cannot change' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.go_space_keep_detection_date() from public, anon, authenticated;

do $$
begin
  if not exists (
    select 1 from pg_catalog.pg_trigger
    where tgrelid = 'public.go_space_incidents'::pg_catalog.regclass
      and tgname = 'go_space_detection_date_immutable'
      and not tgisinternal
  ) then
    create trigger go_space_detection_date_immutable
      before update on public.go_space_incidents
      for each row execute function public.go_space_keep_detection_date();
  end if;
end;
$$;
