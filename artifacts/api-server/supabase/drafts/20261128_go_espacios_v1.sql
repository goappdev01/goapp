-- Draft only. Do not apply to goapp until a current, recoverable backup is verified.
-- This schema keeps GO Espacios separate from bookings and other modules.
create table public.go_spaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete restrict,
  business_id uuid references public.businesses(id) on delete restrict,
  import_key text not null check (length(import_key) between 1 and 120),
  name text not null check (length(btrim(name)) between 1 and 160),
  kind text not null check (kind in ('demo','business')),
  area_m2 numeric(12,2) check (area_m2 is null or area_m2 > 0),
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(owner_id,import_key),
  check ((kind='demo' and business_id is null and not published)
    or (kind='business' and business_id is not null))
);
create index go_spaces_business_idx on public.go_spaces(business_id);
alter table public.go_spaces enable row level security;
revoke all on public.go_spaces from public, anon, authenticated;
grant select, insert, update on public.go_spaces to authenticated;
create policy go_spaces_read on public.go_spaces for select to authenticated using (
  owner_id=(select auth.uid()) and (
    (kind='demo' and exists(select 1 from public.admin_memberships m where m.user_id=(select auth.uid())
      and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[])))
    or (kind='business' and exists (
      select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid()) and b.verified)))
);
create policy go_spaces_insert on public.go_spaces for insert to authenticated with check (
  owner_id=(select auth.uid()) and (
    (kind='demo' and exists(select 1 from public.admin_memberships m
      where m.user_id=(select auth.uid()) and m.active and
      (m.level='owner' or m.permissions @> array['admin.access']::text[])))
    or (kind='business' and exists(select 1 from public.businesses b
      where b.id=business_id and b.owner_id=(select auth.uid()) and b.verified))
  )
);
create policy go_spaces_update on public.go_spaces for update to authenticated
  using (owner_id=(select auth.uid()) and (
    (kind='demo' and exists(select 1 from public.admin_memberships m where m.user_id=(select auth.uid())
      and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[])))
    or (kind='business' and exists (
      select 1 from public.businesses b where b.id=business_id and b.owner_id=(select auth.uid()) and b.verified))))
  with check (owner_id=(select auth.uid()) and (
    (kind='demo' and business_id is null and exists(select 1 from public.admin_memberships m
      where m.user_id=(select auth.uid()) and m.active and
      (m.level='owner' or m.permissions @> array['admin.access']::text[])))
    or (kind='business' and exists(select 1 from public.businesses b
      where b.id=business_id and b.owner_id=(select auth.uid()) and b.verified))));

create function public.go_space_can_read(p_space_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.go_spaces s where s.id=p_space_id and s.owner_id=(select auth.uid()));
$$;
create function public.go_space_can_write(p_space_id uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select exists(select 1 from public.go_spaces s where s.id=p_space_id and s.owner_id=(select auth.uid())
    and ((s.kind='demo' and exists(select 1 from public.admin_memberships m where m.user_id=(select auth.uid())
      and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[])))
      or (s.kind='business' and exists(select 1 from public.businesses b
      where b.id=s.business_id and b.owner_id=(select auth.uid()) and b.verified))));
$$;
revoke all on function public.go_space_can_read(uuid), public.go_space_can_write(uuid) from public, anon;
grant execute on function public.go_space_can_read(uuid), public.go_space_can_write(uuid) to authenticated;

