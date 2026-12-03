begin;
alter table go_print_private.local_agents
 add column inventory jsonb not null default '[]'::jsonb check(jsonb_typeof(inventory)='array' and jsonb_array_length(inventory)<=100),
 add column inventory_at timestamptz,
 add column refresh_requested_at timestamptz;
create table go_print_private.printer_checks (
 id uuid primary key, business_id uuid not null references public.businesses(id),
 agent_id uuid not null, printer_id uuid not null,
 request_key uuid not null, settings jsonb not null,
 state text not null default 'pending' check(state in ('pending','passed','blocked','error')),
 result jsonb, created_at timestamptz not null default now(), finished_at timestamptz,
 unique(business_id,request_key),
 foreign key(agent_id,business_id) references go_print_private.local_agents(id,business_id)
);
create index printer_checks_agent_pending on go_print_private.printer_checks(business_id,agent_id,created_at) where state='pending';
alter table go_print_private.printer_checks enable row level security;
alter table go_print_private.printer_checks force row level security;
revoke all on go_print_private.printer_checks from public,anon,authenticated,service_role;
grant select,insert,update on go_print_private.printer_checks to go_print_backend;
create policy backend_business_scope on go_print_private.printer_checks for all to go_print_backend
 using(business_id=nullif(current_setting('go_print.business_id',true),'')::uuid)
 with check(business_id=nullif(current_setting('go_print.business_id',true),'')::uuid);
commit;
