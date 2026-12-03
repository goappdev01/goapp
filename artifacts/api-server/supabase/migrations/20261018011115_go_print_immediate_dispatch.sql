begin;
alter table public.print_orders add column fulfilment_mode text not null default 'collection' check (fulfilment_mode in ('collection','immediate'));
alter table public.print_orders alter column requested_deadline_at drop not null;
alter table public.print_orders add constraint print_fulfilment_deadline check (
 (fulfilment_mode='collection' and requested_deadline_at is not null) or
 (fulfilment_mode='immediate' and requested_deadline_at is null and confirmed_deadline_at is null and proposed_deadline_at is null and capacity_slot_id is null and drawer_id is null));
create function go_print_private.guard_fulfilment() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and new.fulfilment_mode is distinct from old.fulfilment_mode then raise exception 'Fulfilment mode is immutable' using errcode='23514'; end if;
 if new.fulfilment_mode='immediate' and new.status in ('aceptado','en_produccion','preparado','entregado','propuesta_alternativa') then raise exception 'Immediate execution uses dispatch states' using errcode='23514'; end if;
 return new;
end; $$;
create trigger print_fulfilment_guard before insert or update on public.print_orders for each row execute function go_print_private.guard_fulfilment();
revoke all on function go_print_private.guard_fulfilment() from public,anon,authenticated,service_role;
grant execute on function go_print_private.guard_fulfilment() to go_print_backend;

create table go_print_private.operation_books (
 business_id uuid primary key references public.print_shops(business_id) on delete restrict,
 version integer not null check(version>0), products jsonb not null default '[]', printers jsonb not null default '[]', rules jsonb not null default '[]',
 retention_minutes integer check(retention_minutes between 0 and 43200),
 updated_at timestamptz not null default now(),
 check(jsonb_typeof(products)='array' and jsonb_array_length(products)<=200),
 check(jsonb_typeof(printers)='array' and jsonb_array_length(printers)<=100),
 check(jsonb_typeof(rules)='array' and jsonb_array_length(rules)<=300)
);
create table go_print_private.local_agents (
 id uuid primary key default gen_random_uuid(),business_id uuid not null references public.print_shops(business_id),
 name text not null check(char_length(name) between 1 and 160),mode text not null check(mode in ('windows','simulated')),
 token_hash text not null unique check(token_hash ~ '^[a-f0-9]{64}$'),enabled boolean not null default true,
 last_seen_at timestamptz, created_at timestamptz not null default now(), unique(id,business_id)
);
create table go_print_private.product_options (
 business_id uuid not null,option_id uuid primary key,product_id uuid not null,
 foreign key(option_id,business_id) references public.print_options(id,business_id) on delete restrict
);
create index print_product_options_business on go_print_private.product_options(business_id,product_id);
create table go_print_private.immediate_orders (
 business_id uuid not null,order_id uuid primary key,state text not null default 'draft' check(state in ('draft','submitted','abandoned')),
 lines jsonb not null check(jsonb_typeof(lines)='array' and jsonb_array_length(lines) between 1 and 5),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items)<=50),
 accepted_snapshot jsonb,accepted_hash text check(accepted_hash ~ '^[a-f0-9]{64}$'),accepted_at timestamptz,
 fixture_only boolean not null default false,expires_at timestamptz not null,
 foreign key(order_id,business_id) references public.print_orders(id,business_id) on delete cascade,
 check((accepted_snapshot is null)=(accepted_hash is null)),check((accepted_at is null)=(accepted_hash is null))
);
create index print_immediate_business_state on go_print_private.immediate_orders(business_id,state,expires_at);
create table go_print_private.dispatch_jobs (
 id uuid primary key default gen_random_uuid(), business_id uuid not null,order_id uuid not null,document_id uuid not null,
 agent_id uuid not null,printer_id uuid not null,
 state text not null default 'pending' check(state in ('pending','enqueued','processing','completed','error','uncertain')),
 manifest jsonb not null,manifest_hash text not null check(manifest_hash ~ '^[a-f0-9]{64}$'),
 lease_hash text check(lease_hash ~ '^[a-f0-9]{64}$'),claimed_at timestamptz,spool_id text,error_code text,
 acknowledged_at timestamptz,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(business_id,document_id),
 foreign key(order_id,business_id) references public.print_orders(id,business_id),
 foreign key(document_id,business_id) references public.print_documents(id,business_id),
 foreign key(agent_id,business_id) references go_print_private.local_agents(id,business_id)
);
create index print_dispatch_agent_pending on go_print_private.dispatch_jobs(business_id,agent_id,created_at) where state='pending' and claimed_at is null;
create index print_dispatch_order on go_print_private.dispatch_jobs(business_id,order_id);
create function go_print_private.guard_immediate_snapshot() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='UPDATE' and old.accepted_snapshot is not null and
  (new.accepted_snapshot,new.accepted_hash,new.accepted_at,new.lines,new.items,new.fixture_only) is distinct from
  (old.accepted_snapshot,old.accepted_hash,old.accepted_at,old.lines,old.items,old.fixture_only)
 then raise exception 'Accepted immediate terms are immutable' using errcode='23514';end if;
 if not exists(select 1 from public.print_orders where id=new.order_id and business_id=new.business_id and fulfilment_mode='immediate')
 then raise exception 'Immediate metadata requires an immediate order' using errcode='23514';end if;
 return new;
