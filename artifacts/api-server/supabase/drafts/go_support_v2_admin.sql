-- REVIEW DRAFT ONLY: separate owner approval is required before application.
-- Extends V1 in place; no subscription, charge, role grant or activation data.
-- Tests apply this draft only inside a disposable local PostgreSQL database.
begin;
alter table public.go_support_requests add column recipient_business_id uuid references public.businesses(id) on delete restrict;
alter table public.go_support_messages add column sender_side text check (sender_side in ('requester','recipient'));
create index go_support_requests_recipient on public.go_support_requests(recipient_business_id,created_at desc,id desc);

-- Future integration boundary for the authorized subscription/activation system.
-- Empty by default. No application endpoint can create or activate a service.
create table go_support_private.business_services (
  business_id uuid primary key references public.businesses(id) on delete restrict,
  active boolean not null default false
);
alter table go_support_private.business_services enable row level security;
revoke all on go_support_private.business_services from public,anon,authenticated;
create function public.go_support_enterprise_active(p_business_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select public.go_support_admin() and exists(select 1 from go_support_private.business_services s
    join public.businesses b on b.id=s.business_id where s.business_id=p_business_id and s.active and b.verified);
$$;
create function public.go_support_enterprise_businesses() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.go_support_admin() then raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  return jsonb_build_object('items',coalesce((select jsonb_agg(jsonb_build_object('id',b.id,'name',b.name) order by b.name,b.id)
    from go_support_private.business_services s join public.businesses b on b.id=s.business_id where s.active and b.verified),'[]'::jsonb));
end;
$$;
-- Existing detail, reply, attachment, event and Storage policies share this guard.
-- During this phase even the sender of a V2 request requires live OWNER access.
create or replace function public.go_support_can_read(p_id uuid) returns boolean
language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(select 1 from public.go_support_requests r where r.id=p_id and
    case when r.recipient_business_id is not null then public.go_support_enterprise_active(r.recipient_business_id)
    else public.go_support_admin() or (r.sender_id=auth.uid() and (r.business_id is null or exists(
      select 1 from public.businesses b where b.id=r.business_id and b.owner_id=auth.uid() and b.verified))) end);
$$;
-- A single ADMIN may be the synthetic requester and recipient in local validation.
-- Persist the message side on the server rather than guessing from the author ID.
create function go_support_private.message_route() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if not public.go_support_can_read(new.request_id) then raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  new.sender_side:=case when exists(select 1 from public.go_support_requests r where r.id=new.request_id and r.recipient_business_id is not null)
    then case when public.go_support_admin() then 'recipient' else 'requester' end else null end;
  return new;
end;
$$;
create trigger go_support_message_route before insert on public.go_support_messages
for each row execute function go_support_private.message_route();

create or replace function public.go_support_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare r public.go_support_requests;
begin
  if not public.go_support_can_read(p_id) then raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  select * into r from public.go_support_requests where id=p_id;
  if r.id is null then raise exception using errcode='P0002',message='SUPPORT_NOT_FOUND'; end if;
  return to_jsonb(r) || jsonb_build_object('reference','AY-'||lpad(r.ticket_no::text,8,'0'),
    'sender_name',(select p.full_name from public.profiles p where p.id=r.sender_id),
    'business_name',(select b.name from public.businesses b where b.id=r.business_id),
    'recipient_business_name',(select b.name from public.businesses b where b.id=r.recipient_business_id),
    'messages',coalesce((select jsonb_agg(to_jsonb(m) order by m.created_at,m.id) from public.go_support_messages m
      where m.request_id=p_id and (not m.internal or public.go_support_admin())),'[]'::jsonb),
    'files',coalesce((select jsonb_agg(to_jsonb(f)-'object_path' order by f.created_at,f.id)
      from public.go_support_files f where f.request_id=p_id and f.status='ready'),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from public.go_support_events e
      where e.request_id=p_id and (e.action<>'internal_note' or public.go_support_admin())),'[]'::jsonb));
