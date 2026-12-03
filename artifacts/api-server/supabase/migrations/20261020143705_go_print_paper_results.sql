begin;
alter table go_print_private.order_reviews add column preview_policy text not null default 'required_pages_v1' check(preview_policy in ('required_pages_v1','optional_result_v1')),
 add column preview_decision text check(preview_decision in ('preview','skip')),add column decision_actor text,add column confirmed_at timestamptz;
-- The new optional choice applies to unconfirmed drafts; accepted historical
-- conditions and their evidence remain unchanged.
update go_print_private.order_reviews r set preview_policy='optional_result_v1' from go_print_private.immediate_orders i
 where i.business_id=r.business_id and i.order_id=r.order_id and i.state='draft' and i.accepted_snapshot is null;
create table go_print_private.paper_results(
 id uuid primary key,business_id uuid not null,order_id uuid not null,document_id uuid not null,
 configuration_hash text not null,plan_hash text not null,plan jsonb not null,source_artifact jsonb not null,source_sha256 text not null,
 state text not null default 'queued' check(state in ('queued','rendering','ready','blocked','obsolete','expired')),reason text,
 lease_id uuid,lease_until timestamptz,retry_at timestamptz not null default now(),attempts integer not null default 0 check(attempts between 0 and 3),
 artifacts jsonb,metadata jsonb,scan_reports jsonb,expires_at timestamptz not null,created_at timestamptz not null default now(),
 unique(business_id,document_id,configuration_hash,plan_hash),
 foreign key(document_id,business_id) references public.print_documents(id,business_id),foreign key(order_id,business_id) references public.print_orders(id,business_id),
 check((lease_id is null)=(lease_until is null)),check(state<>'ready' or artifacts is not null and metadata is not null and scan_reports is not null)
);
create index paper_results_due on go_print_private.paper_results(business_id,created_at) where state in ('queued','rendering');
create index paper_results_order on go_print_private.paper_results(business_id,order_id,document_id);
create table go_print_private.result_confirmations(
 id uuid primary key,business_id uuid not null,order_id uuid not null,document_id uuid not null,
 result_id uuid not null references go_print_private.paper_results(id),configuration_hash text not null,source_sha256 text not null,
 configuration jsonb not null,plan_hash text not null,render_id uuid not null,render_sha256 text not null,
 preview_choice text not null check(preview_choice in ('preview','skip')),viewed_pages integer[] not null,
 actor_digest text not null,actor_id uuid,actor_kind text not null,accepted_crop boolean not null,confirmed_at timestamptz not null default now(),
 unique(business_id,order_id,document_id),foreign key(document_id,business_id) references public.print_documents(id,business_id),foreign key(order_id,business_id) references public.print_orders(id,business_id)
);
create trigger immutable_result_confirmation before update on go_print_private.result_confirmations for each row execute function go_print_private.immutable_document_acceptance();
do $$declare t text;begin foreach t in array array['paper_results','result_confirmations'] loop
 execute format('alter table go_print_private.%I enable row level security',t);execute format('alter table go_print_private.%I force row level security',t);
 execute format('revoke all on go_print_private.%I from public,anon,authenticated,service_role',t);execute format('grant select,insert,update,delete on go_print_private.%I to go_print_backend',t);
 execute format('create policy backend_business_scope on go_print_private.%I for all to go_print_backend using(business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid) with check(business_id=nullif(current_setting(''go_print.business_id'',true),'''')::uuid)',t);
end loop;end$$;
commit;