create table public.go_space_rooms (
  id uuid primary key default gen_random_uuid(), space_id uuid not null references public.go_spaces(id) on delete restrict,
  import_key text not null check (length(import_key) between 1 and 120),
  name text not null check (length(btrim(name)) between 1 and 160),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object' and octet_length(metadata::text)<32768),
  unique(space_id,import_key), unique(space_id,id)
);
create table public.go_space_versions (
  id uuid primary key default gen_random_uuid(), space_id uuid not null references public.go_spaces(id) on delete restrict,
  version_key text not null check (length(version_key) between 1 and 120),
  coordinate_frame jsonb not null default '{}'::jsonb check (jsonb_typeof(coordinate_frame)='object' and octet_length(coordinate_frame::text)<32768),
  calibrated boolean not null default false,
  created_at timestamptz not null default now(), unique(space_id,version_key), unique(space_id,id)
);
create table public.go_space_incidents (
  id text not null check (length(id) between 1 and 120),
  space_id uuid not null references public.go_spaces(id) on delete restrict,
  room_id uuid, version_id uuid,
  number integer not null check (number>0),
  status text not null check (status in ('pendiente','asignada','en_proceso','resuelta','reabierta')),
  priority text not null check (priority in ('baja','media','alta')),
  detected_on date, planned_for date, due_on date, resolved_at timestamptz,
  title text not null check (length(btrim(title)) between 1 and 200),
  anchor jsonb not null check (jsonb_typeof(anchor)='object' and octet_length(anchor::text)<32768),
  record jsonb not null check (jsonb_typeof(record)='object' and octet_length(record::text)<262144),
  revision integer not null default 0 check (revision>=0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key(space_id,id), unique(space_id,number),
  foreign key(space_id,room_id) references public.go_space_rooms(space_id,id) on delete restrict,
  foreign key(space_id,version_id) references public.go_space_versions(space_id,id) on delete restrict,
  check (due_on is null or planned_for is null or due_on>=planned_for)
);
create table public.go_space_incident_commands (
  actor_id uuid not null references auth.users(id) on delete restrict,
  request_id uuid not null,
  space_id uuid not null references public.go_spaces(id) on delete restrict,
  incident_id text not null,
  request_body jsonb not null,
  response_body jsonb not null,
  created_at timestamptz not null default now(),
  primary key(actor_id,request_id)
);
create index go_space_incidents_calendar_idx on public.go_space_incidents(space_id,planned_for,due_on,status);
create table public.go_space_media (
  id text not null check (length(id) between 1 and 120),
  space_id uuid not null references public.go_spaces(id) on delete restrict,
  incident_id text,
  kind text not null check (kind in ('photo','video','document','model','floorplan','panorama')),
  phase text check (phase in ('before','after')),
  object_path text not null unique check (length(object_path) between 1 and 512),
  mime_type text not null check (length(mime_type) between 1 and 100),
  byte_size bigint not null check (byte_size>0 and byte_size<=100000000),
  metadata jsonb not null default '{}'::jsonb check (jsonb_typeof(metadata)='object' and octet_length(metadata::text)<32768),
  created_at timestamptz not null default now(),
  primary key(space_id,id),
  foreign key(space_id,incident_id) references public.go_space_incidents(space_id,id) on delete restrict,
  check (object_path like space_id::text||'/%')
);
create table public.go_space_templates (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete restrict,
  business_id uuid references public.businesses(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 160),
  version integer not null check (version>0), published boolean not null default false,
  definition jsonb not null check (jsonb_typeof(definition)='object' and octet_length(definition::text)<262144),
  created_at timestamptz not null default now(), unique(owner_id,name,version)
);
create table public.go_space_commercial (
  owner_id uuid primary key references auth.users(id) on delete restrict,
  revision integer not null default 0 check (revision>=0),
  configuration jsonb not null default '{"plans":[]}'::jsonb
    check (jsonb_typeof(configuration)='object' and octet_length(configuration::text)<262144),
  updated_at timestamptz not null default now()
);

alter table public.go_space_rooms enable row level security;
alter table public.go_space_versions enable row level security;
alter table public.go_space_incidents enable row level security;
alter table public.go_space_incident_commands enable row level security;
alter table public.go_space_media enable row level security;
alter table public.go_space_templates enable row level security;
alter table public.go_space_commercial enable row level security;
revoke all on public.go_space_rooms,public.go_space_versions,public.go_space_incidents,
  public.go_space_incident_commands,public.go_space_media,public.go_space_templates,public.go_space_commercial from public,anon,authenticated;
grant select,insert,update on public.go_space_rooms,public.go_space_versions,
  public.go_space_media,public.go_space_templates,public.go_space_commercial to authenticated;
grant select on public.go_space_incidents to authenticated;
create policy go_space_rooms_read on public.go_space_rooms for select to authenticated using (public.go_space_can_read(space_id));
create policy go_space_rooms_insert on public.go_space_rooms for insert to authenticated with check (public.go_space_can_write(space_id));
create policy go_space_rooms_update on public.go_space_rooms for update to authenticated using (public.go_space_can_write(space_id)) with check (public.go_space_can_write(space_id));
create policy go_space_versions_read on public.go_space_versions for select to authenticated using (public.go_space_can_read(space_id));
create policy go_space_versions_insert on public.go_space_versions for insert to authenticated with check (public.go_space_can_write(space_id));
create policy go_space_incidents_read on public.go_space_incidents for select to authenticated using (public.go_space_can_read(space_id));
create policy go_space_media_read on public.go_space_media for select to authenticated using (public.go_space_can_read(space_id));
create policy go_space_media_insert on public.go_space_media for insert to authenticated with check (public.go_space_can_write(space_id));
create policy go_space_media_update on public.go_space_media for update to authenticated using (public.go_space_can_write(space_id)) with check (public.go_space_can_write(space_id));
create policy go_space_templates_read on public.go_space_templates for select to authenticated using (owner_id=(select auth.uid()));
create policy go_space_templates_insert on public.go_space_templates for insert to authenticated with check (
  owner_id=(select auth.uid()) and exists(select 1 from public.admin_memberships m
    where m.user_id=(select auth.uid()) and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[])));
