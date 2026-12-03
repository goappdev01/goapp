-- Prepared for authorized deployment. Never run against production by development tools.
begin;
create table go_print_private.document_security (
  business_id uuid not null, order_id uuid not null, document_id uuid primary key,
  source_key text not null, source_sha256 text not null check(source_sha256 ~ '^[a-f0-9]{64}$'),
  state text not null default 'queued' check(state in ('queued','scanning','converting','validated','rejected','blocked','analysis_error','conversion_error','expired')),
  reason text not null default 'PREPARING_DOCUMENT' check(reason ~ '^[A-Z_]{1,100}$'),
  attempts integer not null default 0 check(attempts between 0 and 3),
  lease_id uuid, lease_until timestamptz, retry_at timestamptz not null default now(),
  scan_report jsonb, artifact_scans jsonb, artifacts jsonb, metadata jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  foreign key(document_id,business_id) references public.print_documents(id,business_id),
  foreign key(order_id,business_id) references public.print_orders(id,business_id),
  check((lease_id is null)=(lease_until is null)),
  check(state<>'validated' or coalesce((scan_report->>'verdict'='clean' and scan_report->>'sha256'=source_sha256 and artifacts is not null and metadata is not null and
    jsonb_typeof(artifact_scans)='array' and jsonb_array_length(artifact_scans)=jsonb_array_length(metadata->'pages')+1),false))
);
create index print_document_security_due_idx on go_print_private.document_security(business_id,retry_at,document_id)
  where state in ('queued','scanning','converting','blocked','analysis_error','conversion_error');
alter table go_print_private.document_security enable row level security;
alter table go_print_private.document_security force row level security;
revoke all on go_print_private.document_security from public,anon,authenticated,service_role;
grant select,insert,update on go_print_private.document_security to go_print_backend;
create policy print_backend_scope on go_print_private.document_security for all to go_print_backend
  using(business_id=nullif(current_setting('go_print.business_id',true),'')::uuid)
  with check(business_id=nullif(current_setting('go_print.business_id',true),'')::uuid);

create function go_print_private.guard_document_security() returns trigger language plpgsql security invoker set search_path='' as $$
declare d public.print_documents;
begin
  select * into strict d from public.print_documents where business_id=new.business_id and order_id=new.order_id and id=new.document_id;
  if tg_op='INSERT' and (new.state<>'queued' or d.status<>'quarantined' or d.sha256 is distinct from new.source_sha256 or d.storage_key<>new.source_key) then
    raise exception 'Security jobs must enter quarantine' using errcode='23514';
  end if;
  if tg_op='UPDATE' then
    if (new.business_id,new.order_id,new.document_id,new.source_key,new.source_sha256,new.created_at) is distinct from
       (old.business_id,old.order_id,old.document_id,old.source_key,old.source_sha256,old.created_at) then
      raise exception 'Immutable security source' using errcode='23514';
    end if;
    if new.state<>old.state and not (
      (old.state='queued' and new.state in ('scanning','blocked','expired')) or
      (old.state='scanning' and new.state in ('converting','rejected','blocked','analysis_error','expired')) or
      (old.state='converting' and new.state in ('validated','rejected','blocked','conversion_error','expired')) or
      (old.state='validated' and new.state in ('blocked','expired')) or
      (old.state in ('blocked','analysis_error','conversion_error') and new.state in ('scanning','expired')) or
      (old.state='rejected' and new.state='expired') or
      (old.state='converting' and new.state='scanning' and old.lease_until<=now())
    ) then raise exception 'Invalid security transition' using errcode='23514'; end if;
  end if;
  if new.state='validated' and (d.status<>'quarantined' or d.sha256 is distinct from new.source_sha256 or d.storage_key<>new.source_key or d.expires_at<=now()) then
    raise exception 'Changed or expired source' using errcode='23514';
  end if;
  new.updated_at:=now(); return new;
end;
$$;
revoke all on function go_print_private.guard_document_security() from public,anon,authenticated,service_role;
create trigger guard_document_security before insert or update on go_print_private.document_security
  for each row execute function go_print_private.guard_document_security();
create function go_print_private.guard_validated_document_source() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if old.status='validated' and (new.storage_key,new.sha256,new.page_count,new.validated_at) is distinct from
      (old.storage_key,old.sha256,old.page_count,old.validated_at) then
    raise exception 'Validated source identity is immutable; upload a new document' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function go_print_private.guard_validated_document_source() from public,anon,authenticated,service_role;
create trigger guard_validated_document_source before update on public.print_documents
  for each row execute function go_print_private.guard_validated_document_source();
commit;
