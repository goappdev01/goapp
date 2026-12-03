begin;
alter table go_print_private.local_agents add column demo_only boolean not null default false;
create table go_print_private.agent_enrollments (
 id uuid primary key, business_id uuid not null references public.businesses(id),
 ticket_hash text not null check(ticket_hash ~ '^[a-f0-9]{64}$'),
 created_by uuid not null references auth.users(id), expires_at timestamptz not null,
 agent_id uuid, device_id uuid, credential_hash text, used_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(agent_id,business_id) references go_print_private.local_agents(id,business_id),
 check((agent_id is null)=(used_at is null))
);
create index agent_enrollments_expiry on go_print_private.agent_enrollments(expires_at);
create table go_print_private.desktop_agent_settings (
 business_id uuid not null, agent_id uuid not null, version integer not null default 0 check(version>=0),
 demo_enabled boolean not null default false,
 queues jsonb not null default '[]' check(jsonb_typeof(queues)='array' and jsonb_array_length(queues)<=100),
 primary key(business_id,agent_id),
 foreign key(agent_id,business_id) references go_print_private.local_agents(id,business_id)
);
create table go_print_private.demo_print_jobs (
 id uuid primary key, business_id uuid not null, agent_id uuid not null, request_key uuid not null,
 manifest jsonb not null, manifest_hash text not null check(manifest_hash ~ '^[a-f0-9]{64}$'),
 state text not null default 'pending' check(state in ('pending','enqueued','processing','completed','error','uncertain')),
 claimed_at timestamptz, expires_at timestamptz not null, spool_id text, error_code text,
 created_by uuid not null references auth.users(id), created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), unique(business_id,request_key),
 foreign key(agent_id,business_id) references go_print_private.local_agents(id,business_id)
);
create index demo_print_jobs_agent on go_print_private.demo_print_jobs(business_id,agent_id,created_at) where state in ('pending','enqueued','processing','uncertain');
do $$ declare t text; begin
 foreach t in array array['agent_enrollments','desktop_agent_settings','demo_print_jobs'] loop
  execute format('alter table go_print_private.%I enable row level security',t);
  execute format('alter table go_print_private.%I force row level security',t);
  execute format('revoke all on go_print_private.%I from public,anon,authenticated,service_role',t);
  execute format('grant select,insert,update,delete on go_print_private.%I to go_print_backend',t);
  execute format('create policy backend_business_scope on go_print_private.%I for all to go_print_backend using(business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid) with check(business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid)',t);
 end loop;
end $$;
commit;