create policy go_space_templates_update on public.go_space_templates for update to authenticated
  using (owner_id=(select auth.uid())) with check (
  owner_id=(select auth.uid()) and exists(select 1 from public.admin_memberships m
    where m.user_id=(select auth.uid()) and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[])));
create policy go_space_commercial_read on public.go_space_commercial for select to authenticated using (owner_id=(select auth.uid()));
create policy go_space_commercial_insert on public.go_space_commercial for insert to authenticated with check (
  owner_id=(select auth.uid()) and exists(select 1 from public.admin_memberships m
    where m.user_id=(select auth.uid()) and m.active and m.level='owner'));
create policy go_space_commercial_update on public.go_space_commercial for update to authenticated
  using (owner_id=(select auth.uid())) with check (
  owner_id=(select auth.uid()) and exists(select 1 from public.admin_memberships m
    where m.user_id=(select auth.uid()) and m.active and m.level='owner'));

create function public.go_space_incident_put(p_space_id uuid,p_incident_id text,p_expected_revision integer,
  p_request_id uuid,p_record jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); target public.go_spaces; current_row public.go_space_incidents;
  prior public.go_space_incident_commands; saved public.go_space_incidents; body jsonb;
begin
  if actor is null or p_space_id is null or p_request_id is null or p_expected_revision is null
    or p_expected_revision < -1 or p_incident_id is null or length(p_incident_id) not between 1 and 120 then
    raise exception 'Invalid incident command' using errcode='22023';
  end if;
  select * into target from public.go_spaces where id=p_space_id for share;
  if not found or target.owner_id<>actor or
    (target.kind='demo' and not exists(select 1 from public.admin_memberships m
      where m.user_id=actor and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[]))) or
    (target.kind='business' and not exists(select 1 from public.businesses b
      where b.id=target.business_id and b.owner_id=actor and b.verified)) then
    raise exception 'Space access denied' using errcode='42501';
  end if;
  if jsonb_typeof(p_record)<>'object' or octet_length(p_record::text)>262144
    or p_record->>'id' is distinct from p_incident_id
    or p_record->'anchor'->>'homeId' is distinct from target.import_key
    or coalesce(p_record->>'title','')='' or coalesce(p_record->>'status','') not in
      ('pendiente','asignada','en_proceso','resuelta','reabierta')
    or coalesce(p_record->>'priority','') not in ('baja','media','alta')
    or coalesce((p_record->>'number')::integer,0)<1 then
    raise exception 'Invalid incident record' using errcode='22023';
  end if;
  body:=pg_catalog.jsonb_build_object('spaceId',p_space_id,'id',p_incident_id,
    'expectedRevision',p_expected_revision,'record',p_record);
  select * into prior from public.go_space_incident_commands where actor_id=actor and request_id=p_request_id;
  if found then
    if prior.request_body<>body then raise exception 'Request already used' using errcode='23505'; end if;
    return prior.response_body;
  end if;
  select * into current_row from public.go_space_incidents where space_id=p_space_id and id=p_incident_id for update;
  if found and current_row.revision<>p_expected_revision or not found and p_expected_revision<>-1 then
    raise exception 'Incident changed' using errcode='40001';
  end if;
  if p_expected_revision=-1 then
    insert into public.go_space_incidents(id,space_id,number,status,priority,detected_on,planned_for,due_on,
      resolved_at,title,anchor,record)
    values(p_incident_id,p_space_id,(p_record->>'number')::integer,p_record->>'status',p_record->>'priority',
      nullif(p_record->>'detectedOn','')::date,nullif(p_record->>'plannedFor','')::date,
      nullif(p_record->>'dueOn','')::date,nullif(p_record->>'resolvedAt','')::timestamptz,
      p_record->>'title',p_record->'anchor',p_record) returning * into saved;
  else
    update public.go_space_incidents set status=p_record->>'status',priority=p_record->>'priority',
      detected_on=nullif(p_record->>'detectedOn','')::date,planned_for=nullif(p_record->>'plannedFor','')::date,
      due_on=nullif(p_record->>'dueOn','')::date,resolved_at=nullif(p_record->>'resolvedAt','')::timestamptz,
      title=p_record->>'title',anchor=p_record->'anchor',record=p_record,revision=revision+1,updated_at=now()
    where space_id=p_space_id and id=p_incident_id returning * into saved;
  end if;
  insert into public.go_space_incident_commands(actor_id,request_id,space_id,incident_id,request_body,response_body)
    values(actor,p_request_id,p_space_id,p_incident_id,body,pg_catalog.to_jsonb(saved));
  return pg_catalog.to_jsonb(saved);
