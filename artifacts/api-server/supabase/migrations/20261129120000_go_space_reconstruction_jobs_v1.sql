-- One private provider attempt per uploaded capture. A recorded attempt is never
-- submitted automatically again: a lost provider response needs manual review.
create table public.go_space_reconstruction_jobs (
  id uuid primary key,
  space_id uuid not null references public.go_spaces(id) on delete restrict,
  owner_id uuid not null references auth.users(id) on delete restrict,
  source_media_id text not null,
  provider text not null default 'kiri' check (provider = 'kiri'),
  state text not null default 'submitting' check (state in
    ('submitting','queued','processing','provider_ready','review','failed','expired','cancelled','needs_review')),
  provider_task_id text unique,
  consent_at timestamptz not null,
  duration_seconds integer not null check (duration_seconds between 1 and 180),
  width integer not null check (width between 1 and 1920),
  height integer not null check (height between 1 and 1080),
  result_media_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (space_id, source_media_id),
  foreign key (space_id, source_media_id)
    references public.go_space_media(space_id, id) on delete restrict,
  foreign key (space_id, result_media_id)
    references public.go_space_media(space_id, id) on delete restrict
);
create index go_space_reconstruction_jobs_space_idx
  on public.go_space_reconstruction_jobs(space_id, created_at desc);
alter table public.go_space_reconstruction_jobs enable row level security;
revoke all on public.go_space_reconstruction_jobs from public, anon, authenticated;
grant select, insert on public.go_space_reconstruction_jobs to authenticated;
create policy go_space_reconstruction_jobs_read
  on public.go_space_reconstruction_jobs for select to authenticated
  using (owner_id = (select auth.uid()) and public.go_space_can_read(space_id));
create policy go_space_reconstruction_jobs_insert
  on public.go_space_reconstruction_jobs for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.go_space_can_write(space_id)
    and exists (select 1 from public.go_spaces s where s.id = space_id
      and s.kind = 'demo' and not s.published and s.business_id is null)
    and exists (select 1 from public.go_space_media m
      where m.space_id = go_space_reconstruction_jobs.space_id
      and m.id = go_space_reconstruction_jobs.source_media_id
      and m.kind = 'video' and m.phase is null
      and m.mime_type = 'video/mp4' and m.metadata->>'usage' = 'capture'));

-- The caller owns the private DEMO job, but state transitions still pass through
-- this constrained function; direct UPDATE is not granted to clients.
create function public.go_space_reconstruction_advance(
  p_job_id uuid, p_expected_state text, p_state text,
  p_provider_task_id text default null, p_result_media_id text default null)
returns public.go_space_reconstruction_jobs
language plpgsql security definer set search_path = '' as $$
declare actor uuid := auth.uid(); job public.go_space_reconstruction_jobs;
begin
  if actor is null or p_job_id is null or p_expected_state is null
    or p_state not in ('queued','processing','provider_ready','review','failed','expired','cancelled','needs_review') then
    raise exception 'Invalid reconstruction transition' using errcode = '22023';
  end if;
  select * into job from public.go_space_reconstruction_jobs where id = p_job_id for update;
  if not found or job.owner_id <> actor or not public.go_space_can_write(job.space_id) then
    raise exception 'Reconstruction access denied' using errcode = '42501';
  end if;
  if job.state <> p_expected_state then
    raise exception 'Reconstruction state changed' using errcode = '40001';
  end if;
  if not ((job.state = 'submitting' and p_state in ('queued','needs_review','failed'))
    or (job.state in ('queued','processing') and p_state in
      ('queued','processing','provider_ready','failed','expired','cancelled'))
    or (job.state = 'provider_ready' and p_state in ('review','failed','expired'))
    or (job.state = 'review' and p_state = 'review')) then
    raise exception 'Unsafe reconstruction transition' using errcode = '22023';
  end if;
  if p_state in ('queued','processing','provider_ready','review')
    and coalesce(p_provider_task_id,job.provider_task_id,'') !~ '^[a-zA-Z0-9_-]{8,120}$' then
    raise exception 'Missing provider task' using errcode = '22023';
  end if;
  if job.provider_task_id is not null and p_provider_task_id is not null
    and job.provider_task_id <> p_provider_task_id then
    raise exception 'Provider task changed' using errcode = '22023';
  end if;
  if p_result_media_id is not null and (p_state <> 'review'
    or not exists (select 1 from public.go_space_media m where m.space_id = job.space_id
      and m.id = p_result_media_id and m.kind = 'model')) then
    raise exception 'Invalid reconstruction result' using errcode = '22023';
  end if;
  update public.go_space_reconstruction_jobs set state = p_state,
    provider_task_id = coalesce(provider_task_id,p_provider_task_id),
    result_media_id = coalesce(result_media_id,p_result_media_id), updated_at = now()
    where id = p_job_id returning * into job;
  return job;
end;
$$;
revoke all on function public.go_space_reconstruction_advance(uuid,text,text,text,text)
  from public, anon;
grant execute on function public.go_space_reconstruction_advance(uuid,text,text,text,text)
  to authenticated;

-- Keep the existing private bucket and its 40 MB limit; add only model MIME types.
update storage.buckets set allowed_mime_types = array[
  'image/jpeg','image/png','image/webp','image/heic','video/mp4',
  'video/quicktime','application/pdf','model/gltf-binary','application/octet-stream'
] where id = 'go-space-files' and public = false and file_size_limit = 40000000;
do $$ begin
  if not exists(select 1 from storage.buckets where id = 'go-space-files'
    and public = false and file_size_limit = 40000000
    and allowed_mime_types @> array['model/gltf-binary','application/octet-stream']::text[]) then
    raise exception 'Existing private GO space bucket did not accept model assets';
  end if;
end $$;