end;
$$;
create function go_support_private.create_request(p_kind text,p_body text,p_request_key uuid,p_business_id uuid default null,p_recipient_business_id uuid default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); r public.go_support_requests;
begin
  if p_recipient_business_id is not null then
    if not public.go_support_enterprise_active(p_recipient_business_id) then
      raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
    perform 1 from go_support_private.business_services where business_id=p_recipient_business_id and active for share;
    if not found then raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  end if;
  if actor is null then raise exception using errcode='42501',message='AUTH_REQUIRED'; end if;
  if p_kind not in ('incident','improvement','help') or length(btrim(coalesce(p_body,''))) not between 1 and 4000 or p_request_key is null then
    raise exception using errcode='22023',message='SUPPORT_INVALID'; end if;
  if p_business_id is not null and not exists(select 1 from public.businesses b
    where b.id=p_business_id and b.owner_id=actor and b.verified) then
    raise exception using errcode='42501',message='BUSINESS_ACCESS_DENIED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text||p_request_key::text,707));
  select * into r from public.go_support_requests where sender_id=actor and request_key=p_request_key;
  if found then
    if r.kind<>p_kind or r.body<>btrim(p_body) or r.business_id is distinct from p_business_id or r.recipient_business_id is distinct from p_recipient_business_id then
      raise exception using errcode='PT409',message='SUPPORT_REQUEST_KEY_REUSED'; end if;
    return public.go_support_detail(r.id);
  end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,709));
  if (select count(*) from public.go_support_requests where sender_id=actor and created_at>now()-interval '1 day')>=20 then
    raise exception using errcode='22023',message='SUPPORT_DAILY_LIMIT'; end if;
  insert into public.go_support_requests(sender_id,business_id,kind,body,request_key,recipient_business_id)
    values(actor,p_business_id,p_kind,btrim(p_body),p_request_key,p_recipient_business_id) returning * into r;
  insert into public.go_support_events(request_id,actor_id,action,to_status) values(r.id,actor,'create','received');
  return public.go_support_detail(r.id);
end;
$$;
create function go_support_private.list_requests(p_admin boolean default false,p_status text default null,p_kind text default null,
  p_archived boolean default false,p_offset integer default 0,p_limit integer default 30,
  p_from date default null,p_to date default null,p_sender text default null,p_scope text default 'all',p_business_id uuid default null,p_recipient_business_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if p_recipient_business_id is not null and (not p_admin or not public.go_support_enterprise_active(p_recipient_business_id)) then
    raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  if auth.uid() is null or (p_admin and not public.go_support_admin()) then
    raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  if p_offset not between 0 and 100000 or p_limit not between 1 and 50
    or (p_status is not null and p_status not in ('received','in_review','pending','solved','rejected'))
    or (p_kind is not null and p_kind not in ('incident','improvement','help'))
    or (p_from is not null and p_to is not null and p_from>p_to)
    or length(coalesce(p_sender,''))>80 or p_scope is null or p_scope not in ('all','personal','business')
    or (p_admin and p_scope<>'all') or (p_scope='business')<>(p_business_id is not null) then
    raise exception using errcode='22023',message='SUPPORT_FILTER_INVALID'; end if;
  if p_scope='business' and not exists(select 1 from public.businesses b
    where b.id=p_business_id and b.owner_id=auth.uid() and b.verified) then
    raise exception using errcode='42501',message='BUSINESS_ACCESS_DENIED'; end if;
  return jsonb_build_object(
    'total',(select count(*) from public.go_support_requests r where r.recipient_business_id is not distinct from p_recipient_business_id and (p_admin or public.go_support_can_read(r.id))
      and (p_scope='all' or (p_scope='personal' and r.business_id is null) or (p_scope='business' and r.business_id=p_business_id))
      and (p_status is null or r.status=p_status) and (p_kind is null or r.kind=p_kind)
      and (r.archived_at is not null)=p_archived
      and (p_from is null or r.created_at>=p_from) and (p_to is null or r.created_at<p_to+1)
      and (p_sender is null or exists(select 1 from public.profiles p where p.id=r.sender_id
        and p.full_name ilike '%'||p_sender||'%'))),
    'items',coalesce((select jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc) from (
      select r.id,r.ticket_no,r.kind,r.body,r.status,r.sender_id,r.business_id,r.recipient_business_id,r.revision,r.created_at,r.updated_at,r.archived_at,
        (select p.full_name from public.profiles p where p.id=r.sender_id) as sender_name,
        (select b.name from public.businesses b where b.id=r.business_id) as business_name,
        (select b.name from public.businesses b where b.id=r.recipient_business_id) as recipient_business_name,
        'AY-'||lpad(r.ticket_no::text,8,'0') as reference,
        exists(select 1 from public.go_support_messages m where m.request_id=r.id and (m.sender_side='recipient' or (m.sender_side is null and m.author_id<>r.sender_id)) and not m.internal) as has_response
      from public.go_support_requests r where r.recipient_business_id is not distinct from p_recipient_business_id and (p_admin or public.go_support_can_read(r.id))
        and (p_scope='all' or (p_scope='personal' and r.business_id is null) or (p_scope='business' and r.business_id=p_business_id))
        and (p_status is null or r.status=p_status) and (p_kind is null or r.kind=p_kind)
        and (r.archived_at is not null)=p_archived
        and (p_from is null or r.created_at>=p_from) and (p_to is null or r.created_at<p_to+1)
        and (p_sender is null or exists(select 1 from public.profiles p where p.id=r.sender_id
          and p.full_name ilike '%'||p_sender||'%'))
      order by r.created_at desc,r.id desc limit p_limit offset p_offset) q),'[]'::jsonb));
