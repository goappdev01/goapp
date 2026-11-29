-- Admin-only private capture workspaces. Existing GO Espacios media and Storage RLS
-- remain authoritative; no source video is sent to a reconstruction provider here.
create function public.go_space_create_private_capture(p_request_id uuid, p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  project public.go_spaces;
  stable_key text;
  clean_name text := btrim(p_name);
begin
  if actor is null or not exists (
    select 1 from public.admin_memberships m where m.user_id = actor and m.active
      and (m.level = 'owner' or m.permissions @> array['admin.access']::text[])
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;
  if p_request_id is null or clean_name is null or length(clean_name) not between 1 and 160 then
    raise exception 'Invalid capture workspace' using errcode = '22023';
  end if;
  stable_key := 'go-capture-' || p_request_id::text;
  insert into public.go_spaces(owner_id, import_key, name, kind)
    values (actor, stable_key, clean_name, 'demo')
    on conflict(owner_id, import_key) do nothing;
  select * into project from public.go_spaces
    where owner_id = actor and import_key = stable_key for update;
  if project.id is null or project.kind <> 'demo' or project.business_id is not null
    or project.published or project.name <> clean_name then
    raise exception 'Capture request conflicts with another space' using errcode = '23505';
  end if;
  insert into public.go_space_rooms(space_id, import_key, name)
    values(project.id, 'sin_asignar', 'Sin asignar')
    on conflict(space_id, import_key) do nothing;
  insert into public.go_space_versions(space_id, version_key, calibrated)
    values(project.id, 'capture-v1', false)
    on conflict(space_id, version_key) do nothing;
  return pg_catalog.jsonb_build_object('id', project.id, 'importKey', project.import_key,
    'name', project.name, 'kind', project.kind, 'published', project.published);
end;
$$;
revoke all on function public.go_space_create_private_capture(uuid, text) from public, anon;
grant execute on function public.go_space_create_private_capture(uuid, text) to authenticated;
