-- Prepared locally only. Apply after read-only review; no historical row/file is deleted.
-- A retry is a separately consented attempt linked to the preceding terminal attempt.
alter table public.go_space_reconstruction_jobs
  add column retry_of_job_id uuid references public.go_space_reconstruction_jobs(id) on delete restrict,
  add column authorized_credit_limit integer check (authorized_credit_limit = 1),
  add column cost_snapshot jsonb;

alter table public.go_space_reconstruction_jobs
  drop constraint go_space_reconstruction_jobs_space_id_source_media_id_key;
create unique index go_space_reconstruction_one_open_source
  on public.go_space_reconstruction_jobs(space_id, source_media_id)
  where state not in ('failed', 'expired');
create unique index go_space_reconstruction_one_retry_child
  on public.go_space_reconstruction_jobs(retry_of_job_id) where retry_of_job_id is not null;

create function public.go_space_reconstruction_attempt_guard()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare prior public.go_space_reconstruction_jobs; replay public.go_space_reconstruction_jobs;
begin
  if auth.uid() is null or new.owner_id <> auth.uid() then
    raise exception 'Reconstruction access denied' using errcode = '42501';
  end if;
  if new.state <> 'submitting' or new.provider_task_id is not null or new.result_media_id is not null then
    raise exception 'New reconstruction must start unsubmitted' using errcode = '22023';
  end if;
  -- The lock serializes even two different request IDs for the same private source.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    new.space_id::text || ':' || new.source_media_id, 0));
  select * into replay from public.go_space_reconstruction_jobs where id = new.id;
  if found then
    if replay.space_id <> new.space_id or replay.source_media_id <> new.source_media_id
      or replay.owner_id <> new.owner_id or replay.retry_of_job_id is distinct from new.retry_of_job_id
      or replay.duration_seconds <> new.duration_seconds or replay.width <> new.width or replay.height <> new.height
      or replay.authorized_credit_limit is distinct from new.authorized_credit_limit
      or replay.cost_snapshot is distinct from new.cost_snapshot then
      raise exception 'Reconstruction request conflicts' using errcode = '23505';
    end if;
    return new;
  end if;
  select * into prior from public.go_space_reconstruction_jobs
    where space_id = new.space_id and source_media_id = new.source_media_id
    order by created_at desc, id desc limit 1;
  if not found then
    if new.retry_of_job_id is not null then
      raise exception 'Previous reconstruction missing' using errcode = '22023';
    end if;
  elsif new.retry_of_job_id is distinct from prior.id or prior.state not in ('failed','expired')
    or prior.result_media_id is not null or prior.owner_id <> new.owner_id then
    raise exception 'Explicit terminal reconstruction retry required' using errcode = '23505';
  end if;
  if new.retry_of_job_id is not null and (
    new.authorized_credit_limit is distinct from 1 or new.cost_snapshot is null
    or new.cost_snapshot->>'credits' is distinct from '1'
    or new.cost_snapshot->>'operation' is distinct from '3dgs'
    or new.consent_at < now() - interval '15 minutes' or new.consent_at > now() + interval '1 minute') then
    raise exception 'New reconstruction consent and cost required' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.go_space_reconstruction_attempt_guard() from public, anon, authenticated;
create trigger go_space_reconstruction_attempt_guard before insert on public.go_space_reconstruction_jobs
  for each row execute function public.go_space_reconstruction_attempt_guard();

-- Uses existing caller JWT and RLS. No service key or elevated database permission.
create function public.go_space_reconstruction_retry_claim(
  p_job_id uuid, p_previous_job_id uuid, p_space_id uuid, p_media_id text,
  p_duration integer, p_width integer, p_height integer, p_credit_limit integer, p_cost_snapshot jsonb)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare claimed public.go_space_reconstruction_jobs;
begin
  if auth.uid() is null then raise exception 'Reconstruction access denied' using errcode = '42501'; end if;
  if not public.go_space_can_write(p_space_id) then
    raise exception 'Reconstruction access denied' using errcode = '42501';
  end if;
  if p_job_id is null or p_previous_job_id is null or p_job_id = p_previous_job_id
    or p_credit_limit is distinct from 1 then
    raise exception 'Explicit retry consent required' using errcode = '22023';
  end if;
  insert into public.go_space_reconstruction_jobs(id, space_id, owner_id, source_media_id,
    consent_at, duration_seconds, width, height, retry_of_job_id, authorized_credit_limit, cost_snapshot)
    values(p_job_id,p_space_id,auth.uid(),p_media_id,now(),p_duration,p_width,p_height,
      p_previous_job_id,p_credit_limit,p_cost_snapshot)
    on conflict(id) do nothing returning * into claimed;
  if found then return jsonb_build_object('claimed',true,'job',to_jsonb(claimed)); end if;
  select * into claimed from public.go_space_reconstruction_jobs where id = p_job_id;
  if not found then raise exception 'Reconstruction receipt unavailable' using errcode = '40001'; end if;
  return jsonb_build_object('claimed',false,'job',to_jsonb(claimed));
end;
$$;
revoke all on function public.go_space_reconstruction_retry_claim(uuid,uuid,uuid,text,integer,integer,integer,integer,jsonb)
  from public, anon;
grant execute on function public.go_space_reconstruction_retry_claim(uuid,uuid,uuid,text,integer,integer,integer,integer,jsonb)
  to authenticated;

create function public.go_space_reconstruction_retry_capability()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('version',1,'available',auth.uid() is not null)
$$;
revoke all on function public.go_space_reconstruction_retry_capability() from public, anon;
grant execute on function public.go_space_reconstruction_retry_capability() to authenticated;