end;
$$;

-- V1 signatures remain unchanged. An omitted recipient always means GO.
create or replace function public.go_support_create(p_kind text,p_body text,p_request_key uuid,p_business_id uuid default null) returns jsonb
language sql security definer set search_path='' as $$
  select go_support_private.create_request(p_kind,p_body,p_request_key,p_business_id,null);
$$;
create function public.go_support_create_enterprise(p_kind text,p_body text,p_request_key uuid,p_business_id uuid,p_recipient_business_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
  if p_recipient_business_id is null or not public.go_support_enterprise_active(p_recipient_business_id) then
    raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  return go_support_private.create_request(p_kind,p_body,p_request_key,p_business_id,p_recipient_business_id);
end;
$$;
create or replace function public.go_support_list(p_admin boolean default false,p_status text default null,p_kind text default null,
  p_archived boolean default false,p_offset integer default 0,p_limit integer default 30,
  p_from date default null,p_to date default null,p_sender text default null,p_scope text default 'all',p_business_id uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
  select go_support_private.list_requests(p_admin,p_status,p_kind,p_archived,p_offset,p_limit,p_from,p_to,p_sender,p_scope,p_business_id,null);
$$;
create function public.go_support_list_enterprise(p_admin boolean,p_status text,p_kind text,p_archived boolean,p_offset integer,p_limit integer,
  p_from date,p_to date,p_sender text,p_scope text,p_business_id uuid,p_recipient_business_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if p_recipient_business_id is null or not p_admin or not public.go_support_enterprise_active(p_recipient_business_id) then
    raise exception using errcode='42501',message='SUPPORT_ACCESS_DENIED'; end if;
  return go_support_private.list_requests(true,p_status,p_kind,p_archived,p_offset,p_limit,p_from,p_to,p_sender,p_scope,p_business_id,p_recipient_business_id);
end;
$$;
revoke all on function go_support_private.create_request(text,text,uuid,uuid,uuid),
  go_support_private.list_requests(boolean,text,text,boolean,integer,integer,date,date,text,text,uuid,uuid),
  go_support_private.message_route() from public,anon,authenticated;
revoke all on function public.go_support_enterprise_active(uuid),public.go_support_enterprise_businesses(),
  public.go_support_create_enterprise(text,text,uuid,uuid,uuid),
  public.go_support_list_enterprise(boolean,text,text,boolean,integer,integer,date,date,text,text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.go_support_enterprise_active(uuid),public.go_support_enterprise_businesses(),
  public.go_support_create_enterprise(text,text,uuid,uuid,uuid),
  public.go_support_list_enterprise(boolean,text,text,boolean,integer,integer,date,date,text,text,uuid,uuid) to authenticated;
commit;