end;
$$;
revoke all on function public.go_space_incident_put(uuid,text,integer,uuid,jsonb) from public,anon;
grant execute on function public.go_space_incident_put(uuid,text,integer,uuid,jsonb) to authenticated;

create function public.go_space_ensure_demo() returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); project public.go_spaces;
begin
  if actor is null or not exists(select 1 from public.admin_memberships m
    where m.user_id=actor and m.active and (m.level='owner' or m.permissions @> array['admin.access']::text[])) then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  insert into public.go_spaces(owner_id,import_key,name,kind,area_m2)
    values(actor,'go-espacios-demo-home','Vivienda DEMO 88 m²','demo',88)
    on conflict(owner_id,import_key) do nothing;
  select * into project from public.go_spaces where owner_id=actor and import_key='go-espacios-demo-home';
  if project.kind<>'demo' then raise exception 'Demo reference conflicts with another space' using errcode='23505'; end if;
  insert into public.go_space_rooms(space_id,import_key,name) values
    (project.id,'salon','Salón'),(project.id,'cocina','Cocina'),
    (project.id,'bano_principal','Baño principal'),(project.id,'bano_secundario','Segundo baño'),
    (project.id,'pasillo','Pasillo'),(project.id,'terraza','Terraza')
    on conflict(space_id,import_key) do nothing;
  insert into public.go_space_versions(space_id,version_key,calibrated)
    values(project.id,'go-espacios-home-v1',false)
    on conflict(space_id,version_key) do nothing;
  return pg_catalog.jsonb_build_object('id',project.id,'importKey',project.import_key,
    'kind',project.kind,'published',project.published);
end;
$$;
revoke all on function public.go_space_ensure_demo() from public,anon;
grant execute on function public.go_space_ensure_demo() to authenticated;

insert into storage.buckets(id,name,public,file_size_limit)
  values('go-space-files','go-space-files',false,100000000) on conflict(id) do nothing;
create policy go_space_files_read on storage.objects for select to authenticated using (
  bucket_id='go-space-files' and case when split_part(name,'/',1) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.go_space_can_read(split_part(name,'/',1)::uuid) else false end
);
create policy go_space_files_insert on storage.objects for insert to authenticated with check (
  bucket_id='go-space-files' and case when split_part(name,'/',1) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.go_space_can_write(split_part(name,'/',1)::uuid) else false end
);
create policy go_space_files_delete on storage.objects for delete to authenticated using (
  bucket_id='go-space-files' and case when split_part(name,'/',1) ~
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then public.go_space_can_write(split_part(name,'/',1)::uuid) else false end
);