end; $$;
create trigger print_immediate_snapshot_guard before insert or update on go_print_private.immediate_orders for each row execute function go_print_private.guard_immediate_snapshot();
create function go_print_private.guard_dispatch_job() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if not exists(select 1 from public.print_documents where id=new.document_id and order_id=new.order_id and business_id=new.business_id)
 then raise exception 'Cross order document' using errcode='23514';end if;
 if tg_op='UPDATE' then
  if new.state<>old.state and not ((old.state='pending' and new.state in ('enqueued','error','uncertain')) or (old.state='enqueued' and new.state in ('processing','completed','error','uncertain')) or (old.state='processing' and new.state in ('completed','error','uncertain'))) then raise exception 'Invalid queue transition' using errcode='23514';end if;
  if new.state in ('enqueued','processing','completed') and new.spool_id is null then raise exception 'Spool receipt required' using errcode='23514';end if;
  if (new.id,new.business_id,new.order_id,new.document_id,new.agent_id,new.printer_id,new.manifest,new.manifest_hash)
   is distinct from (old.id,old.business_id,old.order_id,old.document_id,old.agent_id,old.printer_id,old.manifest,old.manifest_hash)
  then raise exception 'Dispatch parameters are immutable' using errcode='23514';end if;
  if old.state in ('completed','error','uncertain') and new is distinct from old then raise exception 'Terminal dispatch is immutable' using errcode='23514';end if;
 end if;
 return new;
end; $$;
create trigger print_dispatch_job_guard before insert or update on go_print_private.dispatch_jobs for each row execute function go_print_private.guard_dispatch_job();
create function go_print_private.guard_immediate_document() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if exists(select 1 from go_print_private.immediate_orders i where i.business_id=new.business_id and i.order_id=new.order_id and i.accepted_snapshot is not null)
  and not (new.status='deleted' and (to_jsonb(new)-'status')=(to_jsonb(old)-'status'))
  and new is distinct from old then raise exception 'Accepted immediate document is immutable' using errcode='23514';end if;
 return new;
end; $$;
create trigger print_immediate_document_guard before update on public.print_documents for each row execute function go_print_private.guard_immediate_document();
revoke all on function go_print_private.guard_immediate_snapshot(),go_print_private.guard_dispatch_job() from public,anon,authenticated,service_role;
grant execute on function go_print_private.guard_immediate_snapshot(),go_print_private.guard_dispatch_job() to go_print_backend;
revoke all on function go_print_private.guard_immediate_document() from public,anon,authenticated,service_role;
grant execute on function go_print_private.guard_immediate_document() to go_print_backend;
do $$ declare target text; begin
 foreach target in array array['operation_books','local_agents','product_options','immediate_orders','dispatch_jobs'] loop
 execute format('alter table go_print_private.%I enable row level security',target);
 execute format('alter table go_print_private.%I force row level security',target);
 execute format('revoke all on go_print_private.%I from public,anon,authenticated,service_role',target);
 execute format('grant select,insert,update on go_print_private.%I to go_print_backend',target);
 execute format('create policy backend_business_scope on go_print_private.%I for all to go_print_backend using (business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid) with check (business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid)',target);
 end loop;
end; $$;
commit;

